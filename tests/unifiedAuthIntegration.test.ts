// @vitest-environment edge-runtime
import {afterEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import {register} from '@convex-dev/better-auth/test'
import schema from '../convex/schema'
import {readEmailChallenge} from '../src/features/access/emailChallenge'
import {internal} from '../convex/_generated/api'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
const site='https://adc-test.example.com'
type Mail={to:string[];subject:string;text:string;html:string}
function setup(){
 vi.stubEnv('SITE_URL',site);vi.stubEnv('CONVEX_SITE_URL',site);vi.stubEnv('BETTER_AUTH_SECRET','fixture-only-secret-with-at-least-thirty-two-characters');vi.stubEnv('RESEND_API_KEY','fixture');vi.stubEnv('MAIL_FROM','ADC <test@example.com>');vi.stubEnv('ADC_STAGING_CMS','true')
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
