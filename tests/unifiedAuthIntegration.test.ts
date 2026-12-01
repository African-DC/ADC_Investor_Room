// @vitest-environment edge-runtime
import {afterEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import {register} from '@convex-dev/better-auth/test'
import schema from '../convex/schema'
import {readEmailChallenge} from '../src/features/access/emailChallenge'
import {internal,api} from '../convex/_generated/api'
import {totpAt} from '../convex/lib/totp'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
const site='https://adc-test.example.com'
type Mail={to:string[];subject:string;text:string;html:string}
function setup(){
 vi.stubEnv('SITE_URL',site);vi.stubEnv('CONVEX_SITE_URL',site);vi.stubEnv('BETTER_AUTH_SECRET','fixture-only-secret-with-at-least-thirty-two-characters');vi.stubEnv('RESEND_API_KEY','fixture');vi.stubEnv('MAIL_FROM','ADC <test@example.com>');vi.stubEnv('ADC_STAGING_CMS','true');vi.stubEnv('ADC_STAGING_ADMIN_UI','true');vi.stubEnv('ADC_MFA_KEY','ab'.repeat(32))
 const mails:Mail[]=[]
 vi.stubGlobal('fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
  if(String(input)!=='https://api.resend.com/emails')throw Error('Unexpected outbound request in test')
  mails.push(JSON.parse(String(init?.body)) as Mail)
  return new Response(JSON.stringify({id:'fixture-mail-'+mails.length}),{status:200,headers:{'Content-Type':'application/json'}})
 })
 const t=convexTest(schema,modules);register(t)
 const post=(path:string,body:object,next='/admin')=>t.fetch('/api/auth/'+path,{method:'POST',headers:{'content-type':'application/json',origin:site,'x-adc-login-next':next,'x-forwarded-for':'192.0.2.1'},body:JSON.stringify(body)})
 return {t,post,mails}
}
function credentials(mail:Mail){
 const match=mail.text.match(/Me connecter : (https:\/\/[^\s]+)/),code=mail.text.match(/Code : (\d{6})/)
 expect(match).not.toBeNull();expect(code).not.toBeNull()
 const parsed=readEmailChallenge(new URL(match![1]).hash)
 expect(parsed?.otp).toBe(code![1]);expect(mail.html).toContain(code![1])
 return parsed!
}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
it('actual Better Auth + Convex component issues one email, creates a cookie and rejects reuse of the same code',async()=>{
 const {post,mails}=setup(),email='new-admin@example.com'
 const issue=await post('email-otp/send-verification-otp',{email,type:'sign-in'})
 expect(issue.status).toBe(200);expect(mails).toHaveLength(1)
 const challenge=credentials(mails[0]);expect(challenge.email).toBe(email);expect(challenge.next).toBe('/admin')
 const body={email:challenge.email,otp:challenge.otp}
 const first=await post('sign-in/email-otp',body);expect(first.status).toBe(200);expect(first.headers.get('set-cookie')).toContain('session_token')
 const replay=await post('sign-in/email-otp',body);expect(replay.status).toBeGreaterThanOrEqual(400);expect(replay.headers.get('set-cookie')??'').not.toMatch(/session_token=[^;]+/)
 expect(mails).toHaveLength(1)
})
it('administrator invitation worker delivers one email with an existing code usable without requesting another',async()=>{
 const {t,post,mails}=setup(),email='invited-admin@example.com'
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'ops'})
 await t.mutation(internal.team.inviteInternal,{roomId,email,capabilities:['access:manage'],operatorId:'ops'})
 const row=await t.run(ctx=>ctx.db.query('emailOutbox').first());expect(row).not.toBeNull()
 await t.action(internal.outbox.deliver,{id:row!._id})
 expect(mails).toHaveLength(1);expect(mails[0].to).toEqual([email])
 const challenge=credentials(mails[0]);expect(challenge.next).toBe('/admin')
 expect((await post('sign-in/email-otp',{email,otp:challenge.otp})).status).toBe(200)
 expect(mails).toHaveLength(1)
 expect((await t.run(ctx=>ctx.db.get(row!._id)))?.status).toBe('sent')
})

it('a verified invited account claims exact room rights and completes session-bound authenticator enrollment',async()=>{
 const {t,post,mails}=setup(),email='fixture-full-admin@example.com'
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'ops'})
 await t.mutation(internal.team.inviteInternal,{roomId,email,capabilities:['access:manage','content:review'],operatorId:'ops'})
 expect((await post('email-otp/send-verification-otp',{email,type:'sign-in'})).status).toBe(200)
 const challenge=credentials(mails[0]),signed=await post('sign-in/email-otp',{email,otp:challenge.otp})
 expect(signed.status).toBe(200)
 const cookie=signed.headers.get('set-cookie')!.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0]
 expect(cookie).toBeTruthy()
 const sessionResponse=await t.fetch('/api/auth/get-session',{headers:{cookie:cookie!,origin:site}})
 expect(sessionResponse.status).toBe(200)
 const session=await sessionResponse.json() as {user:{id:string};session:{id:string}}
 expect(session.user.id).toBeTruthy();expect(session.session.id).toBeTruthy()
 const actor=t.withIdentity({subject:session.user.id,sessionId:session.session.id})
 expect((await actor.query(api.adminPanels.bootstrap,{})).kind).toBe('claim')
 expect(await actor.mutation(api.team.claim,{})).toEqual({claimed:1})
 expect((await actor.query(api.adminPanels.bootstrap,{})).kind).toBe('mfa')
 await expect(actor.query(api.admin.sessionCheck,{roomId})).rejects.toThrow('MFA required')
 const enrollment=await actor.action(api.mfa.beginEnroll,{})
 expect(enrollment).not.toBeNull()
 const code=await totpAt(enrollment!.secret,Date.now())
 expect((await actor.action(api.mfa.confirmEnroll,{code})).ok).toBe(true)
 expect((await actor.query(api.adminPanels.bootstrap,{})).kind).toBe('ready')
 expect((await actor.query(api.admin.sessionCheck,{roomId})).capabilities).toEqual(['access:manage','content:review'])
 const other=t.withIdentity({subject:session.user.id,sessionId:'other-fixture-session'})
 await expect(other.query(api.admin.sessionCheck,{roomId})).rejects.toThrow()
 expect((await actor.mutation(api.team.claim,{})).claimed).toBe(0)
})

