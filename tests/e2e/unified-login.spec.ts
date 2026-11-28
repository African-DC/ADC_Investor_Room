import {test,expect} from '@playwright/test'
test('single mail request opens a code field on a small screen',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 let requests=0
 await page.route('**/api/auth/email-otp/send-verification-otp',async route=>{requests++;expect(route.request().headers()['x-adc-login-next']).toBe('/admin');await route.fulfill({json:{success:true}})})
 await page.goto('/connexion?next=%2Fadmin')
 await page.getByLabel('Adresse e-mail').fill('admin@example.com')
 await page.getByRole('button',{name:'Recevoir mon accès'}).click()
 await expect(page.getByRole('heading',{name:'Consultez votre boîte e-mail.'})).toBeVisible()
 await expect(page.getByLabel('Code reçu par e-mail')).toBeVisible()
 expect(requests).toBe(1)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
})
test('email CTA redeems only on explicit click and posts the same OTP',async({page})=>{
 let requests=0
 await page.route('**/api/auth/sign-in/email-otp',async route=>{requests++;expect(route.request().postDataJSON()).toMatchObject({email:'admin@example.com',otp:'012345'});await route.fulfill({status:400,json:{message:'Invalid OTP'}})})
 await page.goto('/confirm#email=admin%40example.com&otp=012345&destination=%2Fadmin')
 await expect(page.getByRole('button',{name:'Confirmer mon accès'})).toBeVisible()
 expect(requests).toBe(0);expect(new URL(page.url()).hash).toBe('')
 await page.getByRole('button',{name:'Confirmer mon accès'}).click()
 await expect(page.getByRole('alert')).toContainText('Lien expiré')
 expect(requests).toBe(1)
})

test('a recipient can enter an existing invitation code without sending another email',async({page})=>{
 let sends=0,verifications=0
 await page.route('**/api/auth/email-otp/send-verification-otp',async route=>{sends++;await route.fulfill({json:{success:true}})})
 await page.route('**/api/auth/sign-in/email-otp',async route=>{verifications++;expect(route.request().postDataJSON()).toMatchObject({email:'admin@example.com',otp:'012345'});await route.fulfill({status:400,json:{message:'Invalid OTP'}})})
 await page.goto('/connexion?next=%2Fadmin')
 await page.getByRole('button',{name:'J’ai déjà reçu un code'}).click()
 await page.getByLabel('Adresse e-mail').fill('admin@example.com')
 await page.getByLabel('Code reçu par e-mail').fill('012345')
 await page.getByRole('button',{name:'Vérifier mon code'}).click()
 await expect(page.getByRole('alert')).toContainText('Code invalide')
 expect(sends).toBe(0);expect(verifications).toBe(1)
})
