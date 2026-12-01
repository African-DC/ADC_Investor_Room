// @vitest-environment edge-runtime
import {expect,it} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
import {requireMfa} from '../convex/mfa'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
const U='user_admin'
async function setup(){
 const t=convexTest(schema,modules)
 const mfaId=await t.run(ctx=>ctx.db.insert('adminMfa',{authUserId:U,secretSealed:'x',status:'pending',lastStep:-1,recoveryHashes:[],failures:0,createdAt:Date.now()}))
 return {t,mfaId}
}
const check=(t:ReturnType<typeof convexTest>,sessionId?:string)=>t.withIdentity({subject:U,...(sessionId?{sessionId}:{})}).run(ctx=>requireMfa(ctx,U))
it('session-bound proof is required; pending enrollment never counts',async()=>{
 const {t,mfaId}=await setup()
 await expect(check(t)).rejects.toThrow('MFA required')
 await expect(check(t,'s1')).rejects.toThrow('MFA required')
 // activation with a valid step creates a proof for s1 only
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'pending',userId:U,sessionId:'s1',step:100,activate:['h1','h2']})).toBe(true)
 await expect(check(t,'s1')).resolves.toBeNull()
 await expect(check(t,'s2')).rejects.toThrow('MFA required')
 // replay of same or older step is refused
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s2',step:100})).toBe(false)
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s2',step:101})).toBe(true)
 await expect(check(t,'s2')).resolves.toBeNull()
 // expired proof is refused
 await t.run(async ctx=>{for(const p of await ctx.db.query('adminMfaProofs').collect())await ctx.db.patch(p._id,{expiresAt:Date.now()-1})})
 await expect(check(t,'s1')).rejects.toThrow('MFA required')
})
it('recovery codes are single use; repeated failures lock the account',async()=>{
 const {t,mfaId}=await setup()
 await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'pending',userId:U,sessionId:'s1',step:5,activate:['h1']})
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s3',step:null,recoveryHash:'h1'})).toBe(true)
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s4',step:null,recoveryHash:'h1'})).toBe(false)
 for(let i=0;i<5;i++)await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s5',step:null})
 // even a fresh valid step is refused while locked
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'active',userId:U,sessionId:'s5',step:999})).toBe(false)
 await t.mutation(internal.mfa.resetForUser,{authUserId:U,operatorId:'ops'})
 await expect(check(t,'s3')).rejects.toThrow('MFA required')
})

it('idle expiry is server enforced even with an unexpired legacy proof; activity cannot revive an expired proof',async()=>{
 const {t,mfaId}=await setup()
 await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'pending',userId:U,sessionId:'s1',step:100,activate:['h1']})
 await t.run(async ctx=>{const p=await ctx.db.query('adminMfaProofs').withIndex('by_session',q=>q.eq('sessionId','s1')).unique();if(!p)throw Error('missing proof');await ctx.db.patch(p._id,{lastActivityAt:Date.now()-9*3600_000,expiresAt:Date.now()+3600_000})})
 await expect(check(t,'s1')).rejects.toThrow('MFA required')
})

it('an authenticator attempt cannot activate a replaced enrollment or mutate active state using a stale pending challenge',async()=>{
 const {t,mfaId}=await setup()
 await t.mutation(internal.mfa.resetForUser,{authUserId:U,operatorId:'ops'})
 const replacement=await t.run(ctx=>ctx.db.insert('adminMfa',{authUserId:U,secretSealed:'replacement',status:'pending',lastStep:-1,recoveryHashes:[],failures:0,createdAt:Date.now()}))
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId,expectedStatus:'pending',userId:U,sessionId:'s1',step:100,activate:['old']})).toBe(false)
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId:replacement,expectedStatus:'pending',userId:U,sessionId:'s1',step:100})).toBe(false)
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId:replacement,expectedStatus:'pending',userId:U,sessionId:'s1',step:100,activate:['new']})).toBe(true)
 expect(await t.mutation(internal.mfa.recordAttempt,{mfaId:replacement,expectedStatus:'pending',userId:U,sessionId:'s2',step:101,activate:['stale']})).toBe(false)
 const row=await t.run(ctx=>ctx.db.get(replacement))
 expect(row?.lastStep).toBe(100);expect(row?.recoveryHashes).toEqual(['new'])
 await expect(check(t,'s2')).rejects.toThrow('MFA required')
})