it('authorized admin updates an existing member without re-invitation, preserves unrelated rights and rejects unauthorized changes',async()=>{
 const {t,post,mails}=setup(),email='manager@example.com'
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'ops'})
 await t.mutation(internal.team.inviteInternal,{roomId,email,capabilities:['access:manage','content:edit'],operatorId:'ops'})
 expect((await post('email-otp/send-verification-otp',{email,type:'sign-in'})).status).toBe(200)
 const signed=await post('sign-in/email-otp',{email,otp:credentials(mails[0]).otp}),cookie=signed.headers.get('set-cookie')!.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0]
 const sess=await (await t.fetch('/api/auth/get-session',{headers:{cookie:cookie!,origin:site}})).json() as {user:{id:string};session:{id:string}}
 const actor=t.withIdentity({subject:sess.user.id,sessionId:sess.session.id});await actor.mutation(api.team.claim,{})
 const enrollment=await actor.action(api.mfa.beginEnroll,{});expect((await actor.action(api.mfa.confirmEnroll,{code:await totpAt(enrollment!.secret,Date.now())})).ok).toBe(true)
 const otherEmail='member@example.com';await t.mutation(internal.team.inviteInternal,{roomId,email:otherEmail,capabilities:['content:review'],operatorId:'ops'})
 expect((await post('email-otp/send-verification-otp',{email:otherEmail,type:'sign-in'})).status).toBe(200)
 const otherSigned=await post('sign-in/email-otp',{email:otherEmail,otp:credentials(mails[mails.length-1]).otp}),otherCookie=otherSigned.headers.get('set-cookie')!.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0]
 const otherSess=await (await t.fetch('/api/auth/get-session',{headers:{cookie:otherCookie!,origin:site}})).json() as {user:{id:string};session:{id:string}}
 const other=t.withIdentity({subject:otherSess.user.id,sessionId:otherSess.session.id});await other.mutation(api.team.claim,{})
 const list=await actor.query(api.team.list,{roomId}),target=list.members.find(m=>!m.self)!,self=list.members.find(m=>m.self)!
 const update=await actor.mutation(api.team.setCapabilities,{roomId,membershipId:target.id,capabilities:['content:review','content:edit'],expectedCapabilities:['content:review']})
 expect(update.member.capabilities).toEqual(['content:review','content:edit'])
 await expect(actor.mutation(api.team.setCapabilities,{roomId,membershipId:target.id,capabilities:['content:edit']})).rejects.toThrow('Cannot delegate')
 await expect(actor.mutation(api.team.setCapabilities,{roomId,membershipId:target.id,capabilities:['content:review','content:edit','finance:edit']})).rejects.toThrow('Cannot delegate')
 await expect(actor.mutation(api.team.setCapabilities,{roomId,membershipId:target.id,capabilities:['content:review'],expectedCapabilities:['content:review']})).rejects.toThrow('Membership rights changed')
 await expect(actor.mutation(api.team.setCapabilities,{roomId,membershipId:self.id,capabilities:['access:manage']})).rejects.toThrow('Cannot change your own rights')
 expect((await actor.query(api.team.list,{roomId})).members.find(m=>m.id===target.id)?.capabilities).toEqual(['content:review','content:edit'])
 const version=await actor.mutation(api.admin.draft,{roomId,slug:'recovery-test',category:'company',order:1,titleFr:'Initial',titleEn:'Initial',bodyFr:'Texte',bodyEn:'Text',source:'Fixture',expectedVersionId:null})
 const sectionId=(await t.run(ctx=>ctx.db.get(version)))!.sectionId
 const payload=JSON.stringify({titleFr:'Saisie privée',titleEn:'Private',source:'',blocksFr:'[]',blocksEn:'[]'})
 const receipt=await actor.mutation(api.admin.recoveryWrite,{roomId,sectionId,baseVersionId:version,payload,expectedUpdatedAt:null})
 expect((await actor.query(api.admin.recoveryRead,{roomId,sectionId}))?.payload).toContain('Saisie privée')
 await expect(actor.mutation(api.admin.recoveryWrite,{roomId,sectionId,baseVersionId:version,payload,expectedUpdatedAt:null})).rejects.toThrow('Recovery conflict')
 await expect(other.query(api.admin.recoveryRead,{roomId,sectionId})).rejects.toThrow()
 const otherEnrollment=await other.action(api.mfa.beginEnroll,{});expect((await other.action(api.mfa.confirmEnroll,{code:await totpAt(otherEnrollment!.secret,Date.now())})).ok).toBe(true)
 expect(await other.query(api.admin.recoveryRead,{roomId,sectionId})).toBeNull()
 expect(await other.mutation(api.admin.recoveryDiscard,{roomId,sectionId,updatedAt:receipt.updatedAt})).toBe(false)
 const next=await other.mutation(api.admin.draft,{roomId,slug:'recovery-test',category:'company',order:1,titleFr:'Concurrent',titleEn:'Concurrent',bodyFr:'Texte',bodyEn:'Text',source:'Fixture',expectedVersionId:version})
 expect((await actor.query(api.admin.recoveryRead,{roomId,sectionId}))?.baseVersionId).toBe(version)
 await expect(actor.mutation(api.admin.recoveryWrite,{roomId,sectionId,baseVersionId:next,payload,expectedUpdatedAt:null})).rejects.toThrow('Recovery conflict')
 expect(await actor.mutation(api.admin.recoveryDiscard,{roomId,sectionId,updatedAt:receipt.updatedAt})).toBe(true)
 expect(await actor.query(api.admin.recoveryRead,{roomId,sectionId})).toBeNull()
 const editorialVersion=await actor.mutation(api.admin.draft,{roomId,slug:'notifications',category:'company',order:2,titleFr:'Notification fictive',titleEn:'Fixture',bodyFr:'Texte',bodyEn:'Text',source:'Fixture',expectedVersionId:null})
 await actor.mutation(api.admin.transition,{roomId,versionId:editorialVersion,action:'submit',assignedReviewerMembershipId:target.id})
 const notices=await other.query(api.admin.editorialNotices,{roomId});expect(notices.items).toHaveLength(1);expect(notices.items[0].kind).toBe('review');expect(notices.items[0].read).toBe(false)
 expect((await actor.query(api.admin.editorialNotices,{roomId})).items).toHaveLength(0)
 await expect(actor.mutation(api.admin.readEditorialNotice,{roomId,noticeId:notices.items[0].id,createdAt:notices.items[0].createdAt})).rejects.toThrow()
 const wrongRoom=await t.mutation(internal.stagingCms.createRoom,{name:'Other fixture',organizationId:'other',operatorId:'ops'})
 await expect(other.query(api.admin.editorialNotices,{roomId:wrongRoom})).rejects.toThrow()
 await expect(other.mutation(api.admin.readEditorialNotice,{roomId,noticeId:notices.items[0].id,createdAt:notices.items[0].createdAt-1})).rejects.toThrow()
 await other.mutation(api.admin.readEditorialNotice,{roomId,noticeId:notices.items[0].id,createdAt:notices.items[0].createdAt})
 expect((await other.query(api.admin.editorialNotices,{roomId})).items[0].read).toBe(true)
 await other.mutation(api.admin.transition,{roomId,versionId:editorialVersion,action:'changes',note:'À vérifier'})
 expect((await other.query(api.admin.editorialNotices,{roomId})).items).toHaveLength(0)
 expect((await actor.query(api.admin.editorialNotices,{roomId})).items[0].kind).toBe('changes')
 await t.mutation(internal.stagingCms.setRoomStatus,{roomId,status:'published',operatorId:'ops'})
 const makeApproved=async(slug:string)=>{
  const id=await actor.mutation(api.admin.draft,{roomId,slug,category:'company',order:3,titleFr:'Fixture',titleEn:'Fixture',bodyFr:'Texte',bodyEn:'Text',source:'Fixture',expectedVersionId:null})
  await actor.mutation(api.admin.transition,{roomId,versionId:id,action:'submit'})
  await other.mutation(api.admin.transition,{roomId,versionId:id,action:'approve'})
  return id
 }
 const scheduled=await makeApproved('scheduled-fixture'),at=Date.now()+120000
 await expect(actor.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'schedule',scheduledAt:at})).rejects.toThrow()
 await expect(other.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'schedule',scheduledAt:Date.now()-1})).rejects.toThrow()
 await other.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'schedule',scheduledAt:at})
 expect(await t.mutation(internal.admin.runScheduledPublications,{})).toBe(0)
 await expect(other.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'cancelSchedule',scheduledAt:at-1})).rejects.toThrow()
 await other.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'cancelSchedule',scheduledAt:at})
 expect((await t.run(ctx=>ctx.db.get(scheduled)))?.scheduleStatus).toBe('cancelled')
 await other.mutation(api.admin.transition,{roomId,versionId:scheduled,action:'schedule',scheduledAt:at+1000})
 await t.run(ctx=>ctx.db.patch(scheduled,{scheduledAt:Date.now()-1}))
 expect(await t.mutation(internal.admin.runScheduledPublications,{})).toBe(1)
 expect((await t.run(ctx=>ctx.db.get(scheduled)))?.state).toBe('published')
 expect(await t.mutation(internal.admin.runScheduledPublications,{})).toBe(0)
 const revoked=await makeApproved('revoked-schedule')
 await other.mutation(api.admin.transition,{roomId,versionId:revoked,action:'schedule',scheduledAt:Date.now()+120000})
 await t.run(ctx=>ctx.db.patch(revoked,{scheduledAt:Date.now()-1}))
 await t.run(async ctx=>{await ctx.db.patch(target.id,{revokedAt:Date.now()})})
 expect(await t.mutation(internal.admin.runScheduledPublications,{})).toBe(1)
 expect((await t.run(ctx=>ctx.db.get(revoked)))?.scheduleStatus).toBe('blocked')
 expect((await t.run(ctx=>ctx.db.get(revoked)))?.state).toBe('approved')
 await expect(other.query(api.admin.editorialNotices,{roomId})).rejects.toThrow()
})

