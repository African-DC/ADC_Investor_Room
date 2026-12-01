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

it('reverse integrity audit detects missing storage, wrong digest/size/type and cross-room pointers without changing records',async()=>{
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'integrity',operatorId:'ops'})
 const other=await t.mutation(internal.stagingCms.createRoom,{name:'Other',organizationId:'integrity-other',operatorId:'ops'})
 const make=async(label:string)=>{
  const file=await storePdf(t,label)
  const id=await t.mutation(internal.documents.registerDraft,{roomId,titleFr:label,titleEn:label,category:'legal',operatorId:'author',...file})
  const versionId=await t.run(async ctx=>(await ctx.db.get(id))!.currentVersionId!)
  return {id,versionId,...file}
 }
 const good=await make('healthy'),lost=await make('missing'),bad=await make('wrong metadata'),foreign=await make('wrong room')
 const wrongType=await t.run(ctx=>ctx.storage.store(new Blob(['fixture'],{type:'text/plain'})))
 await t.run(async ctx=>{
  await ctx.storage.delete(lost.storageId)
  await ctx.db.patch(bad.versionId,{storageId:wrongType,sha256:'0'.repeat(64),sizeBytes:bad.sizeBytes+10})
  await ctx.db.patch(foreign.versionId,{roomId:other,state:'archived'})
  await ctx.db.patch(foreign.id,{currentVersionId:good.versionId})
  await ctx.db.patch(lost.id,{currentVersionId:undefined})
 })
 const versions=await t.query(internal.documents.auditIntegrity,{scope:'versions',cursor:null})
 expect(versions.scanned).toBe(4);expect(versions.healthy).toBe(1);expect(versions.done).toBe(true)
 expect(versions.issues).toEqual(expect.arrayContaining([
  {id:lost.versionId,codes:['missing_storage']},
  {id:bad.versionId,codes:['size_mismatch','mime_mismatch','digest_mismatch']},
  {id:foreign.versionId,codes:['wrong_room']}
 ]))
 const docs=await t.query(internal.documents.auditIntegrity,{scope:'documents',cursor:null})
 expect(docs.issues).toEqual(expect.arrayContaining([{id:lost.id,codes:['missing_current_version']},{id:foreign.id,codes:['wrong_document']}]))
 expect(docs.healthy).toBe(2)
 expect(JSON.stringify(versions)).not.toContain(good.sha256)
 expect(await t.run(ctx=>ctx.db.system.get(good.storageId))).not.toBeNull()
 expect((await t.run(ctx=>ctx.db.get(foreign.id)))?.currentVersionId).toBe(good.versionId)
})

it('reverse integrity inventory is bounded and continues across all pages',async()=>{
 const t=convexTest(schema,modules)
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'integrity-page',operatorId:'ops'})
 await t.run(async ctx=>{
  for(let i=0;i<51;i++)await ctx.db.insert('documents',{roomId,titleFr:'Fixture',titleEn:'Fixture',category:'legal',status:'draft'})
 })
 const first=await t.query(internal.documents.auditIntegrity,{scope:'documents',cursor:null})
 expect(first.scanned).toBe(50);expect(first.done).toBe(false)
 const second=await t.query(internal.documents.auditIntegrity,{scope:'documents',cursor:first.cursor})
 expect(second.scanned).toBe(1);expect(second.done).toBe(true)
 expect(new Set([...first.issues,...second.issues].map(x=>x.id)).size).toBe(51)
})
