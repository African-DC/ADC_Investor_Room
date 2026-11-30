import {describe,it,expect} from 'vitest'
import {startHistory,recordContent,stepContent,moveSection,sectionEnd,moveBlock,selectedBlocks,moveSelected,insertCopies} from '../src/features/blocks/contentHistory'
import type {Block} from '../src/features/blocks/schema'
const h=(id:string,level:2|3):Block=>({id,type:'heading',level,text:id})
const p=(id:string):Block=>({id,type:'paragraph',text:id})
describe('editor content history',()=>{
 it('undoes and redoes both languages and invalidates redo on edit',()=>{
  const a={fr:[p('aaaaaa')],en:[]},b={fr:a.fr,en:[p('bbbbbb')]},c={fr:[p('cccccc')],en:b.en}
  let history=recordContent(recordContent(startHistory(a),b),c)
  history=stepContent(history,'undo');expect(history.present).toEqual(b)
  expect(stepContent(history,'redo').present).toEqual(c)
  history=recordContent(history,{fr:[],en:b.en});expect(history.future).toEqual([])
 })
 it('bounds history and skips unchanged snapshots',()=>{
  let history=startHistory({fr:[],en:[]});expect(recordContent(history,{fr:[],en:[]})).toBe(history)
  for(let i=0;i<50;i++)history=recordContent(history,{fr:[p('item'+i)],en:[]})
  expect(history.past).toHaveLength(40)
 })
 it('moves only siblings and keeps child headings and content',()=>{
  const a=[p('intro1'),h('head11',2),p('body11'),h('child1',3),p('body12'),h('head22',2),p('body22')]
  expect(sectionEnd(a,1)).toBe(5)
  const moved=moveSection(a,'head11',1)
  expect(moved.map(b=>b.id)).toEqual(['intro1','head22','body22','head11','body11','child1','body12'])
  expect(moveSection(moved,'head11',-1)).toEqual(a)
  expect(moveSection(a,'child1',1)).toBe(a)
  expect(moveSection(a,'child1',-1)).toBe(a)
 })
})

describe('batch operations',()=>{
 it('preserves selected order when moving non-contiguous blocks',()=>{
 const a=[p('aaaaaa'),p('bbbbbb'),p('cccccc'),p('dddddd'),p('eeeeee')],ids=new Set(['bbbbbb','dddddd'])
 expect(selectedBlocks(a,ids).map(b=>b.id)).toEqual(['bbbbbb','dddddd'])
 expect(moveSelected(a,ids,-1).map(b=>b.id)).toEqual(['bbbbbb','aaaaaa','dddddd','cccccc','eeeeee'])
 expect(moveSelected(a,ids,1).map(b=>b.id)).toEqual(['aaaaaa','cccccc','bbbbbb','eeeeee','dddddd'])
 expect(moveSelected(a,new Set(a.map(b=>b.id)),1)).toBe(a)
 })
 it('copies deeply with new ids and respects capacity',()=>{
 const a=[p('aaaaaa'),p('bbbbbb')],copies=insertCopies(a,1,a)
 expect(copies).toHaveLength(4);expect(new Set(copies?.map(b=>b.id)).size).toBe(4)
 expect(copies?.[1]).toMatchObject({type:'paragraph',text:'aaaaaa'})
 expect(insertCopies(Array.from({length:300},(_,i)=>p('item'+i)),0,a)).toBeNull()
 expect(insertCopies(a,-1,a)).toBeNull()
 })
})

it('moves individual blocks by stable ID without changing content or mutating input',()=>{
 const original=[p('intro1'),h('head11',2),p('body11'),h('head22',2),p('body22')]
 const moved=moveBlock(original,'body11',4)
 expect(moved.map(b=>b.id)).toEqual(['intro1','head11','head22','body22','body11'])
 expect(moveBlock(moved,'body11',2)).toEqual(original)
 expect(original[2].id).toBe('body11')
 for(const to of [-1,5,1.5,NaN,2])expect(moveBlock(original,'body11',to)).toBe(original)
 expect(moveBlock(original,'missing',0)).toBe(original)
})
