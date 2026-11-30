import {describe,it,expect} from 'vitest'
import {glossaryTitle,titleFromFilename} from '../src/features/documents/titleTranslation'
describe('document title suggestions',()=>{
 it('translates exact financial and legal titles in both directions, preserving years',()=>{
  expect(glossaryTitle('États financiers 2026','fr')).toBe('Financial statements 2026')
  expect(glossaryTitle('Financial statements 2026','en')).toBe('États financiers 2026')
  expect(glossaryTitle('Contrat de licence','fr')).toBe('License agreement')
  expect(glossaryTitle('License agreement','en')).toBe('Contrat de licence')
 })
 it('does not invent unknown translations or keep PDF extensions',()=>{
  expect(glossaryTitle('KLASSCI ABCD','fr')).toBeNull()
  expect(titleFromFilename('États_financiers_2026.PDF')).toBe('États financiers 2026')
 })
})
