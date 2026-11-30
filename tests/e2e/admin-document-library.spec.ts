import {test,expect} from '@playwright/test'
test('admin library searches beyond an empty lot and resets at mobile width',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/dev-preview?state=admin-library#documents')
 await expect(page.getByText('Document fictif',{exact:true})).toBeVisible()
 await page.getByRole('searchbox',{name:'Rechercher un titre'}).fill('contrat')
 await page.getByRole('button',{name:'Rechercher',exact:true}).click()
 await expect(page.getByText('Aucun résultat dans ce lot. Continuez la recherche.')).toBeVisible()
 await page.getByRole('button',{name:'Suivant',exact:true}).click()
 await expect(page.getByText('Contrat éloigné',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Précédent',exact:true}).click()
 await expect(page.getByText('Aucun résultat dans ce lot. Continuez la recherche.')).toBeVisible()
 await page.getByRole('button',{name:'Réinitialiser',exact:true}).click()
 await expect(page.getByText('Document fictif',{exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
})

test('partial document selectors do not offer complete-room presets',async({page})=>{
 await page.goto('/dev-preview?state=admin-library#access')
 await expect(page.getByText('Les profils couvrant tous les documents sont désactivés', {exact:false})).toBeVisible()
 await expect(page.getByRole('button',{name:'Due diligence Toute la salle',exact:false})).toBeDisabled()
 await expect(page.getByRole('button',{name:'Découverte Rubriques générales',exact:false})).toBeEnabled()
})
