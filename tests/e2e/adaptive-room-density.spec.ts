import {test,expect} from '@playwright/test'
const short={width:1365,height:632}
test('public welcome uses width and fits a laptop screen',async({page})=>{
 await page.setViewportSize(short);await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/')
 await expect(page.getByRole('button',{name:'Commencer'})).toBeInViewport()
 await expect(page.locator('.journey-description')).toBeVisible()
 await expect(page.locator('.journey-footer')).toBeInViewport()
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2)).toBe(true)
 const logo=(await page.locator('.journey-logo-reveal').boundingBox())!,copy=(await page.locator('.journey-hero-copy').boundingBox())!
 expect(logo.x+logo.width).toBeLessThan(copy.x)
})
test('all admin views stay inside the compact viewport',async({page})=>{
 test.setTimeout(120000)
 await page.setViewportSize(short);await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/dev-preview?state=admin-operations#dashboard')
 await expect(page.locator('.adm-top h1')).toHaveText('Tableau de bord')
 await expect(page.locator('.adm-kpi').first()).toBeInViewport()
 expect((await page.locator('.adm-top').boundingBox())!.height).toBeLessThan(80)
 expect((await page.locator('.adm-side').boundingBox())!.width).toBeLessThan(245)
 for(const name of ['Paramètres des salles','Équipe ADC','Pages','Accord de confidentialité','Documents','Accès & invitations','CRM','Questions','Notifications e-mail','Finances','Statistiques','Rapports techniques']){
  await page.locator('.adm-side .adm-nav').filter({has:page.locator('span').getByText(name,{exact:true})}).click()
  await expect(page.locator('.adm-top h1')).toHaveText(name)
  await expect.poll(()=>page.locator('.adm-body').evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true)
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2&&document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
 }
})
test('investor overview and section occupy the viewport without losing scroll',async({page})=>{
 await page.setViewportSize(short);await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/dev-preview?state=room')
 await expect(page.locator('.dr-card').first()).toBeInViewport()
 expect((await page.locator('.dr-top').boundingBox())!.height).toBeLessThan(75)
 expect((await page.locator('.dr-side').boundingBox())!.width).toBeLessThan(255)
 await page.locator('.dr-card').filter({hasText:'KLASSCI'}).first().click()
 await expect(page.locator('.dr-article h1')).toHaveText('KLASSCI')
 await expect(page.locator('.dr-article-head')).toBeInViewport()
 expect(await page.locator('.dr-main').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true)
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2)).toBe(true)
})
test('mobile navigation and investor reading remain accessible',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/dev-preview?state=room')
 const menu=page.getByRole('button',{name:'Ouvrir le menu'});await menu.click()
 await expect(menu).toHaveAttribute('aria-expanded','true')
 await page.locator('.dr-side').getByRole('button',{name:'KLASSCI',exact:true}).click()
 await expect(page.locator('.dr-article h1')).toHaveText('KLASSCI')
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
 await page.goto('/dev-preview?state=admin-operations#dashboard')
 await page.getByRole('button',{name:'Ouvrir le menu'}).click()
 await page.locator('.adm-side').getByRole('button',{name:'Pages',exact:false}).click()
 await expect(page.locator('.adm-top h1')).toHaveText('Pages')
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
})
