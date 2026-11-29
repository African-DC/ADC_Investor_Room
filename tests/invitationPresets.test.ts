import {expect,it} from 'vitest'
import {investorPreset,validInvestorLinkInput} from '../src/features/documents/invitationPresets'
const sections=[{id:'s1',title:'KLASSCI'},{id:'s2',title:'Rapport financier'}],documents=[{id:'d1',title:'Contrat'}]
it('builds scoped investor permissions with no downloading by default',()=>{
 expect(investorPreset('discovery',sections,documents).targets).toEqual([{capability:'room:read'},{capability:'section:read',resourceId:'s1'}])
 expect(investorPreset('diligence',sections,documents).targets).toContainEqual({capability:'document:read',resourceId:'d1'})
 expect(investorPreset('diligence',sections,documents).targets.some(t=>t.capability==='document:download')).toBe(false)
 expect(investorPreset('download',sections,documents).targets).toContainEqual({capability:'document:download',resourceId:'d1'})
 expect(investorPreset('investor',sections,documents).days).toBe(0)
})
it('requires verified recipient scope, valid future dates and room entry',()=>{
 const base={email:'investor@example.com',from:new Date().toISOString().slice(0,10),to:new Date(Date.now()+7*864e5).toISOString().slice(0,10),targets:[{capability:'room:read' as const}]}
 expect(validInvestorLinkInput(base)).toBe(true)
 expect(validInvestorLinkInput({...base,email:''})).toBe(false)
 expect(validInvestorLinkInput({...base,targets:[]})).toBe(false)
 expect(validInvestorLinkInput({...base,to:'2020-01-01'})).toBe(false)
})
