// @vitest-environment edge-runtime
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
import {sha256Hex} from '../convex/lib/totp'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
beforeEach(()=>vi.stubEnv('ADC_STAGING_CMS','true'))
afterEach(()=>vi.unstubAllEnvs())
it('never creates links or email without verified administrator and MFA',async()=>{
 const t=convexTest(schema,modules),roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Privée',organizationId:'org',operatorId:'ops'})
 await expect(t.mutation(internal.access.storeInvestorInvite,{roomId,label:'Invitation',email:'investor@example.com',targets:[{capability:'room:read'}],startsAt:Date.now()-1000,expiresAt:Date.now()+86400000,grantUntil:Date.now()+86400000,token:'A'.repeat(43),tokenHash:await sha256Hex('A'.repeat(43))})).rejects.toThrow()
 expect(await t.run(ctx=>ctx.db.query('accessLinks').collect())).toHaveLength(0)
 expect(await t.run(ctx=>ctx.db.query('emailOutbox').collect())).toHaveLength(0)
})
