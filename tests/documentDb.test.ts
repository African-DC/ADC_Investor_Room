// @vitest-environment edge-runtime
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {api,internal} from '../convex/_generated/api'
import {storePdf} from './storageFixture'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
beforeEach(()=>vi.stubEnv('ADC_STAGING_CMS','true'))
afterEach(()=>vi.unstubAllEnvs())
it('unscanned document cannot publish, requires separate operator, storage hash/size bound, single use',async()=>{
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'author'})
 const file=await storePdf(t)
 const args={roomId,titleFr:'PDF fictif',titleEn:'Fixture PDF',category:'legal',operatorId:'author'}
 await expect(t.mutation(internal.documents.registerDraft,{...args,...file,sha256:'b'.repeat(64)})).rejects.toThrow('Invalid document')
 await expect(t.mutation(internal.documents.registerDraft,{...args,...file,sizeBytes:file.sizeBytes+1})).rejects.toThrow('Invalid document')
 const documentId=await t.mutation(internal.documents.registerDraft,{...args,...file})
 await expect(t.mutation(internal.documents.registerDraft,{...args,...file})).rejects.toThrow('Invalid document')
 const versionId=await t.run(async ctx=>{const d=await ctx.db.get(documentId);if(!d?.currentVersionId)throw Error('Missing fixture');return d.currentVersionId})
 await expect(t.mutation(internal.documents.publish,{documentId,operatorId:'reviewer'})).rejects.toThrow('Publication denied')
 await t.mutation(internal.documents.recordScan,{versionId,storageId:file.storageId,sha256:file.sha256,status:'clean',operatorId:'scanner'})
 await expect(t.mutation(internal.documents.publish,{documentId,operatorId:'author'})).rejects.toThrow('Publication denied')
 await t.mutation(internal.documents.publish,{documentId,operatorId:'reviewer'})
 expect(await t.run(async ctx=>(await ctx.db.get(documentId))?.status)).toBe('published')
 const other=await t.mutation(internal.stagingCms.createRoom,{name:'Other fixture',organizationId:'fixture',operatorId:'author'})
 await expect(t.mutation(internal.documents.grant,{roomId:other,documentId,authUserId:'fixture',capability:'document:read',effect:'allow',operatorId:'reviewer'})).rejects.toThrow('Invalid scope')
 expect(await t.query(api.documents.list,{roomId})).toEqual([])
 expect(await t.mutation(api.documents.authorizeDelivery,{roomId,documentId,download:false,deliverySecret:'wrong'})).toBeNull()
})

it('page drafts accept only same-room document references',async()=>{
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'fixture',operatorId:'author'})
 const other=await t.mutation(internal.stagingCms.createRoom,{name:'Other fixture',organizationId:'fixture',operatorId:'author'})
 const file=await storePdf(t)
 const documentId=await t.mutation(internal.documents.registerDraft,{roomId,titleFr:'PDF fictif',titleEn:'Fixture PDF',category:'legal',operatorId:'author',...file})
 const blocks=JSON.stringify([{id:'document1',type:'document',documentId,caption:''}])
 const args={slug:'documents',category:'documents',order:1,titleFr:'Documents',titleEn:'Documents',bodyFr:'Documents joints',bodyEn:'Attached documents',blocksFr:blocks,blocksEn:blocks,source:'Fixture',operatorId:'author'}
 await expect(t.mutation(internal.stagingCms.draft,{...args,roomId:other})).rejects.toThrow('Invalid document reference')
 await expect(t.mutation(internal.stagingCms.draft,{...args,roomId})).resolves.toBeTruthy()
})