it('upload retries are scoped to the authorized room and actor and commit only one document per key',async()=>{
 const {t,post,mails}=setup(),email='upload-admin@example.com'
 vi.stubEnv('ADC_CONVEX_UPLOAD_ENABLED','true')
 const secret='fixture-upload-secret-at-least-thirty-two-characters'
 vi.stubEnv('ADC_DOCUMENT_UPLOAD_SECRET',secret)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'ops'})
 const otherRoom=await t.mutation(internal.stagingCms.createRoom,{name:'Other fixture',organizationId:'fixture',operatorId:'ops'})
 await t.mutation(internal.team.inviteInternal,{roomId,email,capabilities:['content:edit'],operatorId:'ops'})
 expect((await post('email-otp/send-verification-otp',{email,type:'sign-in'})).status).toBe(200)
 const signed=await post('sign-in/email-otp',{email,otp:credentials(mails[0]).otp}),cookie=signed.headers.get('set-cookie')!.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0]
 const sess=await (await t.fetch('/api/auth/get-session',{headers:{cookie:cookie!,origin:site}})).json() as {user:{id:string};session:{id:string}}
 const actor=t.withIdentity({subject:sess.user.id,sessionId:sess.session.id});await actor.mutation(api.team.claim,{})
 const enrollment=await actor.action(api.mfa.beginEnroll,{});expect((await actor.action(api.mfa.confirmEnroll,{code:await totpAt(enrollment!.secret,Date.now())})).ok).toBe(true)
 const bytes=new TextEncoder().encode('%PDF-1.4\nSynthetic receipt\n%%EOF')
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 const store=()=>t.run(ctx=>ctx.storage.store(new Blob([bytes],{type:'application/pdf'})))
 const meta={roomId,titleFr:'Rapport',titleEn:'Report',category:'finance',sha256,sizeBytes:bytes.length,secret,uploadKey:'12345678-1234-4123-8123-123456789abc'}
 expect(await actor.mutation(api.documents.findUpload,meta)).toBeNull()
 const storageId=await store(),secondStorage=await store()
 const [first,second]=await Promise.all([actor.mutation(api.documents.completeUpload,{...meta,storageId}),actor.mutation(api.documents.completeUpload,{...meta,storageId:secondStorage})])
 expect(first).toBe(second)
 expect(await actor.mutation(api.documents.findUpload,meta)).toBe(first)
 await expect(actor.mutation(api.documents.findUpload,{...meta,titleEn:'Changed'})).rejects.toThrow('Upload attempt conflict')
 await expect(actor.mutation(api.documents.findUpload,{...meta,sha256:'0'.repeat(64)})).rejects.toThrow('Upload attempt conflict')
 await expect(actor.mutation(api.documents.findUpload,{...meta,roomId:otherRoom})).rejects.toThrow()
 await expect(t.mutation(api.documents.findUpload,meta)).rejects.toThrow()
 const intentional=await actor.mutation(api.documents.completeUpload,{...meta,uploadKey:'12345678-1234-4123-8123-123456789abd',storageId:await store()})
 expect(intentional).not.toBe(first)
 expect(await t.run(async ctx=>(await ctx.db.query('documents').withIndex('by_room',q=>q.eq('roomId',roomId)).collect()).length)).toBe(2)
 expect(await t.run(async ctx=>(await ctx.db.query('auditLogs').withIndex('by_actor',q=>q.eq('actorId',sess.user.id)).collect()).filter(x=>x.event==='document.uploaded').length)).toBe(2)
 // Both competing storage objects remain intact; exactly one is unreferenced.
 const archived=await t.run(async ctx=>{
  const d=(await ctx.db.get(intentional))!,version=(await ctx.db.get(d.currentVersionId!))!
  await ctx.db.patch(d._id,{status:'archived'});await ctx.db.patch(version._id,{state:'archived'})
  return version.storageId
 })
 const extra=await t.run(ctx=>ctx.storage.store(new Blob(['fixture'],{type:'text/plain'})))
 const current=await t.query(internal.documents.auditStorage,{cursor:null,asOf:Date.now()})
 expect(current.referenced).toBe(2);expect(current.recent).toBe(1);expect(current.other).toBe(1);expect(current.candidates).toEqual([])
 const mature=await t.query(internal.documents.auditStorage,{cursor:null,asOf:Date.now()+24*60*60*1000+1000})
 expect(mature.candidates).toHaveLength(1);expect(mature.candidateBytes).toBe(bytes.length)
 expect([storageId,secondStorage]).toContain(mature.candidates[0].storageId)
 expect(mature.candidates[0].storageId).not.toBe(archived);expect(mature.candidates[0].storageId).not.toBe(extra)
 expect(await t.run(ctx=>ctx.db.system.get(mature.candidates[0].storageId))).not.toBeNull()
 // Published-only index must not count archived/draft rows against the investor cap.
 vi.stubEnv('ADC_CONVEX_PORTAL_ENABLED','true');vi.stubEnv('ADC_CONVEX_DOCUMENTS_ENABLED','true')
 const readGrant=await t.run(async ctx=>{
  await ctx.db.patch(roomId,{status:'published',ndaVersion:'fixture-nda',ndaTextFr:'Fixture',ndaTextEn:'Fixture'})
  const d=(await ctx.db.get(first))!
  await ctx.db.patch(d._id,{status:'published'})
  await ctx.db.patch(d.currentVersionId!,{state:'published',scanStatus:'clean'})
  for(let i=0;i<105;i++)await ctx.db.insert('documents',{roomId,titleFr:'Fixture '+i,titleEn:'Fixture '+i,category:'finance',status:i%2?'draft':'archived'})
  await ctx.db.insert('documents',{roomId:otherRoom,titleFr:'Other room',titleEn:'Other room',category:'finance',status:'published',currentVersionId:d.currentVersionId})
  await ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'room:read',effect:'allow'})
  return ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',resourceId:first,effect:'allow'})
 })
 await t.run(async ctx=>{
  for(let i=0;i<103;i++){
   const p=await ctx.db.insert('investorProfiles',{authUserId:'directory-fixture-'+i,name:'Investisseur '+i,email:'fixture'+i+'@example.test',createdAt:Date.now(),updatedAt:Date.now()})
   await ctx.db.insert('roomApplicants',{roomId,profileId:p})
  }
  for(let i=0;i<201;i++)await ctx.db.insert('accessGrants',{roomId,authUserId:'directory-fixture-102',capability:'room:read',effect:'deny',revokedAt:Date.now()})
 })
 const initialMembership=await t.run(async ctx=>{const m=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',sess.user.id).eq('roomId',roomId)).unique();await ctx.db.patch(m!._id,{capabilities:['content:edit','access:manage']});return m!._id})
 const firstDirectory=await actor.query(api.admin.applicantPage,{roomId,cursor:null})
 expect(firstDirectory.done).toBe(false)
 expect(firstDirectory.items).toHaveLength(25)
 expect(firstDirectory.items.find(p=>p.name==='Investisseur 102')).toMatchObject({grantsUnavailable:true,grants:[]})
 let directory=firstDirectory;const directoryNames=new Set(directory.items.map(p=>p.name))
 for(let i=0;i<8&&!directory.done;i++){directory=await actor.query(api.admin.applicantPage,{roomId,cursor:directory.cursor});for(const p of directory.items)directoryNames.add(p.name)}
 expect(directory.done).toBe(true);expect(directoryNames.has('Investisseur 0')).toBe(true)
 await expect(actor.query(api.admin.applicantPage,{roomId:otherRoom,cursor:null})).rejects.toThrow()
 await expect(t.query(api.admin.applicantPage,{roomId,cursor:null})).rejects.toThrow()
 const fullDash=await actor.query(api.admin.dashboard,{roomId})
 expect(fullDash.applicantsTruncated).toBe(true);expect(fullDash.applicants).toHaveLength(25)
 await t.run(ctx=>ctx.db.patch(initialMembership,{capabilities:['investors:read']}))
 expect((await actor.query(api.admin.applicantPage,{roomId,cursor:null})).items.every(p=>p.grantsUnavailable&&p.grants.length===0)).toBe(true)
 await t.run(ctx=>ctx.db.patch(initialMembership,{capabilities:['content:edit']}))
 await expect(actor.query(api.admin.applicantPage,{roomId,cursor:null})).rejects.toThrow()
 const adminDash=await actor.query(api.admin.dashboard,{roomId})
 expect(adminDash.documentsTruncated).toBe(true)
 expect(adminDash.documents).toHaveLength(100)
 let adminPage=await actor.query(api.admin.documentPage,{roomId,cursor:null})
 const adminIds=adminPage.items.map(x=>x.id)
 for(let i=0;!adminPage.done&&i<10;i++){adminPage=await actor.query(api.admin.documentPage,{roomId,cursor:adminPage.cursor});adminIds.push(...adminPage.items.map(x=>x.id))}
 expect(adminPage.done).toBe(true)
 expect(new Set(adminIds).size).toBe(107)
 expect(adminIds).toContain(first)
 const foreignDoc=await t.run(ctx=>ctx.db.query('documents').withIndex('by_room',q=>q.eq('roomId',otherRoom)).first())
 const referenced=await actor.query(api.admin.documentPage,{roomId,cursor:null,ids:[first,first,foreignDoc!._id,'not-an-id']})
 expect(referenced.items.map(x=>x.id)).toEqual([first])
 expect(referenced.done).toBe(true)
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null,ids:Array(51).fill(first)})).rejects.toThrow()
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null,ids:[first],search:'Rapport'})).rejects.toThrow()
 await expect(t.query(api.admin.documentPage,{roomId,cursor:null,ids:[first]})).rejects.toThrow()
 const match=await actor.query(api.admin.documentPage,{roomId,cursor:null,status:'archived',category:'finance',search:'Fixture 104'})
 expect(match.items.map(x=>x.titleFr)).toEqual(['Fixture 104'])
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null,purpose:'finance'})).rejects.toThrow()
 const membership=await t.run(async ctx=>{const m=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',sess.user.id).eq('roomId',roomId)).unique();await ctx.db.patch(m!._id,{capabilities:['finance:edit']});return m!._id})
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null})).rejects.toThrow()
 const proofs=await actor.query(api.admin.documentPage,{roomId,cursor:null,purpose:'finance',ids:[first,intentional,foreignDoc!._id]})
 expect(proofs.items.map(d=>d.id)).toEqual([first])
 expect((await actor.query(api.admin.documentPage,{roomId,cursor:null,purpose:'finance'})).items.map(d=>d.id)).toEqual([first])
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null,purpose:'finance',status:'draft'})).rejects.toThrow()
 await expect(actor.query(api.admin.documentPage,{roomId:otherRoom,cursor:null,purpose:'finance'})).rejects.toThrow()
 await t.run(ctx=>ctx.db.patch(membership,{capabilities:['content:edit']}))
 await expect(actor.query(api.admin.documentPage,{roomId:otherRoom,cursor:null})).rejects.toThrow()
 await expect(t.query(api.admin.documentPage,{roomId,cursor:null})).rejects.toThrow()
 expect(await actor.query(api.documents.list,{roomId})).toEqual([])
 expect(await actor.query(api.documents.listPage,{roomId,cursor:null})).toEqual({items:[],cursor:null,done:true})
 expect(await actor.query(api.documents.resolveItems,{roomId,documentIds:[first]})).toEqual([])
 await actor.mutation(api.portal.acceptNda,{roomId,version:'fixture-nda',accepted:true})
 const expected=[{id:first,titleFr:'Rapport',titleEn:'Report',category:'finance',version:1,sizeBytes:bytes.length,download:false}]
 expect(await actor.query(api.documents.list,{roomId})).toEqual(expected)
 expect((await actor.query(api.admin.publishedPreview,{roomId}))?.documents).toEqual(expected)
 expect(await actor.query(api.documents.list,{roomId:otherRoom})).toEqual([])
 expect(await t.query(api.documents.list,{roomId})).toEqual([])
 // A scoped reader must still get their document in a room with >100 published rows.
 const wideGrant=await t.run(async ctx=>{
  for(let i=0;i<105;i++)await ctx.db.insert('documents',{roomId,titleFr:'Published fixture '+i,titleEn:'Published fixture '+i,category:'finance',status:'published'})
  const foreign=await ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',otherRoom).eq('status','published')).first()
  await ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',resourceId:foreign!._id,effect:'allow'})
  await ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',resourceId:first,effect:'allow',expiresAt:Date.now()-1000})
  return ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',effect:'allow',startsAt:Date.now()+60000})
 })
 expect(await actor.query(api.documents.list,{roomId})).toEqual(expected)
 await t.run(ctx=>ctx.db.patch(wideGrant,{startsAt:Date.now()-1000}))
 await expect(actor.query(api.documents.list,{roomId})).rejects.toThrow('Pagination required')
 const lateStorage=await store()
 const late=await t.run(async ctx=>{
  const id=await ctx.db.insert('documents',{roomId,titleFr:'Dernier PDF',titleEn:'Last PDF',category:'finance',status:'published'})
  const version=await ctx.db.insert('documentVersions',{roomId,documentId:id,version:1,storageId:lateStorage,sha256,sizeBytes:bytes.length,mime:'application/pdf',scanStatus:'clean',state:'published',createdAt:Date.now(),authorId:sess.user.id})
  await ctx.db.patch(id,{currentVersionId:version});return id
 })
 const preview=await actor.query(api.admin.publishedPreview,{roomId})
 expect(preview?.documents).toEqual(expected)
 expect(preview?.documentPage.done).toBe(false)
 const previewIds=preview!.documents.map(d=>d.id)
 let pp=preview!.documentPage
 for(let i=0;i<8&&!pp.done;i++){
  const p=await actor.query(api.admin.publishedPreviewPage,{roomId,cursor:pp.cursor})
  expect(p.items.every(d=>d.download===false)).toBe(true)
  previewIds.push(...p.items.map(d=>d.id));pp={cursor:p.cursor,done:p.done}
 }
 expect(pp.done).toBe(true);expect(previewIds).toEqual([first,late])
 expect((await actor.query(api.admin.publishedPreviewRefs,{roomId,documentIds:[late,first,late,foreignDoc!._id,'invalid']})).map(d=>d.id)).toEqual([late,first])
 await expect(actor.query(api.admin.publishedPreviewRefs,{roomId,documentIds:[intentional]})).resolves.toEqual([])
 await expect(actor.query(api.admin.publishedPreviewPage,{roomId:otherRoom,cursor:null})).rejects.toThrow()
 await expect(t.query(api.admin.publishedPreviewPage,{roomId,cursor:null})).rejects.toThrow()
 await expect(t.query(api.admin.publishedPreviewRefs,{roomId,documentIds:[first]})).rejects.toThrow()
 await expect(actor.query(api.admin.publishedPreviewRefs,{roomId,documentIds:Array(101).fill(first)})).rejects.toThrow()
 const firstPage=await actor.query(api.documents.listPage,{roomId,cursor:null})
 expect(firstPage.items).toEqual(expected);expect(firstPage.done).toBe(false);expect(firstPage.cursor).toBeTruthy()
 const found=[...firstPage.items.map(x=>x.id)]
 let page=firstPage,emptyContinuation=false
 for(let i=0;i<8&&!page.done;i++){
  page=await actor.query(api.documents.listPage,{roomId,cursor:page.cursor})
  if(!page.items.length&&!page.done)emptyContinuation=true
  found.push(...page.items.map(x=>x.id))
 }
 expect(page.done).toBe(true);expect(page.cursor).toBeNull();expect(emptyContinuation).toBe(true)
 expect(found).toEqual([first,late])
 const foreign=await t.run(async ctx=>(await ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',otherRoom).eq('status','published')).first())!._id)
 expect((await actor.query(api.documents.resolveItems,{roomId,documentIds:[late,first,late,foreign,'invalid']})).map(x=>x.id)).toEqual([late,first])
 expect(await t.query(api.documents.listPage,{roomId,cursor:null})).toEqual({items:[],cursor:null,done:true})
 expect(await t.query(api.documents.resolveItems,{roomId,documentIds:[first]})).toEqual([])
 expect(await actor.query(api.documents.listPage,{roomId:otherRoom,cursor:null})).toEqual({items:[],cursor:null,done:true})
 await expect(actor.query(api.documents.resolveItems,{roomId,documentIds:Array(101).fill(first)})).rejects.toThrow('Too many document references')
 const lateDeny=await t.run(ctx=>ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',resourceId:late,effect:'deny'}))
 expect(await actor.query(api.documents.resolveItems,{roomId,documentIds:[late]})).toEqual([])
 await t.run(ctx=>ctx.db.delete(lateDeny))
 const wideDeny=await t.run(ctx=>ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',effect:'deny'}))
 expect(await actor.query(api.documents.list,{roomId})).toEqual([])
 expect(await actor.query(api.documents.listPage,{roomId,cursor:firstPage.cursor})).toEqual({items:[],cursor:null,done:true})
 expect(await actor.query(api.documents.resolveItems,{roomId,documentIds:[first,late]})).toEqual([])
 await t.run(async ctx=>{await ctx.db.delete(wideGrant);await ctx.db.delete(wideDeny)})
 expect(await actor.query(api.documents.listPage,{roomId,cursor:null})).toEqual({items:expected,cursor:null,done:true})
 expect(await actor.query(api.documents.listPage,{roomId,cursor:firstPage.cursor})).toEqual({items:[],cursor:null,done:true})
 expect(await actor.query(api.documents.resolveItems,{roomId,documentIds:[first,late]})).toEqual(expected)
 await t.run(ctx=>ctx.db.insert('accessGrants',{roomId,authUserId:sess.user.id,capability:'document:read',resourceId:first,effect:'deny'}))
 expect(await actor.query(api.documents.list,{roomId})).toEqual([])
 await t.run(async ctx=>{
  const denies=await ctx.db.query('accessGrants').withIndex('by_user_room',q=>q.eq('authUserId',sess.user.id).eq('roomId',roomId)).collect()
  for(const deny of denies)if(deny.effect==='deny')await ctx.db.delete(deny._id)
  await ctx.db.patch(readGrant,{revokedAt:Date.now()})
 })
 expect(await actor.query(api.documents.list,{roomId})).toEqual([])
 await t.mutation(internal.admin.revokeMembership,{roomId,authUserId:sess.user.id})
 await expect(actor.query(api.admin.publishedPreview,{roomId})).rejects.toThrow()
 await expect(actor.query(api.admin.publishedPreviewPage,{roomId,cursor:preview!.documentPage.cursor})).rejects.toThrow()
 await expect(actor.query(api.admin.publishedPreviewRefs,{roomId,documentIds:[late]})).rejects.toThrow()
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null})).rejects.toThrow()
 await expect(actor.query(api.admin.documentPage,{roomId,cursor:null,ids:[first]})).rejects.toThrow()
 await expect(actor.mutation(api.documents.findUpload,meta)).rejects.toThrow()
})

