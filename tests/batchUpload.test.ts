import {expect,it} from 'vitest'
import {fileError,fileTitle,BATCH_LIMIT,totalReady,type UploadItem} from '../src/features/documents/batchUpload'
it('enforces per-document PDF constraints in batch upload',()=>{
 expect(BATCH_LIMIT).toBe(12)
 expect(fileError({name:'report.pdf',type:'application/pdf',size:1600})).toBeNull()
 expect(fileError({name:'notes.docx',type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',size:1600})).toMatch(/PDF/)
 expect(fileError({name:'report.pdf',type:'application/pdf',size:3*1024*1024+1})).toMatch(/volumineux/)
 expect(fileTitle('financial_report-2026.pdf')).toBe('financial report 2026')
})
it('retry selects only unconfirmed documents',()=>{
 const entries=[{state:'uploaded'},{state:'failed'},{state:'queued'}] as UploadItem[]
 expect(totalReady(entries)).toBe(2)
})
