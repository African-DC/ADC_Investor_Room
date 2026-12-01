// @vitest-environment edge-runtime
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
import {enqueue,readEmailPage,restartFailed} from '../convex/outbox'
import {api} from '../convex/_generated/api'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
// Transport-only tests use the explicitly authorized staging smoke path. Authorization
// for normal notices is exercised with actual Better Auth in unifiedAuthIntegration.
async function transportFixture(){
 const t=convexTest(schema,modules)
 vi.stubEnv('ADC_STAGING_CMS','true');vi.stubEnv('ADC_STAGING_ADMIN_UI','true')
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'transport',operatorId:'ops'})
 return {t,roomId}
}
beforeEach(()=>{vi.useFakeTimers()});afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals()})
it('enqueues once per key and never reports sent without provider acceptance',async()=>{
 const t=convexTest(schema,modules)
 const first=await t.run(ctx=>enqueue(ctx,{key:'k1',kind:'qa_answer',to:'Investor@Example.com',vars:{subject:'Q'}}))
 const dup=await t.run(ctx=>enqueue(ctx,{key:'k1',kind:'qa_answer',to:'investor@example.com',vars:{subject:'Q'}}))
 expect(first).toBeTruthy();expect(dup).toBeNull()
 expect(await t.run(ctx=>enqueue(ctx,{key:'k2',kind:'qa_answer',to:'not-an-email',vars:{subject:'Q'}}))).toBeNull()
 const row=(await t.run(ctx=>ctx.db.query('emailOutbox').collect()))
 expect(row).toHaveLength(1);expect(row[0].to).toBe('investor@example.com');expect(row[0].status).toBe('pending');expect(row[0].html).toContain('ADC')
})
it('retries transient failures with backoff, fails permanently on client errors, and sends with an idempotency key',async()=>{
 vi.stubEnv('RESEND_API_KEY','re_test');vi.stubEnv('MAIL_FROM','ADC <a@b.co>')
 const calls:{headers:Record<string,string>}[]=[]
 const responses=[new Response('busy',{status:503}),new Response(JSON.stringify({id:'em_1'}),{status:200})]
 vi.stubGlobal('fetch',async(_u:string,init:{headers:Record<string,string>})=>{calls.push({headers:init.headers});return responses.shift()!})
 const {t,roomId}=await transportFixture(),id=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 const key=(await t.run(ctx=>ctx.db.get(id)))!.key
 await t.action(internal.outbox.deliver,{id})
 let r=(await t.run(ctx=>ctx.db.get(id)))!;expect(r.status).toBe('pending');expect(r.lastError).toContain('503');expect(r.attempts).toBe(1)
 vi.setSystemTime(Date.now()+61_000);await t.action(internal.outbox.deliver,{id})
 r=(await t.run(ctx=>ctx.db.get(id)))!;expect(r.status).toBe('sent');expect(r.providerId).toBe('em_1')
 expect(calls.every(c=>c.headers['Idempotency-Key']===key)).toBe(true)
 // already sent: a duplicate delivery does nothing
 await t.action(internal.outbox.deliver,{id});expect(calls).toHaveLength(2)
 // 4xx -> failed immediately with the reason
 responses.push(new Response('invalid from',{status:422}))
 const id2=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 await t.action(internal.outbox.deliver,{id:id2})
 const r2=(await t.run(ctx=>ctx.db.get(id2)))!;expect(r2.status).toBe('failed');expect(r2.lastError).toContain('422')
})
it('marks missing configuration as pending (not sent) and recovers stuck rows',async()=>{
 const {t,roomId}=await transportFixture(),id=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 await t.action(internal.outbox.deliver,{id})
 const r=(await t.run(ctx=>ctx.db.get(id)))!;expect(r.status).toBe('pending');expect(r.lastError).toContain('non configuré')
 await t.run(ctx=>ctx.db.patch(id,{status:'sending',nextAttemptAt:Date.now()-20*60_000}))
 await t.mutation(internal.outbox.sweep,{})
 expect((await t.run(ctx=>ctx.db.get(id)))!.status).toBe('pending')
})

it('repeating identical admin invitations preserves the receipt and enqueues once',async()=>{
 vi.stubEnv('ADC_STAGING_CMS','true')
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'ops'})
 const args={roomId,email:'admin@example.com',capabilities:['access:manage'],operatorId:'ops'}
 const first=await t.mutation(internal.team.inviteInternal,args)
 expect(await t.mutation(internal.team.inviteInternal,args)).toBe(first)
 expect(await t.run(ctx=>ctx.db.query('emailOutbox').collect())).toHaveLength(1)
 expect(await t.query(internal.outbox.invitationForDelivery,{key:'admin_invite:'+first,to:args.email,roomId})).not.toBeNull()
 expect(await t.query(internal.outbox.invitationForDelivery,{key:'admin_invite:'+first,to:'other@example.com',roomId})).toBeNull()
 await t.run(ctx=>ctx.db.patch(first,{revokedAt:Date.now()}))
 expect(await t.query(internal.outbox.invitationForDelivery,{key:'admin_invite:'+first,to:args.email,roomId})).toBeNull()
})

