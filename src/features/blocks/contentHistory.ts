import {newId,MAX_BLOCKS_JSON} from './schema'
import type {Block} from './schema'
export type ContentSnapshot={fr:Block[];en:Block[]}
export type ContentHistory={past:ContentSnapshot[];present:ContentSnapshot;future:ContentSnapshot[]}
export const startHistory=(present:ContentSnapshot):ContentHistory=>({past:[],present,future:[]})
export function recordContent(h:ContentHistory,present:ContentSnapshot):ContentHistory{
 if(JSON.stringify(h.present)===JSON.stringify(present))return h
 return {past:[...h.past,h.present].slice(-40),present,future:[]}
}
export function stepContent(h:ContentHistory,direction:'undo'|'redo'):ContentHistory{
 if(direction==='undo'){const present=h.past.at(-1);return present?{past:h.past.slice(0,-1),present,future:[h.present,...h.future]}:h}
 const present=h.future[0];return present?{past:[...h.past,h.present].slice(-40),present,future:h.future.slice(1)}:h
}
export function sectionEnd(blocks:Block[],index:number){
 const start=blocks[index];if(!start||start.type!=='heading')return index+1
 let end=index+1
 while(end<blocks.length){const next=blocks[end];if(next.type==='heading'&&next.level<=start.level)break;end++}
 return end
}
/** Move only between siblings; do not accidentally change heading hierarchy. */
export function moveSection(blocks:Block[],id:string,direction:-1|1):Block[]{
 const index=blocks.findIndex(b=>b.id===id),start=blocks[index]
 if(!start||start.type!=='heading')return blocks
 const end=sectionEnd(blocks,index)
 if(direction===1){const next=blocks[end];if(!next||next.type!=='heading'||next.level!==start.level)return blocks
  const nextEnd=sectionEnd(blocks,end);return [...blocks.slice(0,index),...blocks.slice(end,nextEnd),...blocks.slice(index,end),...blocks.slice(nextEnd)]
 }
 let previous=index-1
 while(previous>=0){const b=blocks[previous];if(b.type==='heading'&&b.level<=start.level)break;previous--}
 const prior=blocks[previous];if(!prior||prior.type!=='heading'||prior.level!==start.level)return blocks
 return [...blocks.slice(0,previous),...blocks.slice(index,end),...blocks.slice(previous,index),...blocks.slice(end)]
}

/** Selection operations preserve document order and never mutate the source. */
export function selectedBlocks(blocks:Block[],ids:ReadonlySet<string>){return blocks.filter(b=>ids.has(b.id))}
export function moveSelected(blocks:Block[],ids:ReadonlySet<string>,direction:-1|1):Block[]{
 const next=[...blocks];let moved=false
 for(let i=direction===-1?1:next.length-2;direction===-1?i<next.length:i>=0;i-=direction){
  const j=i+direction
  if(ids.has(next[i].id)&&!ids.has(next[j].id)){[next[i],next[j]]=[next[j],next[i]];moved=true}
 }
 return moved?next:blocks
}
export function insertCopies(blocks:Block[],at:number,copies:Block[]):Block[]|null{
 if(!copies.length||at<0||at>blocks.length||!Number.isInteger(at)||blocks.length+copies.length>300)return null
 const used=new Set(blocks.map(b=>b.id))
 const cloned=copies.map(b=>{let id=newId();while(used.has(id))id=newId();used.add(id);return {...structuredClone(b),id}})
 const next=[...blocks.slice(0,at),...cloned,...blocks.slice(at)]
 return JSON.stringify(next).length<=MAX_BLOCKS_JSON?next:null
}

/** Move one block to its final zero-based position. Invalid/stale operations are no-ops. */
export function moveBlock(blocks:Block[],id:string,to:number):Block[]{
 const from=blocks.findIndex(b=>b.id===id)
 if(from<0||!Number.isInteger(to)||to<0||to>=blocks.length||from===to)return blocks
 const next=[...blocks],item=next.splice(from,1)[0];next.splice(to,0,item);return next
}
