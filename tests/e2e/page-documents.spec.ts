import {test,expect} from '@playwright/test'
const pdf=(name:string)=>({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nfixture')})
for(const width of [320,1440])test('page inline document upload and bilingual title at '+width+'px',async({page})=>{
 test.setTimeout(90000)
 await page.setViewportSize({width,height:844})
 await page.route('**/api/documents/upload?roomId=*',async route=>{
  const data=route.request().postData()??''
  expect(data).toContain('États financiers 2026');expect(data).toContain('Financial statements 2026')
  await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'fixture-uploaded-pdf'})})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await expect(page.getByRole('heading',{name:'Espace éditorial'})).toBeVisible({timeout:30000})
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 await page.getByLabel('Choisir des fichiers PDF').setInputFiles(pdf('États_financiers_2026.pdf'))
 await expect(page.getByRole('textbox',{name:'Titre français'}).last()).toHaveValue('États financiers 2026')
 await expect(page.getByRole('textbox',{name:'Titre anglais'}).last()).toHaveValue('Financial statements 2026')
 await expect.poll(()=>page.locator('.du').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.locator('[data-document-id="fixture-uploaded-pdf"] .bk-doc')).toContainText('États financiers 2026')
 await page.getByRole('button',{name:'Modifier le bloc Document'}).click()
 await expect(page.getByRole('combobox',{name:'Document de la bibliothèque'})).toHaveValue('fixture-uploaded-pdf')
 await expect(page.getByRole('button',{name:'Enregistrer le brouillon'})).toBeEnabled()
 await page.getByRole('button',{name:'EN',exact:true}).click()
 await expect(page.locator('[data-document-id="fixture-uploaded-pdf"] .bk-doc')).toContainText('Financial statements 2026')
})
test('English title translates into French, manual correction retained and error retryable',async({page})=>{
 test.setTimeout(90000)
 await page.route('**/api/documents/upload?roomId=*',route=>route.fulfill({status:400,contentType:'application/json',body:'{"ok":false}'}))
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 await page.getByLabel('Langue du titre source').selectOption('en')
 await page.getByLabel('Choisir des fichiers PDF').setInputFiles(pdf('License agreement.pdf'))
 await expect(page.getByRole('textbox',{name:'Titre français'}).last()).toHaveValue('Contrat de licence')
 await page.getByRole('textbox',{name:'Titre français'}).last().fill('Contrat de licence corrigé')
 await page.getByRole('textbox',{name:'Titre anglais'}).last().fill('License agreement ADC')
 await expect(page.getByRole('textbox',{name:'Titre français'}).last()).toHaveValue('Contrat de licence corrigé')
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.getByText('Aucun import confirmé.',{exact:false})).toBeVisible()
 await expect(page.getByRole('button',{name:'Importer et joindre',exact:true})).toBeEnabled()
 await expect(page.getByRole('combobox',{name:'Document de la bibliothèque'})).toHaveValue('')
})

test('document importer stays inside the selected block and never jumps to top',async({page})=>{
 test.setTimeout(90000)
 await page.goto('/dev-preview?state=admin#pages')
 await expect(page.getByRole('heading',{name:'Espace éditorial'})).toBeVisible({timeout:30000})
 await page.getByRole('button',{name:'Ajouter un bloc',exact:true}).last().click()
 await page.getByRole('textbox',{name:'Rechercher un type de bloc'}).fill('Document')
 await page.getByRole('menuitem',{name:/Document/}).click()
 const block=page.locator('.pw-block-unit').last()
 await block.getByRole('button',{name:'Importer un PDF',exact:true}).click()
 await expect(block.getByRole('region',{name:'Importation PDF'})).toBeVisible()
 await expect(page.locator('.pw-paper > .du')).toHaveCount(0)
 await block.getByLabel('Choisir des fichiers PDF').setInputFiles(pdf('Rapport technique.pdf'))
 await expect(block.getByRole('textbox',{name:'Titre anglais'})).toHaveValue('Technical report')
 await block.getByRole('button',{name:'Fermer',exact:true}).click()
 await expect(block.getByRole('region',{name:'Importation PDF'})).toHaveCount(0)
})

