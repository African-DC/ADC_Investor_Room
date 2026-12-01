import { httpRouter } from 'convex/server'
import { authComponent,createAuth } from './auth'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import {isPdf,MAX_UPLOAD} from '../src/features/documents/uploadRules'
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
    const assembled=await ctx.runAction(internal.pdfAssembly.assemble,{parts:claim.parts,totalBytes:claim.totalBytes,sha256:claim.sha256})
    if(assembled.status==='corrupt')return await restart()
    stored=await ctx.runMutation(internal.documents.recordLargeUpload,{ticket,storageId:assembled.storageId})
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
// Optional isolated-staging scanner callback; no browser access or reusable storage URLs.
// HMAC authenticates the exact request bytes and a short-lived timestamp.
http.route({path:'/adc/storage/scan-result',method:'POST',handler:httpAction(async(ctx,request)=>{
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
 const reply=(status:number)=>new Response(null,{status,headers})
 const secret=process.env.ADC_SCAN_CALLBACK_SECRET
 if(process.env.ADC_STAGING_CMS!=='true'||process.env.ADC_SCAN_CALLBACK_ENABLED!=='true'||!secret||secret.length<32)return reply(404)
 const timestamp=request.headers.get('x-adc-scan-timestamp'),signature=request.headers.get('x-adc-scan-signature'),length=request.headers.get('content-length')
 if(!timestamp||!/^[0-9]{10}$/.test(timestamp)||Math.abs(Date.now()-Number(timestamp)*1000)>300000||!signature||!/^[a-f0-9]{64}$/.test(signature)||!length||!/^[1-9][0-9]{0,3}$/.test(length)||Number(length)>4096||request.headers.get('content-type')!=='application/json')return reply(404)
 try{
  const body=await readExact(request,Number(length));if(!body)return reply(404)
  const prefix=new TextEncoder().encode('adc-scan-result-v1:'+timestamp+':')
  const signed=new Uint8Array(prefix.length+body.length);signed.set(prefix);signed.set(body,prefix.length)
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const sig=new Uint8Array(32);for(let i=0;i<32;i++)sig[i]=Number.parseInt(signature.slice(i*2,i*2+2),16)
  if(!await crypto.subtle.verify('HMAC',key,sig,signed))return reply(404)
  const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body))
  if(!value||typeof value!=='object'||Array.isArray(value))return reply(404)
  const a=value as Record<string,unknown>
  if(Object.keys(a).sort().join(',')!=='sha256,status,storageId,versionId'||typeof a.versionId!=='string'||!a.versionId||a.versionId.length>128||typeof a.storageId!=='string'||!a.storageId||a.storageId.length>128||typeof a.sha256!=='string'||!/^[a-f0-9]{64}$/.test(a.sha256)||(a.status!=='clean'&&a.status!=='rejected'))return reply(404)
  await ctx.runMutation(internal.documents.recordScan,{versionId:a.versionId as Id<'documentVersions'>,storageId:a.storageId as Id<'_storage'>,sha256:a.sha256,status:a.status,operatorId:'authenticated-scanner'})
  return reply(204)
 }catch{return reply(404)}
})})
export default http
