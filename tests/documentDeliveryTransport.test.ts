import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createHash} from 'node:crypto'
const {mutate}=vi.hoisted(()=>({mutate:vi.fn()}))
vi.mock('../src/lib/auth-server',()=>({getAuthBridge:()=>({fetchAuthMutation:mutate})}))
import {deliverDocument} from '../src/server/documentDelivery'
const bytes=new Uint8Array(6*1024*1024);bytes.set(new TextEncoder().encode('%PDF-1.4\nSynthetic'))
const hash=createHash('sha256').update(bytes).digest('hex')
const secret='synthetic-delivery-secret-long-enough'
const request=(download=false)=>new Request('https://adc.example.test/api/documents/file?roomId=fixture&documentId=fixture'+(download?'&download=1':''))
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('ADC_PORTAL_ENABLED','true');vi.stubEnv('ADC_DOCUMENTS_ENABLED','true');vi.stubEnv('ADC_DOCUMENT_DELIVERY_SECRET',secret);vi.stubEnv('VITE_CONVEX_SITE_URL','https://fixture.convex.site')})
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
it('streams verified six MiB without upstream content-length and preserves private response headers',async()=>{
 mutate.mockResolvedValue({sizeBytes:bytes.length,sha256:hash})
 const fetcher=vi.fn().mockResolvedValue(new Response(new ReadableStream<Uint8Array>({start(c){c.enqueue(bytes.subarray(0,100));c.enqueue(bytes.subarray(100));c.close()}}),{headers:{'Content-Type':'application/pdf'}}));vi.stubGlobal('fetch',fetcher)
 const res=await deliverDocument(request(true));expect(res.status).toBe(200)
 expect(res.headers.get('cache-control')).toContain('no-store');expect(res.headers.get('content-disposition')).toContain('attachment');expect(res.headers.get('content-length')).toBe(String(bytes.length))
 expect(fetcher.mock.calls[0][1].redirect).toBe('error');expect(mutate.mock.calls[0][1].download).toBe(true)
 expect(createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex')).toBe(hash)
})
it('refuses mismatched hash and denied authorization without returning PDF bytes',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response(bytes,{headers:{'Content-Type':'application/pdf'}}));vi.stubGlobal('fetch',fetcher)
 mutate.mockResolvedValueOnce(null);expect((await deliverDocument(request())).status).toBe(404);expect(fetcher).not.toHaveBeenCalled()
 mutate.mockResolvedValueOnce({sizeBytes:bytes.length,sha256:'0'.repeat(64)});const res=await deliverDocument(request());expect(res.status).toBe(404);expect(await res.text()).toBe('Document unavailable')
})