it('storage inventory is bounded and can resume with an opaque cursor without deleting files',async()=>{
 const {t}=setup()
 const ids=await t.run(async ctx=>{
  const rows=[]
  for(let i=0;i<51;i++)rows.push(await ctx.storage.store(new Blob(['%PDF-1.4 '+i],{type:'application/pdf'})))
  return rows
 })
 const asOf=Date.now()+24*60*60*1000+1000
 const first=await t.query(internal.documents.auditStorage,{cursor:null,asOf})
 expect(first.scanned).toBe(50);expect(first.done).toBe(false)
 const second=await t.query(internal.documents.auditStorage,{cursor:first.cursor,asOf})
 expect(second.scanned).toBe(1);expect(second.done).toBe(true)
 expect(new Set([...first.candidates,...second.candidates].map(x=>x.storageId))).toEqual(new Set(ids))
 await expect(t.query(internal.documents.auditStorage,{cursor:null,asOf:NaN})).rejects.toThrow()
 expect(await t.run(ctx=>ctx.db.system.get(ids[0]))).not.toBeNull()
})

it('large PDF ticket binds the transfer to room, actor, origin, bytes and a fresh MFA-checked completion',async()=>{
 const {t,post,mails}=setup(),email='large-upload-admin@example.com'
 const secret='fixture-upload-secret-at-least-thirty-two-characters'
 vi.stubEnv('ADC_CONVEX_UPLOAD_ENABLED','true');vi.stubEnv('ADC_DOCUMENT_UPLOAD_SECRET',secret)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture large PDF',organizationId:'fixture',operatorId:'ops'})
 await t.mutation(internal.team.inviteInternal,{roomId,email,capabilities:['content:edit'],operatorId:'ops'})
 expect((await post('email-otp/send-verification-otp',{email,type:'sign-in'})).status).toBe(200)
 const signed=await post('sign-in/email-otp',{email,otp:credentials(mails[0]).otp}),cookie=signed.headers.get('set-cookie')!.match(/(?:__Secure-)?better-auth\.session_token=[^;]+/)?.[0]
 const sess=await (await t.fetch('/api/auth/get-session',{headers:{cookie:cookie!,origin:site}})).json() as {user:{id:string};session:{id:string}}
 const actor=t.withIdentity({subject:sess.user.id,sessionId:sess.session.id});await actor.mutation(api.team.claim,{})
 const enrollment=await actor.action(api.mfa.beginEnroll,{});expect((await actor.action(api.mfa.confirmEnroll,{code:await totpAt(enrollment!.secret,Date.now())})).ok).toBe(true)
 const bytes=new Uint8Array(6*1024*1024);bytes.set(new TextEncoder().encode('%PDF-1.4\nFixture'))
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 const meta={roomId,titleFr:'Rapport',titleEn:'Report',category:'finance',sha256,sizeBytes:bytes.length,secret,uploadKey:'12345678-1234-4123-8123-123456789abc'},ticket='ab'.repeat(32)
 await expect(t.mutation(api.documents.beginLargeUpload,{...meta,ticket,origin:site})).rejects.toThrow()
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta,ticket,origin:site})).toEqual({status:'ready',ticket})
 expect(await t.mutation(internal.documents.claimLargeUpload,{ticket,origin:'https://other.example.com'})).toBeNull()
 await expect(actor.mutation(api.documents.finishLargeUpload,{...meta,ticket})).rejects.toThrow()
 const send=()=>t.fetch('/adc/storage/upload',{method:'POST',headers:{origin:site,'content-type':'application/pdf','x-adc-upload-ticket':ticket},body:bytes})
 expect((await send()).status).toBe(201);expect((await send()).status).toBe(404)
 const storedTicket=await t.run(ctx=>ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',ticket)).unique())
 expect(storedTicket?.state).toBe('stored');expect(storedTicket!.expiresAt-Date.now()).toBeGreaterThan(50*60*1000)
 await expect(t.mutation(api.documents.finishLargeUpload,{...meta,ticket})).rejects.toThrow()
 await expect(actor.mutation(api.documents.finishLargeUpload,{...meta,titleEn:'Wrong title',ticket})).rejects.toThrow()
 const id=await actor.mutation(api.documents.finishLargeUpload,{...meta,ticket})
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta,ticket:'cd'.repeat(32),origin:site})).toEqual({status:'confirmed',documentId:id})
 const document=await t.run(ctx=>ctx.db.get(id))
 const version=await t.run(ctx=>ctx.db.get(document!.currentVersionId!))
 expect(document?.status).toBe('draft');expect(version?.scanStatus).toBe('pending');expect(version?.sizeBytes).toBe(bytes.length);expect(version?.sha256).toBe(sha256)
 const meta2={...meta,uploadKey:'12345678-1234-4123-8123-123456789abd'},ticket2='ef'.repeat(32)
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta2,ticket:ticket2,origin:site})).toEqual({status:'ready',ticket:ticket2})
 expect(await t.mutation(internal.documents.claimLargeUpload,{ticket:ticket2,origin:site})).toEqual({sizeBytes:bytes.length})
 const otherStorage=await t.run(ctx=>ctx.storage.store(new Blob([new Uint8Array(bytes.length)],{type:'application/pdf'})))
 expect(await t.mutation(internal.documents.recordLargeUpload,{ticket:ticket2,storageId:otherStorage})).toBe(false)
 await t.mutation(internal.documents.abandonLargeUpload,{ticket:ticket2})
 await expect(actor.mutation(api.documents.finishLargeUpload,{...meta2,ticket:ticket2})).rejects.toThrow()
 // Expired tickets must not consume a room/author's active quota.
 await t.run(async ctx=>{for(let i=0;i<20;i++)await ctx.db.insert('documentUploadTickets',{ticket:i.toString(16).padStart(64,'0'),roomId,authorId:sess.user.id,uploadKey:'expired-'+i,metadata:'[]',sha256,sizeBytes:bytes.length,origin:site,state:'ready',expiresAt:Date.now()-1000})})
 const meta3={...meta,uploadKey:'12345678-1234-4123-8123-123456789abe'},ticket3='12'.repeat(32)
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta3,ticket:ticket3,origin:site})).toEqual({status:'ready',ticket:ticket3})
 expect(await t.mutation(internal.documents.claimLargeUpload,{ticket:ticket3,origin:site})).toEqual({sizeBytes:bytes.length})
 const stored=await t.run(ctx=>ctx.storage.store(new Blob([bytes],{type:'application/pdf'})))
 expect(await t.mutation(internal.documents.recordLargeUpload,{ticket:ticket3,storageId:stored})).toBe(true)
 expect(await t.mutation(internal.documents.claimLargeUpload,{ticket:ticket3,origin:site})).toBeNull()
 const recovered=await actor.mutation(api.documents.beginLargeUpload,{...meta3,ticket:'34'.repeat(32),origin:site})
 expect(recovered.status).toBe('confirmed')
 if(recovered.status==='confirmed')expect(await actor.mutation(api.documents.finishLargeUpload,{...meta3,ticket:ticket3})).toBe(recovered.documentId)
 const meta4={...meta,uploadKey:'12345678-1234-4123-8123-123456789abf'},ticket4='56'.repeat(32),ticket5='78'.repeat(32)
 const partSize=2*1024*1024
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta4,ticket:ticket4,origin:site,chunked:true})).toEqual({status:'ready',ticket:ticket4,offset:0})
 const part=(token:string,offset:number,body:Uint8Array,origin=site)=>t.fetch('/adc/storage/upload',{method:'POST',headers:{origin,'content-type':'application/octet-stream','x-adc-upload-ticket':token,'x-adc-upload-offset':String(offset)},body})
 expect((await part(ticket4,partSize,bytes.slice(0,partSize))).status).toBe(404)
 expect((await part(ticket4,0,bytes.slice(0,partSize),'https://other.example.com')).status).toBe(404)
 expect((await part(ticket4,0,bytes.slice(0,partSize-1))).status).toBe(400)
 expect((await part(ticket4,0,bytes.slice(0,partSize))).status).toBe(201)
 expect((await part(ticket4,0,bytes.slice(0,partSize))).status).toBe(404)
 expect(await actor.mutation(api.documents.beginLargeUpload,{...meta4,ticket:ticket5,origin:site,chunked:true})).toEqual({status:'ready',ticket:ticket5,offset:partSize})
 expect((await part(ticket4,partSize,bytes.slice(partSize,partSize*2))).status).toBe(404)
 expect((await part(ticket5,partSize,bytes.slice(partSize,partSize*2))).status).toBe(201)
 expect((await part(ticket5,bytes.length,new Uint8Array(0))).status).toBe(404)
 expect((await part(ticket5,partSize*2,bytes.slice(partSize*2))).status).toBe(201)
 const before=await t.run(ctx=>ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',ticket5)).unique())
 expect(before?.parts).toHaveLength(3)
 expect((await part(ticket5,bytes.length,new Uint8Array(0))).status).toBe(201)
 const after=await t.run(ctx=>ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',ticket5)).unique())
 expect(after?.state).toBe('stored');expect(after?.parts).toEqual([])
 for(const partId of before!.parts!)expect(await t.run(ctx=>ctx.db.system.get(partId))).toBeNull()
 const chunkedId=await actor.mutation(api.documents.finishLargeUpload,{...meta4,ticket:ticket5})
 const chunkedDoc=await t.run(ctx=>ctx.db.get(chunkedId))
 expect((await t.run(ctx=>ctx.db.get(chunkedDoc!.currentVersionId!)))?.sha256).toBe(sha256)
})
