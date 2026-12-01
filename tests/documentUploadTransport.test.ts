import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {createHash} from 'node:crypto'
import {MAX_MULTIPART_UPLOAD,MAX_REQUEST} from '../src/features/documents/uploadRules'
const {mutate}=vi.hoisted(()=>({mutate:vi.fn()}))
vi.mock('../src/lib/auth-server',()=>({getAuthBridge:()=>({fetchAuthMutation:mutate})}))
import {uploadDocument} from '../src/server/documentUpload'
const origin='https://adc.example.test', target='https://fixture.convex.site/api/storage/upload?token=synthetic'
const key='12345678-1234-4123-8123-123456789abc'
function request(bytes:Uint8Array<ArrayBuffer>,opts:{type?:string;filename?:string;origin?:string;duplicate?:boolean;length?:number}={}){
 const f=new FormData()
 f.append('file',new File([bytes],opts.filename??'fixture.pdf',{type:opts.type??'application/pdf'}))
 if(opts.duplicate)f.append('file',new File([bytes],'duplicate.pdf',{type:'application/pdf'}))
 f.append('titleFr','Rapport fictif');f.append('titleEn','Synthetic report');f.append('category','finance');f.append('uploadKey',key)
 const headers=new Headers({origin:opts.origin??origin})
 if(opts.length!==undefined)headers.set('content-length',String(opts.length))
 return new Request(origin+'/api/documents/upload?roomId=fixture-room',{method:'POST',headers,body:f})
}
function pdf(size:number){const bytes=new Uint8Array(size);bytes.set(new TextEncoder().encode('%PDF-'));return bytes}
beforeEach(()=>{
 vi.resetAllMocks()
 for(const [k,v] of Object.entries({ADC_STAGING_ADMIN_UI:'true',ADC_UPLOAD_ENABLED:'true',ADC_DOCUMENT_UPLOAD_SECRET:'synthetic-secret-not-for-production-123456',ADC_APP_ORIGIN:origin,VITE_CONVEX_URL:'https://fixture.convex.cloud',VITE_CONVEX_SITE_URL:'https://fixture.convex.site'}))vi.stubEnv(k,v)
})
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
describe('private multipart upload transport',()=>{
 it('validates and uploads a 4 MiB synthetic PDF without exposing storage ID or URL',async()=>{
  const bytes=pdf(MAX_MULTIPART_UPLOAD)
  mutate.mockResolvedValueOnce(target).mockResolvedValueOnce(null).mockResolvedValueOnce('draft-document-id')
  const send=vi.fn().mockResolvedValue(Response.json({storageId:'private-storage-id'}));vi.stubGlobal('fetch',send)
  const res=await uploadDocument(request(bytes))
  expect(res.status).toBe(201);expect(res.headers.get('cache-control')).toContain('no-store')
  expect(await res.json()).toEqual({ok:true,documentId:'draft-document-id'})
  expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0][0].href).toBe(target)
  expect(send.mock.calls[0][1].headers['Content-Type']).toBe('application/pdf')
  expect(send.mock.calls[0][1].body).toEqual(bytes)
  const expectedHash=createHash('sha256').update(bytes).digest('hex')
  expect(mutate.mock.calls[1][1]).toMatchObject({sha256:expectedHash,sizeBytes:MAX_MULTIPART_UPLOAD,uploadKey:key})
  expect(mutate.mock.calls[2][1]).toMatchObject({storageId:'private-storage-id',sha256:expectedHash,sizeBytes:MAX_MULTIPART_UPLOAD,uploadKey:key})
 })
 it('returns the existing receipt without sending bytes again',async()=>{
  mutate.mockResolvedValueOnce(target).mockResolvedValueOnce('existing-draft')
  const send=vi.fn();vi.stubGlobal('fetch',send)
  const res=await uploadDocument(request(pdf(3*1024*1024+1)))
  expect(res.status).toBe(201);expect(await res.json()).toEqual({ok:true,documentId:'existing-draft'})
  expect(send).not.toHaveBeenCalled()
 })
 it('rejects over-limit declared or streamed bodies and non-PDF bytes',async()=>{
  const send=vi.fn();vi.stubGlobal('fetch',send)
  expect((await uploadDocument(request(pdf(8),{length:MAX_REQUEST+1}))).status).toBe(413)
  expect(mutate).not.toHaveBeenCalled()
  mutate.mockResolvedValue(target)
  expect((await uploadDocument(request(pdf(MAX_MULTIPART_UPLOAD+1)))).status).toBe(413)
  expect((await uploadDocument(request(pdf(MAX_REQUEST+1)))).status).toBe(413)
  expect((await uploadDocument(request(new TextEncoder().encode('<html>'),{type:'application/pdf'}))).status).toBe(400)
  expect((await uploadDocument(request(pdf(8),{duplicate:true}))).status).toBe(400)
  expect((await uploadDocument(request(pdf(8),{type:'text/html'}))).status).toBe(400)
  expect(send).not.toHaveBeenCalled()
 })
 it('refuses unauthorized and cross-origin requests before transferring',async()=>{
  const send=vi.fn();vi.stubGlobal('fetch',send)
  expect((await uploadDocument(request(pdf(8),{origin:'https://outside.example.test'}))).status).toBe(404)
  expect(mutate).not.toHaveBeenCalled()
  mutate.mockResolvedValueOnce(null)
  expect((await uploadDocument(request(pdf(8)))).status).toBe(404)
  mutate.mockResolvedValueOnce('https://outside.example.test/upload')
  expect((await uploadDocument(request(pdf(8)))).status).toBe(503)
  expect(send).not.toHaveBeenCalled()
 })
})
