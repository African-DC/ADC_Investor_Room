import {it,expect} from 'vitest'
import {isPdf,validUpload,MAX_UPLOAD,MAX_MULTIPART_UPLOAD,MAX_REQUEST,pdfFileType} from '../src/features/documents/uploadRules'
it('validates PDF magic, size, categories and required metadata',()=>{
 expect(isPdf(new TextEncoder().encode('%PDF-1.7'))).toBe(true)
 expect(isPdf(new TextEncoder().encode('<html>'))).toBe(false)
 const m={titleFr:'Fixture',titleEn:'Fixture',category:'finance',sizeBytes:100}
 expect(validUpload(m)).toBe(true);expect(validUpload({...m,sizeBytes:MAX_UPLOAD+1})).toBe(false)
 expect(validUpload({...m,titleFr:' '})).toBe(false);expect(validUpload({...m,category:'unknown'})).toBe(false)
})

it('accepts 4 MiB PDFs with bounded multipart overhead below Vercel default payload',()=>{
 const m={titleFr:'Fixture',titleEn:'Fixture',category:'finance',sizeBytes:MAX_UPLOAD}
 expect(MAX_UPLOAD).toBe(12*1024*1024);expect(MAX_MULTIPART_UPLOAD).toBe(4*1024*1024);expect(MAX_REQUEST).toBeLessThan(4_500_000)
 expect(validUpload(m)).toBe(true);expect(validUpload({...m,sizeBytes:MAX_UPLOAD+1})).toBe(false)
 expect(pdfFileType({name:'report.PDF',type:''})).toBe(true);expect(pdfFileType({name:'report.pdf',type:'application/octet-stream'})).toBe(true);expect(pdfFileType({name:'report.pdf',type:'text/html'})).toBe(false);expect(pdfFileType({name:'report.exe',type:''})).toBe(false)
})
