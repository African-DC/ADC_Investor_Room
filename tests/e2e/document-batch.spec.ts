import {test,expect} from '@playwright/test'
test('batch documents controls remain responsive',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/dev-preview?state=admin#documents')
 await expect(page.getByRole('heading',{name:/Bibliothèque/})).toBeVisible()
})
