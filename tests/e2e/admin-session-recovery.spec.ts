import {test,expect} from '@playwright/test'
test('missing admin session offers OTP recovery rather than a reload loop',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/dev-preview?state=admin-signin-required')
 await expect(page.getByRole('heading',{name:'Connexion requise.'})).toBeVisible()
 await expect(page.getByRole('button',{name:'Réessayer',exact:true})).toHaveCount(0)
 await page.getByRole('link',{name:'Me reconnecter par code e-mail'}).click()
 await expect(page).toHaveURL(/\/connexion\?next=%2Fadmin&method=otp/)
 await expect(page.getByRole('button',{name:'Code OTP'})).toHaveAttribute('aria-pressed','true')
 await expect(page.getByRole('button',{name:'Recevoir mon code'})).toBeVisible()
})
