import {MAX_UPLOAD,isPdf} from './uploadRules'
// Expected length comes from independently authorized metadata, including when a streaming proxy omits Content-Length.
export async function readPdfBytes(response:Response,expectedSize:number,onProgress?:(received:number,total:number)=>void){
 const validSize=Number.isSafeInteger(expectedSize)&&expectedSize>=5&&expectedSize<=MAX_UPLOAD
 const declared=response.headers.get('content-length')
 if(!response.ok||response.headers.get('content-type')!=='application/pdf'||!validSize||(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)!==expectedSize))||!response.body){
  await response.body?.cancel().catch(()=>{})
  throw Error('Invalid PDF response')
 }
 const reader=response.body.getReader(),bytes=new Uint8Array(expectedSize)
 let offset=0,complete=false
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if(offset+value.length>expectedSize)throw Error('PDF exceeds expected length')
   bytes.set(value,offset);offset+=value.length;onProgress?.(offset,expectedSize)
  }
  if(offset!==expectedSize||!isPdf(bytes))throw Error('Incomplete or invalid PDF')
  complete=true;return bytes
 }finally{
  if(!complete)await reader.cancel().catch(()=>{})
  reader.releaseLock()
 }
}
