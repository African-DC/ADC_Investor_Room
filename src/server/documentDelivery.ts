import {createHash,randomBytes} from 'node:crypto'
import {getAuthBridge} from '../lib/auth-server'
import {api} from '../../convex/_generated/api'
import type {Id} from '../../convex/_generated/dataModel'
import {MAX_UPLOAD} from '../features/documents/uploadRules'
import {readPdfBytes} from '../features/documents/readPdfBytes'
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'none'; frame-ancestors 'self'; sandbox"}
const denied=()=>new Response('Document unavailable',{status:404,headers})
export async function deliverDocument(request:Request){
 const bridge=getAuthBridge(),secret=process.env.ADC_DOCUMENT_DELIVERY_SECRET,site=process.env.VITE_CONVEX_SITE_URL
 if(!bridge||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_DOCUMENTS_ENABLED!=='true'||!secret||secret.length<32||!site)return denied()
 const url=new URL(request.url),roomId=url.searchParams.get('roomId'),documentId=url.searchParams.get('documentId'),download=url.searchParams.get('download')==='1',review=url.searchParams.get('review')==='1'
 if(!roomId||!documentId||roomId.length>128||documentId.length>128||review&&(download||process.env.ADC_STAGING_ADMIN_UI!=='true'))return denied()
 try{
  const ticket=randomBytes(32).toString('hex')
  const args={roomId:roomId as Id<'rooms'>,documentId:documentId as Id<'documents'>,deliverySecret:secret,ticket}
  const file=review?await bridge.fetchAuthMutation(api.documents.authorizeReviewDelivery,args):await bridge.fetchAuthMutation(api.documents.authorizeDelivery,{...args,download})
  if(!file||file.sizeBytes<5||file.sizeBytes>MAX_UPLOAD)return denied()
  const target=new URL('/adc/storage/read',site)
  if(target.protocol!=='https:'&&!(target.protocol==='http:'&&['localhost','127.0.0.1'].includes(target.hostname)))return denied()
  const result=await fetch(target,{method:'POST',headers:{Authorization:'Bearer '+secret,'x-adc-ticket':ticket},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  const bytes=await readPdfBytes(result,file.sizeBytes)
  if(createHash('sha256').update(bytes).digest('hex')!==file.sha256)return denied()
  if(review&&!await bridge.fetchAuthMutation(api.documents.completeReviewDelivery,{ticket,deliverySecret:secret,sha256:file.sha256}))return denied()
  // Verify the complete file before releasing any bytes, then stream to bypass Vercel's buffered response ceiling.
  const chunkSize=256*1024;let offset=0
  const body=new ReadableStream<Uint8Array>({pull(controller){if(offset>=bytes.length){controller.close();return}const end=Math.min(offset+chunkSize,bytes.length);controller.enqueue(bytes.subarray(offset,end));offset=end}})
  return new Response(body,{status:200,headers:{...headers,'Content-Type':'application/pdf','Content-Length':String(bytes.length),'Content-Disposition':download?'attachment; filename="adc-document.pdf"':'inline; filename="adc-document.pdf"'}})
 }catch{return denied()}
}
