// @vitest-environment edge-runtime
import {expect,it} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
import {MAX_UPLOAD,UPLOAD_PART_BYTES} from '../src/features/documents/uploadRules'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
it('assembles the current maximum PDF with an exact digest and rejects invalid metadata',async()=>{
 const t=convexTest(schema,modules)
 const bytes=new Uint8Array(MAX_UPLOAD)
 bytes.set(new TextEncoder().encode('%PDF-1.7\n'))
 bytes[MAX_UPLOAD-1]=42
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 const parts=[]
 for(let offset=0;offset<bytes.length;offset+=UPLOAD_PART_BYTES){
  const piece=bytes.slice(offset,offset+UPLOAD_PART_BYTES)
  parts.push(await t.run(ctx=>ctx.storage.store(new Blob([piece],{type:'application/octet-stream'}))))
 }
 const args={parts,totalBytes:bytes.length,sha256}
 expect(await t.action(internal.pdfAssembly.assemble,{...args,totalBytes:MAX_UPLOAD+1})).toEqual({status:'corrupt'})
 expect(await t.action(internal.pdfAssembly.assemble,{...args,parts:parts.slice(1)})).toEqual({status:'corrupt'})
 expect(await t.action(internal.pdfAssembly.assemble,{...args,sha256:'0'.repeat(64)})).toEqual({status:'corrupt'})
 const assembled=await t.action(internal.pdfAssembly.assemble,args)
 expect(assembled.status).toBe('stored')
 if(assembled.status==='stored'){
  const final=await t.run(async ctx=>{
   const blob=await ctx.storage.get(assembled.storageId)
   if(!blob)return null
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
   return {type:blob.type,size:blob.size,digest}
  })
  expect(final).toEqual({type:'application/pdf',size:MAX_UPLOAD,digest:sha256})
 }
 // Assembly itself is non-destructive: only the authorized registration mutation cleans fragments.
 for(const id of parts)expect(await t.run(ctx=>ctx.db.system.get(id))).not.toBeNull()
},30000)
