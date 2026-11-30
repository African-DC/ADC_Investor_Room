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
 let count=0
 await page.route('**/api/documents/upload?roomId=*',async route=>{count++;await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,documentId:'attachment-retry-fixture'})})})
 await page.goto('/dev-preview?state=editor-attachment-retry')
 await page.getByLabel('Choisir des fichiers PDF').setInputFiles(pdf('Rapport technique.pdf'))
 await page.getByRole('button',{name:'Importer et joindre',exact:true}).click()
 await expect(page.getByText('Enregistré, non joint',{exact:false})).toBeVisible()
 await expect(page.getByText('Rattachements : 1 · Lot non terminé')).toBeVisible()
 await page.getByRole('button',{name:'Réessayer le rattachement'}).click()
 await expect(page.getByText('Rattachements : 2 · Lot terminé')).toBeVisible()
 expect(count).toBe(1)
})
