// @vitest-environment edge-runtime
import {afterEach,expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import {register} from '@convex-dev/better-auth/test'
import schema from '../convex/schema'
import {internal,components} from '../convex/_generated/api'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
afterEach(()=>vi.unstubAllEnvs())
async function fixture(mismatch=false){
 vi.stubEnv('ADC_CONVEX_PORTAL_ENABLED','true')
 vi.stubEnv('ADC_CONVEX_DOCUMENTS_ENABLED','true')
 const t=convexTest(schema,modules);register(t)
 const now=Date.now()
 const user=await t.mutation(components.betterAuth.adapter.create,{input:{model:'user',data:{name:'Fixture investor',email:'integrity-fixture@example.test',emailVerified:true,createdAt:now,updatedAt:now}}})
 const session=await t.mutation(components.betterAuth.adapter.create,{input:{model:'session',data:{userId:user._id,token:'fixture-session-token',expiresAt:now+3600000,createdAt:now,updatedAt:now}}})
 const bytes=new TextEncoder().encode('%PDF-1.4\nSynthetic fixture\n%%EOF')
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 const sha256=Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')
 const data=await t.run(async ctx=>{
  const roomId=await ctx.db.insert('rooms',{name:'Synthetic room',organizationId:'fixture',status:'published',ndaVersion:'1'})
  const storageId=await ctx.storage.store(new Blob([bytes],{type:'application/pdf'}))
  const documentId=await ctx.db.insert('documents',{roomId,titleFr:'Test',titleEn:'Test',category:'finance',status:'published'})
  const versionId=await ctx.db.insert('documentVersions',{roomId,documentId,storageId,version:1,sha256:mismatch?'0'.repeat(64):sha256,sizeBytes:bytes.length,mime:'application/pdf',scanStatus:'clean',state:'published',createdAt:Date.now(),authorId:'author',reviewerId:'reviewer'})
  await ctx.db.patch(documentId,{currentVersionId:versionId})
  const authUserId=user._id
  await ctx.db.insert('accessGrants',{roomId,authUserId,capability:'room:read',effect:'allow'})
  const grantId=await ctx.db.insert('accessGrants',{roomId,authUserId,capability:'document:read',resourceId:documentId,effect:'allow'})
  await ctx.db.insert('ndaAcceptances',{roomId,authUserId,version:'1',acceptedAt:Date.now()})
  const ticket='ab'.repeat(32)
  await ctx.db.insert('documentDeliveryTickets',{ticket,roomId,documentId,versionId,authUserId,investorSessionId:session._id,download:false,expiresAt:Date.now()+60000})
  return {ticket,storageId,grantId}
 })
 return {t,...data,sha256,sizeBytes:bytes.length}
}
it('consumes a valid one-use PDF ticket with the native storage checksum',async()=>{
 const {t,ticket,storageId,sha256,sizeBytes}=await fixture()
 expect(await t.mutation(internal.documents.consumeDelivery,{ticket})).toEqual({storageId,sha256,sizeBytes})
 expect(await t.mutation(internal.documents.consumeDelivery,{ticket})).toBeNull()
})
it('rejects a different fingerprint and consumes the denied ticket',async()=>{
 const {t,ticket}=await fixture(true)
 expect(await t.mutation(internal.documents.consumeDelivery,{ticket})).toBeNull()
 expect(await t.mutation(internal.documents.consumeDelivery,{ticket})).toBeNull()
})
it('rechecks the current grant even for an already issued ticket',async()=>{
 const {t,ticket,grantId}=await fixture()
 await t.run(ctx=>ctx.db.patch(grantId,{revokedAt:Date.now()}))
 expect(await t.mutation(internal.documents.consumeDelivery,{ticket})).toBeNull()
})