for(const width of [320,1440])test('inline batch retains confirmed PDFs and retries only failed ones at '+width,async({page})=>{
 test.setTimeout(90000)
 await page.setViewportSize({width,height:844})
 let first=0,second=0
 await page.route('**/api/documents/upload?roomId=*',async route=>{
  const body=route.request().postData()??'',one=body.includes('États_financiers_2026.pdf')||body.includes('Financial statements 2026')
  if(one)first++;else second++
  const fail=!one&&second===1
  await route.fulfill({status:fail?400:201,contentType:'application/json',body:JSON.stringify(fail?{ok:false}:{ok:true,documentId:one?'batch-first':'batch-second'})})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 await page.getByLabel('Choisir des fichiers PDF').setInputFiles([pdf('États_financiers_2026.pdf'),pdf('Rapport technique.pdf')])
 await page.getByRole('button',{name:'Importer et joindre le lot (2)',exact:true}).click()
 await expect(page.locator('[data-document-id="batch-first"] .bk-doc')).toBeVisible()
 await expect(page.getByText('Certains fichiers ont échoué.',{exact:false})).toBeVisible()
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.locator('[data-document-id="batch-second"] .bk-doc')).toBeVisible()
 await expect(page.locator('[data-document-id="batch-first"] .bk-doc')).toBeVisible()
 expect(first).toBe(1);expect(second).toBe(2)
 await page.getByRole('button',{name:'EN',exact:true}).click()
 await expect(page.locator('[data-document-id="batch-first"] .bk-doc')).toContainText('Financial statements 2026')
 await expect(page.locator('[data-document-id="batch-second"] .bk-doc')).toContainText('Technical report')
})

test('inline batch can stop after the current file and resume without duplicate upload',async({page})=>{
 test.setTimeout(90000)
 let count=0,release!:()=>void
 const gate=new Promise<void>(resolve=>{release=resolve})
 await page.route('**/api/documents/upload?roomId=*',async route=>{
  const id=++count
  if(id===1)await gate
  await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'stop-batch-'+id})})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 await page.getByLabel('Choisir des fichiers PDF').setInputFiles([pdf('États_financiers_2026.pdf'),pdf('Rapport technique.pdf')])
 try{
  await page.getByRole('button',{name:'Importer et joindre le lot (2)',exact:true}).click()
  await expect.poll(()=>count).toBe(1)
  await page.getByRole('button',{name:'Arrêter après le fichier',exact:true}).click()
 }finally{release()}
 await expect(page.getByText('Import interrompu après le fichier en cours.',{exact:false})).toBeVisible()
 expect(count).toBe(1)
 await expect(page.locator('[data-document-id="stop-batch-1"] .bk-doc')).toBeVisible()
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.locator('[data-document-id="stop-batch-2"] .bk-doc')).toBeVisible()
 expect(count).toBe(2)
})

test('confirmed upload retries attachment without sending the PDF again',async({page})=>{
 test.setTimeout(90000)
 let count=0
 await page.route('**/api/documents/upload?roomId=*',async route=>{count++;await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'attachment-retry-fixture'})})})
 await page.goto('/dev-preview?state=editor-attachment-retry')
 const picker=page.getByLabel('Choisir des fichiers PDF')
 await expect(picker).toBeEnabled()
 await picker.setInputFiles(pdf('Rapport technique.pdf'))
 await expect(page.getByRole('textbox',{name:'Titre français'})).toHaveValue('Rapport technique')
 await expect(page.getByRole('textbox',{name:'Titre anglais'})).toHaveValue('Technical report')
 await expect(page.getByRole('button',{name:'Importer et joindre',exact:true})).toBeEnabled()
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.getByText('Enregistré, non joint',{exact:false})).toBeVisible()
 await expect(page.getByText('Rattachements : 1 · Lot non terminé')).toBeVisible()
 await page.getByRole('button',{name:'Réessayer le rattachement'}).click()
 await expect(page.getByText('Rattachements : 2 · Lot terminé')).toBeVisible()
 expect(count).toBe(1)
})