it('recovers a crashed worker without letting a stale attempt overwrite a newer delivery',async()=>{
 const {t,roomId}=await transportFixture(),id=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 const first=await t.mutation(internal.outbox.claim,{id});expect(first?.attempts).toBe(1)
 vi.setSystemTime(Date.now()+16*60_000)
 await t.mutation(internal.outbox.sweep,{})
 const second=await t.mutation(internal.outbox.claim,{id});expect(second?.attempts).toBe(2)
 await t.mutation(internal.outbox.settle,{id,attempt:1,ok:false,retryable:false,error:'stale'})
 expect((await t.run(ctx=>ctx.db.get(id)))?.status).toBe('sending')
 await t.mutation(internal.outbox.settle,{id,attempt:2,ok:true,retryable:false,providerId:'sent'})
 expect((await t.run(ctx=>ctx.db.get(id)))?.status).toBe('sent')
})

it('paginates only the selected room and never returns email bodies',async()=>{
 const t=convexTest(schema,modules)
 const [roomId,other]=await t.run(async ctx=>{
  const a=await ctx.db.insert('rooms',{name:'A',organizationId:'org',status:'draft'}),b=await ctx.db.insert('rooms',{name:'B',organizationId:'org',status:'draft'})
  for(let i=0;i<32;i++){const roomId=i===31?b:a;await ctx.db.insert('emailOutbox',{roomId,key:'mail-'+i,kind:'qa_answer',to:'test@example.com',subject:'Subject '+i,html:'private body',text:'private text',status:'sent',attempts:1,nextAttemptAt:0,createdAt:i,sentAt:i})}
  return [a,b] as const
 })
 const first=await t.run(ctx=>readEmailPage(ctx,roomId,{numItems:25,cursor:null}))
 expect(first.page).toHaveLength(25);expect(first.isDone).toBe(false)
 const next=await t.run(ctx=>readEmailPage(ctx,roomId,{numItems:25,cursor:first.continueCursor}))
 const all=[...first.page,...next.page];expect(all).toHaveLength(31);expect(next.isDone).toBe(true);expect(new Set(all.map(r=>r.id)).size).toBe(31)
 expect(all.some(r=>r.subject==='Subject 31')).toBe(false);expect(all.every(r=>!('html' in r)&&!('text' in r))).toBe(true)
 expect((await t.run(ctx=>readEmailPage(ctx,other,{numItems:25,cursor:null}))).page).toHaveLength(1)
 await expect(t.run(ctx=>readEmailPage(ctx,roomId,{numItems:51,cursor:null}))).rejects.toThrow('Invalid page size')
 await expect(t.query(api.outbox.page,{roomId,paginationOpts:{numItems:25,cursor:null}})).rejects.toThrow()
})

it('manual retry never reuses a delivery attempt, and stale workers cannot settle or send',async()=>{
 const {t,roomId}=await transportFixture(),id=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 const first=await t.mutation(internal.outbox.claim,{id});expect(first?.attempts).toBe(1)
 expect(await t.mutation(internal.outbox.ownsAttempt,{id,attempt:1})).toBe(true)
 await t.mutation(internal.outbox.settle,{id,attempt:1,ok:false,retryable:false,error:'fixture'})
 await t.run(async ctx=>restartFailed(ctx,(await ctx.db.get(id))!))
 const second=await t.mutation(internal.outbox.claim,{id});expect(second?.attempts).toBe(2)
 expect(await t.mutation(internal.outbox.ownsAttempt,{id,attempt:1})).toBe(false)
 await t.mutation(internal.outbox.settle,{id,attempt:1,ok:true,retryable:false,providerId:'stale'})
 expect((await t.run(ctx=>ctx.db.get(id)))?.status).toBe('sending')
 await t.mutation(internal.outbox.settle,{id,attempt:2,ok:false,retryable:true,error:'retry'})
 const pending=await t.run(ctx=>ctx.db.get(id));expect(pending?.status).toBe('pending');expect(pending?.retryBase).toBe(1)
 // Convex transactions may advance their clock by a millisecond relative to the test clock.
 expect(Math.abs((pending?.nextAttemptAt??0)-(Date.now()+60_000))).toBeLessThan(1000)
})

