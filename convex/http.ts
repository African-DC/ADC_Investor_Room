import { httpRouter } from 'convex/server'
import { authComponent,createAuth } from './auth'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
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
const uploadHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, x-adc-upload-ticket'}
http.route({path:'/adc/storage/upload',method:'OPTIONS',handler:httpAction(async()=>new Response(null,{status:204,headers:uploadHeaders}))})
http.route({path:'/adc/storage/upload',method:'POST',handler:httpAction(async(ctx,request)=>{
 const reply=(status:number)=>new Response(null,{status,headers:uploadHeaders})
 const ticket=request.headers.get('x-adc-upload-ticket'),origin=request.headers.get('origin')
 if(!ticket||!/^[a-f0-9]{64}$/.test(ticket)||!origin||request.headers.get('content-type')!=='application/pdf')return reply(404)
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