test('inline import preserves selected order on first upload failure at 320px',async({page})=>{
 test.setTimeout(90000)
 await page.setViewportSize({width:320,height:844})
 const requests:string[]=[],keys:string[]=[]
 await page.route('**/api/documents/upload?roomId=*',async route=>{
  const first=(route.request().postData()??'').includes('Financial statements 2026')
  requests.push(first?'first':'second')
  const key=(route.request().postData()??'').match(/name="uploadKey"\r?\n\r?\n([a-f0-9-]{36})/)?.[1]
  expect(key).toBeTruthy();keys.push(key!)
  const fail=requests.length===1
  await route.fulfill({status:fail?400:201,contentType:'application/json',body:JSON.stringify(fail?{ok:false}:{ok:true,documentId:first?'ordered-first':'ordered-second'})})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 const picker=page.getByLabel('Choisir des fichiers PDF')
 await expect(picker).toBeEnabled()
 await picker.setInputFiles([pdf('États_financiers_2026.pdf'),pdf('Rapport technique.pdf')])
 const action=page.getByRole('button',{name:'Importer et joindre le lot (2)',exact:true})
 await action.click()
 await expect(page.getByText('Import interrompu sur un PDF en échec.',{exact:false})).toBeVisible()
 expect(requests).toEqual(['first'])
 await expect(page.locator('[data-document-id="ordered-second"]')).toHaveCount(0)
 await action.click()
 await expect(page.locator('[data-document-id="ordered-second"] .bk-doc')).toBeVisible()
 await expect(page.locator('[data-document-id="ordered-first"] .bk-doc')).toBeVisible()
 expect(requests).toEqual(['first','first','second'])
 expect(keys[0]).toBe(keys[1]);expect(keys[2]).not.toBe(keys[0])
 const ids=await page.locator('[data-document-id="ordered-first"],[data-document-id="ordered-second"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-document-id')))
 expect(ids).toEqual(['ordered-first','ordered-second'])
})

test('inline batch accepts a PDF above 3 MiB and explicitly copies missing titles',async({page})=>{
 test.setTimeout(90000)
 await page.setViewportSize({width:390,height:844})
 let count=0
 await page.route('**/api/documents/upload?roomId=*',async route=>{count++;const body=route.request().postDataBuffer()!;if(count===1)expect(body.length).toBeGreaterThan(3*1024*1024);await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'larger-batch-'+count})})})
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 const picker=page.getByLabel('Choisir des fichiers PDF');await expect(picker).toBeEnabled()
 const large=Buffer.alloc(3*1024*1024+128*1024,32);large.write('%PDF-1.4\nfixture')
 await picker.setInputFiles([{name:'Rapport technique.pdf',mimeType:'application/pdf',buffer:large},pdf('ADC-Annexe-xyz.pdf')])
 const action=page.getByRole('button',{name:'Importer et joindre le lot (2)',exact:true});await expect(action).toBeDisabled()
 await page.getByRole('button',{name:/Conserver le titre original/}).click();await expect(action).toBeEnabled();await action.click()
 await expect(page.locator('[data-document-id="larger-batch-2"] .bk-doc')).toBeVisible();expect(count).toBe(2)
 await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('[data-document-id="larger-batch-2"] .bk-doc')).toContainText('ADC-Annexe-xyz')
})

test('library imports eleven valid PDFs despite one oversized file, retaining the invalid row',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:390,height:844})
 let count=0;await page.route('**/api/documents/upload?roomId=*',async route=>{count++;await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'library-batch-'+count})})})
 await page.goto('/dev-preview?state=admin#documents')
 const picker=page.getByLabel('Choisir des fichiers PDF');await expect(picker).toBeEnabled()
 const over=Buffer.alloc(12*1024*1024+1,32);over.write('%PDF-1.4\nfixture')
 await picker.setInputFiles([...Array.from({length:11},(_,i)=>pdf('Rapport technique '+(2020+i)+'.pdf')),{name:'Bilan comptable.pdf',mimeType:'application/pdf',buffer:over}])
 await expect(page.getByRole('button',{name:'Importer le lot (11)',exact:true})).toBeEnabled()
 await page.getByRole('button',{name:'Importer le lot (11)',exact:true}).click()
 await expect(page.getByText('11 / 12 PDF importé(s) · 0 prêt(s) · 1 à corriger',{exact:true})).toBeVisible()
 expect(count).toBe(11)
 await page.getByRole('button',{name:/Bilan comptable.pdf/}).filter({hasText:'À corriger'}).click()
 await expect(page.getByText('PDF invalide ou supérieur à 12 Mio.',{exact:false})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
})

