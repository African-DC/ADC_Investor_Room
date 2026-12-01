"use node";

import {v} from 'convex/values'
import {internalAction} from './_generated/server'
import {isPdf,MAX_UPLOAD,UPLOAD_PART_BYTES} from '../src/features/documents/uploadRules'

// Only a trusted HTTP action holding a claimed upload lease may invoke this.
// Pass metadata and IDs, never PDF bytes, across the function boundary.
export const assemble=internalAction({
 args:{parts:v.array(v.id('_storage')),totalBytes:v.number(),sha256:v.string()},
 returns:v.union(v.object({status:v.literal('corrupt')}),v.object({status:v.literal('stored'),storageId:v.id('_storage')})),
 handler:async(ctx,a)=>{
  const corrupt={status:'corrupt' as const}
  if(!Number.isSafeInteger(a.totalBytes)||a.totalBytes<5||a.totalBytes>MAX_UPLOAD||! /^[a-f0-9]{64}$/.test(a.sha256)||a.parts.length!==Math.ceil(a.totalBytes/UPLOAD_PART_BYTES))return corrupt
  const combined=new Uint8Array(a.totalBytes)
  let written=0
  for(const id of a.parts){
   const blob=await ctx.storage.get(id),length=Math.min(UPLOAD_PART_BYTES,combined.length-written)
   if(!blob||blob.size!==length||length<=0)return corrupt
   combined.set(new Uint8Array(await blob.arrayBuffer()),written)
   written+=length
  }
  if(written!==combined.length||!isPdf(combined))return corrupt
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',combined)),b=>b.toString(16).padStart(2,'0')).join('')
  if(actual!==a.sha256)return corrupt
  const storageId=await ctx.storage.store(new Blob([combined],{type:'application/pdf'}))
  return {status:'stored' as const,storageId}
 }
})
