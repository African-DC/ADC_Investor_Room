import {test,expect} from '@playwright/test'
test('CRM supports responsive list, filters, Kanban and contact detail',async({page})=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844})
  await page.goto('/dev-preview?state=admin-crm#crm')
  await expect(page.getByRole('heading',{name:'Pipeline investisseurs'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Ouvrir la fiche de Investisseur Démo'})).toBeVisible()
  const overflow=await page.locator('.crm-workspace').evaluate(el=>el.scrollWidth>el.clientWidth+1)
  expect(overflow).toBe(false)
  await page.getByRole('button',{name:'Kanban',exact:true}).click()
  await expect(page.getByRole('region',{name:/Tableau Kanban/})).toBeVisible()
  await page.getByRole('button',{name:'Ouvrir la fiche de Investisseur Démo'}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button',{name:'Enregistrer le suivi'})).toBeVisible()
  await page.getByRole('button',{name:'Fermer la fiche'}).click()
  await page.getByRole('button',{name:'Liste',exact:true}).click()
  await page.getByRole('searchbox',{name:'Rechercher un contact'}).fill('introuvable')
  await expect(page.getByRole('heading',{name:'Aucun résultat'})).toBeVisible()
  await page.getByRole('button',{name:'Effacer les filtres'}).click()
  await expect(page.getByRole('button',{name:'Ouvrir la fiche de Investisseur Démo'})).toBeVisible()
 }
})