test('6 MiB PDF uses ticket control and raw private transfer, then attaches the confirmed draft',async({page})=>{
 test.setTimeout(90000)
 const ticket='ab'.repeat(32),target='https://fixture.convex.site/adc/storage/upload',seen:string[]=[]
 let digest=''
 await page.route('**/api/documents/upload?roomId=*&stage=*',async route=>{
  const stage=new URL(route.request().url()).searchParams.get('stage'),meta=route.request().postDataJSON()
  expect(meta.sizeBytes).toBe(6*1024*1024);expect(meta.sha256).toMatch(/^[a-f0-9]{64}$/)
  seen.push(stage!)
  if(stage==='begin'){digest=meta.sha256;await route.fulfill({status:200,json:{ok:true,ticket,target}})}
  else{expect(meta.ticket).toBe(ticket);expect(meta.sha256).toBe(digest);await route.fulfill({status:201,json:{ok:true,documentId:'large-private-fixture'}})}
 })
 await page.route(target,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'content-type,x-adc-upload-ticket'}});return}
  seen.push('transfer');expect(route.request().headers()['x-adc-upload-ticket']).toBe(ticket)
  expect(route.request().postDataBuffer()?.length).toBe(6*1024*1024)
  await route.fulfill({status:201,headers:{'Access-Control-Allow-Origin':'*'}})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 const picker=page.getByLabel('Choisir des fichiers PDF');await expect(picker).toBeEnabled()
 const bytes=Buffer.alloc(6*1024*1024,32);bytes.write('%PDF-1.4\nfixture')
 await picker.setInputFiles({name:'Rapport technique.pdf',mimeType:'application/pdf',buffer:bytes})
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.locator('[data-document-id="large-private-fixture"] .bk-doc')).toBeVisible()
 expect(seen).toEqual(['begin','transfer','finish'])
})

test('large upload retries uncertain final registration without resending PDF bytes',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:390,height:844})
 const ticket='cd'.repeat(32),target='https://fixture.convex.site/adc/storage/upload'
 let begins=0,transfers=0,finishes=0,key=''
 await page.route('**/api/documents/upload?roomId=*&stage=*',async route=>{
  const stage=new URL(route.request().url()).searchParams.get('stage'),meta=route.request().postDataJSON()
  if(stage==='begin'){begins++;key=meta.uploadKey;await route.fulfill({status:200,json:{ok:true,ticket,target}})}
  else{finishes++;expect(meta.ticket).toBe(ticket);expect(meta.uploadKey).toBe(key)
   if(finishes===1)await route.fulfill({status:503,json:{ok:false}})
   else await route.fulfill({status:201,json:{ok:true,documentId:'recovered-large-fixture'}})
  }
 })
 await page.route(target,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'content-type,x-adc-upload-ticket'}});return}
  transfers++;await route.fulfill({status:201,headers:{'Access-Control-Allow-Origin':'*'}})
 })
 await page.goto('/dev-preview?state=admin#pages')
 await page.getByRole('button',{name:'Importer un document',exact:true}).click()
 const picker=page.getByLabel('Choisir des fichiers PDF');await expect(picker).toBeEnabled()
 const bytes=Buffer.alloc(6*1024*1024,32);bytes.write('%PDF-1.4\nfixture')
 await picker.setInputFiles({name:'Rapport technique.pdf',mimeType:'application/pdf',buffer:bytes})
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.locator('[data-document-id="recovered-large-fixture"] .bk-doc')).toBeVisible()
 expect({begins,transfers,finishes}).toEqual({begins:1,transfers:1,finishes:2})
})

