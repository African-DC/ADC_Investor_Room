// @vitest-environment edge-runtime
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
beforeEach(()=>vi.stubEnv('ADC_STAGING_CMS','true'))
afterEach(()=>vi.unstubAllEnvs())
it('requires independent approval, preserves live version, returns corrections and rejects stale saves',async()=>{
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'author'})
 const args={roomId,slug:'fixture',category:'company',order:1,titleFr:'Titre',titleEn:'Title',bodyFr:'Texte',bodyEn:'Text',source:'Fixture',operatorId:'author'}
 const v1=await t.mutation(internal.stagingCms.draft,{...args,expectedVersionId:null})
 await t.mutation(internal.stagingCms.submit,{versionId:v1,operatorId:'author'})
 await expect(t.mutation(internal.stagingCms.publish,{versionId:v1,operatorId:'reviewer'})).rejects.toThrow()
 await expect(t.mutation(internal.stagingCms.reviewDecision,{versionId:v1,operatorId:'author',action:'approve'})).rejects.toThrow()
 await t.mutation(internal.stagingCms.reviewDecision,{versionId:v1,operatorId:'reviewer',action:'approve'})
 await expect(t.mutation(internal.stagingCms.publish,{versionId:v1,operatorId:'author'})).rejects.toThrow('Separate reviewer required')
 await t.mutation(internal.stagingCms.publish,{versionId:v1,operatorId:'reviewer'})
 const v2=await t.mutation(internal.stagingCms.draft,{...args,expectedVersionId:v1})
 await expect(t.mutation(internal.stagingCms.draft,{...args,expectedVersionId:v1})).rejects.toThrow('Version conflict')
 await t.mutation(internal.stagingCms.submit,{versionId:v2,operatorId:'author'})
 await expect(t.mutation(internal.stagingCms.draft,{...args,expectedVersionId:v2})).rejects.toThrow('Withdraw review')
 await expect(t.mutation(internal.stagingCms.reviewDecision,{versionId:v2,operatorId:'reviewer',action:'changes',note:' '})).rejects.toThrow('Invalid content')
 await expect(t.mutation(internal.stagingCms.reviewDecision,{versionId:v2,operatorId:'reviewer',action:'withdraw'})).rejects.toThrow('Invalid transition')
 await t.mutation(internal.stagingCms.reviewDecision,{versionId:v2,operatorId:'reviewer',action:'changes',note:'Vérifier les chiffres'})
 const saved=await t.run(async ctx=>({version:await ctx.db.get(v2),section:await ctx.db.query('sections').first()}))
 expect(saved.version?.state).toBe('changes');expect(saved.version?.reviewNote).toBe('Vérifier les chiffres');expect(saved.section?.publishedVersionId).toBe(v1)
 const v3=await t.mutation(internal.stagingCms.draft,{...args,expectedVersionId:v2})
 await expect(t.mutation(internal.stagingCms.reviewDecision,{versionId:v2,operatorId:'reviewer',action:'approve'})).rejects.toThrow('Invalid version')
 await t.mutation(internal.stagingCms.submit,{versionId:v3,operatorId:'author'})
 await t.mutation(internal.stagingCms.reviewDecision,{versionId:v3,operatorId:'reviewer',action:'approve'})
 await t.mutation(internal.stagingCms.reviewDecision,{versionId:v3,operatorId:'author',action:'withdraw'})
 await expect(t.mutation(internal.stagingCms.publish,{versionId:v3,operatorId:'reviewer'})).rejects.toThrow('Separate reviewer required')
 const after=await t.run(async ctx=>({version:await ctx.db.get(v3),prior:await ctx.db.get(v2),section:await ctx.db.query('sections').first()}))
 expect(after.version?.state).toBe('draft');expect(after.version?.reviewerId).toBeUndefined();expect(after.prior?.reviewNote).toBe('Vérifier les chiffres');expect(after.section?.publishedVersionId).toBe(v1)
})
