import { httpRouter } from 'convex/server'
import { authComponent,createAuth } from './auth'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import {isPdf,MAX_UPLOAD,UPLOAD_PART_BYTES} from '../src/features/documents/uploadRules'
const http=httpRouter()
authComponent.registerRoutes(http,createAuth)
http.route({path:'/adc/storage/read',method:'POST',handler:httpAction(async(ctx,request)=>{
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
 const denied=()=>new Response(null,{status:404,headers})
 const secret=process.env.ADC_DOCUMENT_DELIVERY_SECRET,ticket=request.headers.get('x-adc-ticket')
 if(!secret||secret.length<32||request.headers.get('authorization')!=='Bearer '+secret||!ticket||!/^[a-f0-9]{64}$/.test(ticket))return denied()
 try{
  const result=await ctx.runMutation(internal.documents.consumeDelivery,{ticket})
  if(!result)return denied()
  const blob=await ctx.storage.get(result.storageId)
  if(!blob||blob.size!==result.sizeBytes)return denied()
  return new Response(blob,{headers:{...headers,'Content-Type':'application/pdf','Content-Length':String(blob.size)}})
 }catch{return denied()}
})})
// Raw PDF bytes bypass Vercel's multipart body ceiling. No cookies or reusable storage URL.
const uploadHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, x-adc-upload-ticket, x-adc-upload-offset'}
http.route({path:'/adc/storage/upload',method:'OPTIONS',handler:httpAction(async()=>new Response(null,{status:204,headers:uploadHeaders}))})
async function readExact(request:Request,size:number){
 const declared=request.headers.get('content-length')
 if(declared!==null&&Number(declared)!==size)return null
 const reader=request.body?.getReader();if(!reader)return size===0?new Uint8Array(0):null
 const bytes=new Uint8Array(size);let offset=0
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size){await reader.cancel();return null}bytes.set(value,offset);offset+=value.length}}finally{reader.releaseLock()}
 return offset===size?bytes:null
}
http.route({path:'/adc/storage/upload',method:'POST',handler:httpAction(async(ctx,request)=>{
 const reply=(status:number)=>new Response(null,{status,headers:uploadHeaders})
 const ticket=request.headers.get('x-adc-upload-ticket'),origin=request.headers.get('origin')
 if(!ticket||!/^[a-f0-9]{64}$/.test(ticket)||!origin)return reply(404)
 const partHeader=request.headers.get('x-adc-upload-offset')
 if(partHeader!==null){
  if(request.headers.get('content-type')!=='application/octet-stream'||!/^(0|[1-9][0-9]{0,7})$/.test(partHeader))return reply(404)
  const offset=Number(partHeader),claim=await ctx.runMutation(internal.documents.claimUploadPart,{ticket,origin,offset})
  if(!claim)return reply(404)
  let stored=false
  try{
   const bytes=await readExact(request,claim.sizeBytes);if(!bytes)return reply(400)
   if(claim.sizeBytes>0){
    if(offset===0&&!isPdf(bytes))return reply(400)
    const storageId=await ctx.storage.store(new Blob([bytes],{type:'application/octet-stream'}))
    stored=await ctx.runMutation(internal.documents.recordUploadPart,{ticket,offset,storageId})
   }else{
    // Rebuild the final PDF from bounded parts. Native metadata verifies the original full SHA-256 before registration.
    const restart=async()=>{
     stored=await ctx.runMutation(internal.documents.resetCorruptUploadParts,{ticket})
     return reply(stored?422:409)
    }
    if(claim.totalBytes>MAX_UPLOAD)return reply(400)
    if(claim.parts.length!==Math.ceil(claim.totalBytes/UPLOAD_PART_BYTES))return await restart()
    const combined=new Uint8Array(claim.totalBytes);let written=0
    for(const id of claim.parts){
     const blob=await ctx.storage.get(id),length=Math.min(UPLOAD_PART_BYTES,combined.length-written)
     if(!blob||blob.size!==length||length<=0)return await restart()
     combined.set(new Uint8Array(await blob.arrayBuffer()),written);written+=length
    }
    if(written!==combined.length||!isPdf(combined))return await restart()
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',combined)),b=>b.toString(16).padStart(2,'0')).join('')
    if(actual!==claim.sha256)return await restart()
    const storageId=await ctx.storage.store(new Blob([combined],{type:'application/pdf'}))
    stored=await ctx.runMutation(internal.documents.recordLargeUpload,{ticket,storageId})
   }
   return reply(stored?201:400)
  }catch{return reply(400)}
  finally{if(!stored)await ctx.runMutation(internal.documents.abandonLargeUpload,{ticket})}
 }
 if(request.headers.get('content-type')!=='application/pdf')return reply(404)
 const claim=await ctx.runMutation(internal.documents.claimLargeUpload,{ticket,origin})
 if(!claim)return reply(404)
 let stored=false
 try{
  const declared=request.headers.get('content-length')
  if(declared!==null&&Number(declared)!==claim.sizeBytes)return reply(413)
  const reader=request.body?.getReader();if(!reader)return reply(400)
  const chunks:BlobPart[]=[];let size=0
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>claim.sizeBytes||size>MAX_UPLOAD){await reader.cancel();return reply(413)}chunks.push(new Uint8Array(value))}}finally{reader.releaseLock()}
  if(size!==claim.sizeBytes)return reply(400)
  const blob=new Blob(chunks,{type:'application/pdf'})
  if(!isPdf(new Uint8Array(await blob.slice(0,5).arrayBuffer())))return reply(400)
  const storageId=await ctx.storage.store(blob)
  stored=await ctx.runMutation(internal.documents.recordLargeUpload,{ticket,storageId})
  return reply(stored?201:400)
 }catch{return reply(400)}
 finally{if(!stored)await ctx.runMutation(internal.documents.abandonLargeUpload,{ticket})}
})})
export default http