test('batch progress counts only server-confirmed bytes and leaves failed files retryable',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:390,height:844})
 let calls=0
 await page.route('**/api/documents/upload?roomId=*',async route=>{
  calls++;await route.fulfill({status:calls===2?503:201,json:calls===2?{ok:false}:{ok:true,documentId:'progress-fixture-'+calls}})
 })
 await page.goto('/dev-preview?state=admin#documents')
 const chooser=page.getByLabel('Choisir des fichiers PDF');await expect(chooser).toBeEnabled()
 await chooser.setInputFiles([pdf('Rapport technique 2025.pdf'),pdf('Rapport technique 2026.pdf')])
 const progress=page.getByRole('progressbar',{name:'Octets des PDF confirmés en stockage'})
 await expect(progress).toHaveJSProperty('value',0)
 await page.getByRole('button',{name:'Importer le lot (2)',exact:true}).click()
 await expect(page.getByText('1 / 2 PDF importé(s) · 1 prêt(s) · 0 à corriger',{exact:true})).toBeVisible()
 await expect(progress).toHaveJSProperty('value',Buffer.byteLength('%PDF-1.4\nfixture'))
 await expect(page.locator('.du-progress')).toContainText('50 %')
 await page.getByRole('button',{name:'Importer en brouillon',exact:true}).click()
 await expect(page.getByText('2 / 2 PDF importé(s) · 0 prêt(s) · 0 à corriger',{exact:true})).toBeVisible()
 await expect(page.locator('.du-progress')).toContainText('100 %')
 expect(calls).toBe(3)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
})

test('chunked upload resumes at the confirmed offset after an interrupted fragment',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:390,height:844})
 const size=5*1024*1024+123,partSize=2*1024*1024,target='https://fixture.convex.site/adc/storage/upload',tickets=['ab'.repeat(32),'cd'.repeat(32)]
 let begins=0,offset=0,key='',finishes=0,failed=false
 const requests:number[]=[]
 await page.route('**/api/documents/upload?roomId=*&stage=*',async route=>{
  const stage=new URL(route.request().url()).searchParams.get('stage'),meta=route.request().postDataJSON()
  if(stage==='begin'){
   expect(meta.chunked).toBe(true);expect(meta.sizeBytes).toBe(size)
   if(begins===0)key=meta.uploadKey;else expect(meta.uploadKey).toBe(key)
   await route.fulfill({status:200,json:{ok:true,ticket:tickets[begins++],target,offset}})
  }else{
   finishes++;expect(meta.ticket).toBe(tickets[1]);expect(meta.uploadKey).toBe(key)
   await route.fulfill({status:201,json:{ok:true,documentId:'chunked-resume-fixture'}})
  }
 })
 const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'content-type,x-adc-upload-ticket,x-adc-upload-offset'}
 await page.route(target,async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return}
  const headers=route.request().headers(),position=Number(headers['x-adc-upload-offset'])
  expect(headers['x-adc-upload-ticket']).toBe(tickets[begins-1]);expect(position).toBe(offset)
  expect(route.request().postDataBuffer()?.length??0).toBe(Math.min(partSize,size-offset))
  requests.push(position)
  if(position===partSize&&!failed){failed=true;await route.fulfill({status:503,headers:cors});return}
  offset+=Math.min(partSize,size-offset)
  await route.fulfill({status:201,headers:cors})
 })
 await page.goto('/dev-preview?state=admin#documents')
 const picker=page.getByLabel('Choisir des fichiers PDF');await expect(picker).toBeEnabled()
 const bytes=Buffer.alloc(size,32);bytes.write('%PDF-1.4\nfixture')
 await picker.setInputFiles({name:'Rapport technique.pdf',mimeType:'application/pdf',buffer:bytes})
 const upload=page.getByRole('button',{name:'Importer en brouillon',exact:true})
 await upload.click()
 await expect(page.getByText('Transfert interrompu. Réessayez : les fragments confirmés seront conservés pendant une heure.',{exact:true})).toBeVisible()
 expect(offset).toBe(partSize);expect(finishes).toBe(0)
 await upload.click()
 await expect(page.getByText('1 / 1 PDF importé(s) · 0 prêt(s) · 0 à corriger',{exact:true})).toBeVisible()
 expect(requests).toEqual([0,partSize,partSize,partSize*2,size]);expect(finishes).toBe(1);expect(begins).toBe(2)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
})
