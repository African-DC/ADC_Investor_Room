import {test,expect} from '@playwright/test'
test('invitation presets require recipient and remain responsive',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/dev-preview?state=access')
 await page.getByRole('tab',{name:/Liens temporaires/}).click()
 await expect(page.getByRole('button',{name:'Générer le lien'})).toBeDisabled()
 await page.getByLabel('Adresse e-mail de l’investisseur (obligatoire)').fill('investor@example.com')
 await page.getByLabel('Nom du lien').fill('Fonds Démo')
 await page.getByRole('button',{name:/Due diligence \+ téléchargement/}).click()
 await expect(page.getByRole('button',{name:/Due diligence \+ téléchargement/})).toHaveAttribute('aria-pressed','true')
 await expect(page.getByRole('button',{name:'Générer le lien'})).toBeEnabled()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)
})