it('crash recovery stops at the attempt budget and does not rotate an uncertain administrator OTP',async()=>{
 const {t,roomId}=await transportFixture(),id=(await t.mutation(internal.outbox.smokeTest,{roomId,to:'a@b.co'}))!
 await t.run(ctx=>ctx.db.patch(id,{attempts:5}))
 const last=await t.mutation(internal.outbox.claim,{id});expect(last?.attempts).toBe(6)
 const invite=await t.mutation(internal.team.inviteInternal,{roomId,email:'admin@example.com',capabilities:['access:manage'],operatorId:'ops'})
 const adminRow=await t.run(ctx=>ctx.db.query('emailOutbox').withIndex('by_key',q=>q.eq('key','admin_invite:'+invite)).unique())
 expect(await t.mutation(internal.outbox.claim,{id:adminRow!._id})).not.toBeNull()
 vi.setSystemTime(Date.now()+16*60_000)
 expect(await t.mutation(internal.outbox.ownsAttempt,{id,attempt:6})).toBe(false)
 await t.mutation(internal.outbox.sweep,{})
 expect((await t.run(ctx=>ctx.db.get(id)))?.status).toBe('failed')
 expect((await t.run(ctx=>ctx.db.get(adminRow!._id)))?.lastError).toContain('Envoi incertain')
 expect(await t.mutation(internal.outbox.claim,{id:adminRow!._id})).toBeNull()
})

it('serializes administrator OTP windows per normalized recipient, not per room, without spending retries',async()=>{
 const {t,roomId}=await transportFixture()
 const other=await t.mutation(internal.stagingCms.createRoom,{name:'Other',organizationId:'other',operatorId:'ops'})
 const invite=async(room:typeof roomId,email:string)=>{
  const id=await t.mutation(internal.team.inviteInternal,{roomId:room,email,capabilities:['access:manage'],operatorId:'ops'})
  return (await t.run(ctx=>ctx.db.query('emailOutbox').withIndex('by_key',q=>q.eq('key','admin_invite:'+id)).unique()))!._id
 }
 const a=await invite(roomId,'Same@example.com'),b=await invite(other,'same@example.com'),c=await invite(other,'different@example.com')
 expect(await t.mutation(internal.outbox.claim,{id:a})).not.toBeNull()
 expect(await t.mutation(internal.outbox.claim,{id:b})).toBeNull()
 expect((await t.run(ctx=>ctx.db.get(b)))?.attempts).toBe(0)
 expect(await t.mutation(internal.outbox.claim,{id:c})).not.toBeNull()
 await t.mutation(internal.outbox.settle,{id:a,attempt:1,ok:true,retryable:false})
 vi.setSystemTime(Date.now()+10*60_000)
 expect(await t.mutation(internal.outbox.claim,{id:b})).toBeNull()
 vi.setSystemTime(Date.now()+2*60_000)
 expect((await t.mutation(internal.outbox.claim,{id:b}))?.attempts).toBe(1)
 expect(await t.mutation(internal.outbox.ownsAttempt,{id:a,attempt:1})).toBe(false)
 expect(await t.mutation(internal.outbox.ownsAttempt,{id:b,attempt:1})).toBe(true)
})

it('holds a crashed OTP reservation until its conservative expiry and releases a known pre-issuance failure',async()=>{
 const {t,roomId}=await transportFixture()
 const other=await t.mutation(internal.stagingCms.createRoom,{name:'Other',organizationId:'other-crash',operatorId:'ops'})
 const invite=async(room:typeof roomId)=>{
  const id=await t.mutation(internal.team.inviteInternal,{roomId:room,email:'crash@example.com',capabilities:['access:manage'],operatorId:'ops'})
  return (await t.run(ctx=>ctx.db.query('emailOutbox').withIndex('by_key',q=>q.eq('key','admin_invite:'+id)).unique()))!._id
 }
 const a=await invite(roomId),b=await invite(other)
 expect(await t.mutation(internal.outbox.claim,{id:a})).not.toBeNull()
 vi.setSystemTime(Date.now()+16*60_000);await t.mutation(internal.outbox.sweep,{})
 expect((await t.run(ctx=>ctx.db.get(a)))?.status).toBe('failed')
 expect(await t.mutation(internal.outbox.claim,{id:b})).toBeNull()
 vi.setSystemTime(Date.now()+10*60_000);await t.mutation(internal.outbox.sweep,{})
 expect(await t.mutation(internal.outbox.claim,{id:b})).not.toBeNull()
 await t.mutation(internal.outbox.settle,{id:b,attempt:1,ok:false,retryable:false,otpNotIssued:true})
 expect(await t.run(ctx=>ctx.db.query('adminInviteOtpWindows').withIndex('by_email',q=>q.eq('email','crash@example.com')).unique())).toBeNull()
 await t.run(async ctx=>restartFailed(ctx,(await ctx.db.get(a))!))
 expect((await t.mutation(internal.outbox.claim,{id:a}))?.attempts).toBe(2)
})
