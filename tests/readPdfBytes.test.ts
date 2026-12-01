import {expect,it,vi} from 'vitest'
import {readPdfBytes} from '../src/features/documents/readPdfBytes'
import {MAX_UPLOAD} from '../src/features/documents/uploadRules'
function pdf(size:number){const bytes=new Uint8Array(size);bytes.set(new TextEncoder().encode('%PDF-'));return bytes}
function response(parts:Uint8Array[],length?:string,type='application/pdf'){
 let i=0
 return new Response(new ReadableStream<Uint8Array>({pull(c){if(i===parts.length)c.close();else c.enqueue(parts[i++])}}),{headers:{'Content-Type':type,...(length===undefined?{}:{'Content-Length':length})}})
}
it('receives six MiB without a content-length header, reporting actual bytes',async()=>{
 const bytes=pdf(6*1024*1024),progress=vi.fn()
 const result=await readPdfBytes(response([bytes.subarray(0,1024),bytes.subarray(1024)]),bytes.length,progress)
 expect(result).toEqual(bytes);expect(progress.mock.calls).toEqual([[1024,bytes.length],[bytes.length,bytes.length]])
})
it('rejects truncated, oversized, invalid magic or contradictory declared size',async()=>{
 const b=pdf(100)
 await expect(readPdfBytes(response([b.subarray(0,99)]),100)).rejects.toThrow()
 await expect(readPdfBytes(response([b,new Uint8Array(1)]),100)).rejects.toThrow()
 await expect(readPdfBytes(response([b],'99'),100)).rejects.toThrow()
 await expect(readPdfBytes(response([new Uint8Array(100)]),100)).rejects.toThrow()
 await expect(readPdfBytes(response([b],undefined,'text/html'),100)).rejects.toThrow()
 await expect(readPdfBytes(response([b]),MAX_UPLOAD+1)).rejects.toThrow()
})
it('cancels a stream that exceeds authorized size',async()=>{
 const cancel=vi.fn();const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(pdf(101))},cancel})
 await expect(readPdfBytes(new Response(stream,{headers:{'Content-Type':'application/pdf'}}),100)).rejects.toThrow()
 expect(cancel).toHaveBeenCalledOnce()
})
