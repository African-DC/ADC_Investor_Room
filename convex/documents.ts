import { query,mutation,internalMutation,internalQuery } from './_generated/server'
import type { QueryCtx,MutationCtx } from './_generated/server'
import type { Doc,Id } from './_generated/dataModel'
import { v } from 'convex/values'
import { identity,grantsFor,acceptance } from './portal'
import { internal } from './_generated/api'
import { admin } from './admin'
import { requireMfaForSession } from './mfa'
import { hasLiveVerifiedSession } from './auth'
import { MAX_UPLOAD,MAX_MULTIPART_UPLOAD,UPLOAD_PART_BYTES,validUpload } from '../src/features/documents/uploadRules'
import { recordAuthorized } from './analytics'
import { permits } from './lib/roomPolicy'
import { storageShaMatches } from './lib/hash'
import { hasAdminCapability,isAdminRoomOpen,roomCredentialOpen } from './lib/adminPolicy'
import { enqueue,documentNoticeRecipient } from './outbox'
const maxSize=MAX_UPLOAD
const REVIEW_RECEIPT_MS=15*60*1000
function enabled(){return process.env.ADC_CONVEX_PORTAL_ENABLED==='true'&&process.env.ADC_CONVEX_DOCUMENTS_ENABLED==='true'}
function staging(){if(process.env.ADC_STAGING_CMS!=='true')throw Error('Staging disabled')}
function validateText(s:string,max:number){const x=s.trim();if(!x||x.length>max)throw Error('Invalid value');return x}
async function access(ctx:QueryCtx|MutationCtx,roomId:Id<'rooms'>){
 if(!enabled())return null
 const user=await identity(ctx),room=await ctx.db.get(roomId)
 if(!user||!room)return null
 const grants=await grantsFor(ctx,user._id,roomId),nda=await acceptance(ctx,user._id,roomId,room.ndaVersion),now=Date.now()
 if(!permits(user._id,room,grants,now,'room:read',undefined,nda))return null
 return {user,room,grants,nda,now}
}
async function versionForDocument(ctx:QueryCtx|MutationCtx,document:Doc<'documents'>,roomId:Id<'rooms'>){
 if(document.roomId!==roomId||document.status!=='published'||!document.currentVersionId)return null
 const version=await ctx.db.get(document.currentVersionId)
 if(!version||version.roomId!==roomId||version.documentId!==document._id||version.state!=='published'||version.scanStatus!=='clean'||version.mime!=='application/pdf'||!Number.isSafeInteger(version.sizeBytes)||version.sizeBytes<=0||version.sizeBytes>maxSize)return null
 return {document,version}
}
async function versionFor(ctx:QueryCtx|MutationCtx,documentId:Id<'documents'>,roomId:Id<'rooms'>){
 const document=await ctx.db.get(documentId)
 return document?versionForDocument(ctx,document,roomId):null
}
const documentItem=v.object({id:v.id('documents'),titleFr:v.string(),titleEn:v.string(),category:v.string(),version:v.number(),sizeBytes:v.number(),download:v.boolean()})
type DocumentScope=NonNullable<Awaited<ReturnType<typeof access>>>
function liveReadGrants(scope:DocumentScope){
 return scope.grants.filter(g=>g.capability==='document:read'&&g.revokedAt===undefined&&(g.startsAt===undefined||g.startsAt<=scope.now)&&(g.expiresAt===undefined||g.expiresAt>scope.now))
}
async function scopedRows(ctx:QueryCtx,scope:DocumentScope,roomId:Id<'rooms'>){
 const ids=new Set<Id<'documents'>>()
 for(const g of liveReadGrants(scope)){
  if(g.effect!=='allow'||!g.resourceId)continue
  const id=ctx.db.normalizeId('documents',g.resourceId)
  if(id&&permits(scope.user._id,scope.room,scope.grants,scope.now,'document:read',id,scope.nda))ids.add(id)
 }
 const candidates=await Promise.all([...ids].map(id=>ctx.db.get(id)))
 return candidates.filter((row):row is Doc<'documents'>=>!!row&&row.roomId===roomId&&row.status==='published').sort((x,y)=>x._creationTime-y._creationTime||x._id.localeCompare(y._id))
}
async function projectDocuments(ctx:QueryCtx,scope:DocumentScope,rows:Doc<'documents'>[]){
 const items=[]
 for(const d of rows){
  if(!permits(scope.user._id,scope.room,scope.grants,scope.now,'document:read',d._id,scope.nda))continue
  const result=await versionForDocument(ctx,d,scope.room._id);if(!result?.version.storageId)continue
  items.push({id:d._id,titleFr:d.titleFr,titleEn:d.titleEn,category:d.category,version:result.version.version,sizeBytes:result.version.sizeBytes,download:permits(scope.user._id,scope.room,scope.grants,scope.now,'document:download',d._id,scope.nda)})
 }
 return items
}
export const list=query({args:{roomId:v.id('rooms')},returns:v.array(documentItem),handler:async(ctx,a)=>{
 const scope=await access(ctx,a.roomId)
 if(!scope)return []
 const live=liveReadGrants(scope)
 if(live.some(g=>g.effect==='deny'&&!g.resourceId))return []
 if(live.some(g=>g.effect==='allow'&&!g.resourceId)){
  const rows=await ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',a.roomId).eq('status','published')).take(101)
  if(rows.length>100)throw Error('Pagination required')
  return await projectDocuments(ctx,scope,rows)
 }
 return await projectDocuments(ctx,scope,await scopedRows(ctx,scope,a.roomId))
}})
// Each page rechecks identity, room, NDA and current grants. Empty pages can have a continuation.
const LIBRARY_PAGE_SIZE=25
export const listPage=query({
 args:{roomId:v.id('rooms'),cursor:v.union(v.null(),v.string())},
 returns:v.object({items:v.array(documentItem),cursor:v.union(v.null(),v.string()),done:v.boolean()}),
 handler:async(ctx,a)=>{
  const empty={items:[],cursor:null,done:true}
  const scope=await access(ctx,a.roomId)
  if(!scope)return empty
  const live=liveReadGrants(scope)
  if(live.some(g=>g.effect==='deny'&&!g.resourceId))return empty
  if(!live.some(g=>g.effect==='allow'&&!g.resourceId)){
   // Scoped access is already bounded by grantsFor. A continuation from a prior
   // room-wide grant must never silently restart or broaden the listing.
   if(a.cursor!==null)return empty
   return {items:await projectDocuments(ctx,scope,await scopedRows(ctx,scope,a.roomId)),cursor:null,done:true}
  }
  if(a.cursor!==null&&(!a.cursor||a.cursor.length>8192))throw Error('Invalid cursor')
  const page=await ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',a.roomId).eq('status','published')).paginate({cursor:a.cursor,numItems:LIBRARY_PAGE_SIZE})
  return {items:await projectDocuments(ctx,scope,page.page),cursor:page.isDone?null:page.continueCursor,done:page.isDone}
 }
})
// Resolve embedded references independently of the current library page; never return storage metadata.
export const resolveItems=query({
 args:{roomId:v.id('rooms'),documentIds:v.array(v.string())},
 returns:v.array(documentItem),
 handler:async(ctx,a)=>{
  const scope=await access(ctx,a.roomId)
  if(!scope)return []
  if(a.documentIds.length>100||a.documentIds.some(id=>id.length>128))throw Error('Too many document references')
  const ids=new Set<Id<'documents'>>()
  for(const value of a.documentIds){
   const id=ctx.db.normalizeId('documents',value)
   if(id&&permits(scope.user._id,scope.room,scope.grants,scope.now,'document:read',id,scope.nda))ids.add(id)
  }
  const candidates=await Promise.all([...ids].map(id=>ctx.db.get(id)))
  const rows=candidates.filter((row):row is Doc<'documents'>=>!!row&&row.roomId===a.roomId&&row.status==='published')
  return await projectDocuments(ctx,scope,rows)
 }
})
// Draft review is deliberately separate from investor publication policy.
function reviewEnabled(){return enabled()&&process.env.ADC_STAGING_ADMIN_UI==='true'&&process.env.ADC_STAGING_CMS==='true'}
async function draftVersionFor(ctx:QueryCtx|MutationCtx,roomId:Id<'rooms'>,documentId:Id<'documents'>){
 if(!isAdminRoomOpen(await ctx.db.get(roomId)))return null
 const d=await ctx.db.get(documentId)
 if(!d||d.roomId!==roomId||d.status!=='draft'||!d.currentVersionId)return null
 const version=await ctx.db.get(d.currentVersionId)
 if(!version||version.roomId!==roomId||version.documentId!==d._id||version.state!=='draft'||version.scanStatus==='rejected'||version.mime!=='application/pdf'||!version.storageId||!Number.isSafeInteger(version.sizeBytes)||version.sizeBytes<5||version.sizeBytes>maxSize)return null
 return version
}
export const authorizeReviewDelivery=mutation({
 args:{roomId:v.id('rooms'),documentId:v.id('documents'),deliverySecret:v.string(),ticket:v.string()},
 returns:v.union(v.null(),v.object({sha256:v.string(),sizeBytes:v.number(),mime:v.string()})),
 handler:async(ctx,a)=>{
  const secret=process.env.ADC_DOCUMENT_DELIVERY_SECRET
  if(!reviewEnabled()||!secret||secret.length<32||a.deliverySecret!==secret||!/^[a-f0-9]{64}$/.test(a.ticket))return null
  const {user}=await admin(ctx,a.roomId,'content:review')
  const identity=await ctx.auth.getUserIdentity(),sessionId=typeof identity?.sessionId==='string'?identity.sessionId:null
  if(!sessionId)return null
  const room=await ctx.db.get(a.roomId),version=await draftVersionFor(ctx,a.roomId,a.documentId)
  if(!room||!version||await ctx.db.query('documentDeliveryTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique())return null
  const now=Date.now()
  await ctx.db.insert('documentDeliveryTickets',{ticket:a.ticket,roomId:a.roomId,roomEpoch:room.adminInvitationEpoch??0,documentId:a.documentId,versionId:version._id,authUserId:user._id,download:false,reviewSessionId:sessionId,expiresAt:now+60000})
  await ctx.db.insert('auditLogs',{actorId:user._id,event:'document.review_authorized',resourceId:version._id,at:now})
  return {sha256:version.sha256,sizeBytes:version.sizeBytes,mime:version.mime}
 }
})
// The app server obtains a single-use delivery ticket, not a storage URL.
export const authorizeDelivery=mutation({args:{roomId:v.id('rooms'),documentId:v.id('documents'),download:v.boolean(),deliverySecret:v.string(),ticket:v.optional(v.string())},returns:v.union(v.null(),v.object({sha256:v.string(),sizeBytes:v.number(),mime:v.string()})),handler:async(ctx,a)=>{
 const secret=process.env.ADC_DOCUMENT_DELIVERY_SECRET
 if(!secret||secret.length<32||a.deliverySecret!==secret||!a.ticket||!/^([a-f0-9]{64})$/.test(a.ticket))return null
 const scope=await access(ctx,a.roomId)
 if(!scope||!permits(scope.user._id,scope.room,scope.grants,scope.now,'document:read',a.documentId,scope.nda))return null
 if(a.download&&!permits(scope.user._id,scope.room,scope.grants,scope.now,'document:download',a.documentId,scope.nda))return null
 const actor=await ctx.auth.getUserIdentity()
 const sessionId=typeof actor?.sessionId==='string'?actor.sessionId:null
 if(!sessionId||!await hasLiveVerifiedSession(ctx,scope.user._id,sessionId))return null
 const result=await versionFor(ctx,a.documentId,a.roomId)
 if(!result?.version.storageId)return null
 if(await ctx.db.query('documentDeliveryTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket!)).unique())return null
 await ctx.db.insert('documentDeliveryTickets',{ticket:a.ticket,roomId:a.roomId,roomEpoch:scope.room.adminInvitationEpoch??0,documentId:a.documentId,versionId:result.version._id,authUserId:scope.user._id,investorSessionId:sessionId,download:a.download,expiresAt:scope.now+60000})
 await ctx.db.insert('auditLogs',{actorId:scope.user._id,event:a.download?'document.download_authorized':'document.view_authorized',resourceId:result.version._id,at:scope.now})
 await recordAuthorized(ctx,a.roomId,scope.user._id,a.download?'document_download_authorized':'document_view_authorized',a.documentId)
 return {sha256:result.version.sha256,sizeBytes:result.version.sizeBytes,mime:result.version.mime}
}})
// Staging/test-only registration of an object already in Convex File Storage. Integrity is checked against storage metadata.
export const registerDraft=internalMutation({args:{roomId:v.id('rooms'),titleFr:v.string(),titleEn:v.string(),category:v.string(),storageId:v.id('_storage'),sha256:v.string(),sizeBytes:v.number(),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const metadata=await ctx.db.system.get(a.storageId)
 if(!await ctx.db.get(a.roomId)||!Number.isSafeInteger(a.sizeBytes)||a.sizeBytes<1||a.sizeBytes>maxSize||!/^([a-f0-9]{64})$/.test(a.sha256)||!metadata||metadata.size!==a.sizeBytes||!storageShaMatches(metadata.sha256,a.sha256)||metadata.contentType!=='application/pdf'||await ctx.db.query('documentVersions').withIndex('by_storage',q=>q.eq('storageId',a.storageId)).first())throw Error('Invalid document')
 const actor=validateText(a.operatorId,200)
 const id=await ctx.db.insert('documents',{roomId:a.roomId,titleFr:validateText(a.titleFr,180),titleEn:validateText(a.titleEn,180),category:validateText(a.category,80),status:'draft'})
 const versionId=await ctx.db.insert('documentVersions',{roomId:a.roomId,documentId:id,version:1,storageId:a.storageId,sha256:a.sha256,sizeBytes:a.sizeBytes,mime:'application/pdf',scanStatus:'pending',state:'draft',createdAt:Date.now(),authorId:actor})
 await ctx.db.patch(id,{currentVersionId:versionId});await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.document.registered',resourceId:id,at:Date.now()});return id
}})
// Trusted staging operator records an external verdict; this does not run or authenticate a scanner.
async function matchingStoredPdf(ctx:MutationCtx,version:Doc<'documentVersions'>){
 const metadata=await ctx.db.system.get(version.storageId)
 return !!metadata&&version.mime==='application/pdf'&&metadata.contentType==='application/pdf'&&Number.isSafeInteger(version.sizeBytes)&&version.sizeBytes>=5&&version.sizeBytes<=maxSize&&metadata.size===version.sizeBytes&&storageShaMatches(metadata.sha256,version.sha256)
}
export const recordScan=internalMutation({
 args:{versionId:v.id('documentVersions'),storageId:v.id('_storage'),sha256:v.string(),status:v.union(v.literal('clean'),v.literal('rejected')),operatorId:v.string()},
 returns:v.null(),
 handler:async(ctx,a)=>{
  staging();const actor=validateText(a.operatorId,200),version=await ctx.db.get(a.versionId)
  // A legacy unbound clean draft must be scanned again; finalized verdicts are not replayable.
  if(!version||version.state!=='draft'||!(version.scanStatus==='pending'||(version.scanStatus==='clean'&&!version.scanMethod)))throw Error('Invalid scan transition')
  const document=await ctx.db.get(version.documentId)
  if(!document||document.roomId!==version.roomId||document.status!=='draft'||document.currentVersionId!==version._id)throw Error('Invalid scan transition')
  if(a.storageId!==version.storageId||a.sha256!==version.sha256||!await matchingStoredPdf(ctx,version))throw Error('Scan fingerprint mismatch')
  const now=Date.now()
  await ctx.db.patch(version._id,{scanStatus:a.status,scanMethod:'external',scanBy:actor,scanAt:now,scanSha256:a.sha256,scanStorageId:a.storageId})
  await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.document.scan_'+a.status,resourceId:version._id,at:now})
  return null
 }
})
export const publish=internalMutation({args:{documentId:v.id('documents'),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=validateText(a.operatorId,200),d=await ctx.db.get(a.documentId),version=d?.currentVersionId?await ctx.db.get(d.currentVersionId):null
 if(!d||d.status!=='draft'||!version||version.documentId!==d._id||version.roomId!==d.roomId||version.state!=='draft'||version.scanStatus!=='clean'||version.authorId===actor)throw Error('Publication denied')
 const external=version.scanMethod==='external'&&version.scanSha256===version.sha256&&version.scanStorageId===version.storageId
 const manual=version.scanMethod==='manual'&&process.env.ADC_MANUAL_SCAN_ALLOWED==='true'
 if(!(external||manual)||!version.scanBy||!Number.isFinite(version.scanAt)||!await matchingStoredPdf(ctx,version))throw Error('Publication denied')
 await ctx.db.patch(version._id,{state:'published',reviewerId:actor});await ctx.db.patch(d._id,{status:'published'})
 // Only explicit document subscribers, bounded; oversized fan-out is deferred, never partially sent.
 const candidates=await ctx.db.query('accessGrants').withIndex('by_room_capability_resource_effect',q=>q.eq('roomId',d.roomId).eq('capability','document:read').eq('resourceId',d._id).eq('effect','allow')).take(101)
 if(candidates.length>100)await ctx.db.insert('auditLogs',{actorId:actor,event:'document.notice_fanout_deferred',resourceId:d._id,at:Date.now()})
 else{
  const seen=new Set<string>()
  for(const g of candidates){if(seen.has(g.authUserId))continue;seen.add(g.authUserId)
   const recipient=await documentNoticeRecipient(ctx,d.roomId,version._id,g.authUserId)
   if(recipient)await enqueue(ctx,{key:'document_published:'+version._id+':'+g.authUserId,kind:'document_published',to:recipient.email,roomId:d.roomId,vars:{}})
  }
 }
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.document.published',resourceId:d._id,at:Date.now()})
}})
export const grant=internalMutation({args:{roomId:v.id('rooms'),documentId:v.id('documents'),authUserId:v.string(),capability:v.union(v.literal('document:read'),v.literal('document:download')),effect:v.union(v.literal('allow'),v.literal('deny')),expiresAt:v.optional(v.number()),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=validateText(a.operatorId,200),d=await ctx.db.get(a.documentId)
 if(!d||d.roomId!==a.roomId||a.expiresAt!==undefined&&(!Number.isFinite(a.expiresAt)||a.expiresAt<=Date.now()))throw Error('Invalid scope')
 const id=await ctx.db.insert('accessGrants',{roomId:a.roomId,authUserId:validateText(a.authUserId,200),capability:a.capability,resourceId:d._id,effect:a.effect,expiresAt:a.expiresAt})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.document.grant',resourceId:id,at:Date.now()});return id
}})

function uploadEnabled(secret:string){
 const expected=process.env.ADC_DOCUMENT_UPLOAD_SECRET
 return process.env.ADC_CONVEX_UPLOAD_ENABLED==='true'&&!!expected&&expected.length>=32&&secret===expected
}
export const authorizeUpload=mutation({args:{roomId:v.id('rooms'),secret:v.string()},handler:async(ctx,a)=>{
 if(!uploadEnabled(a.secret))return null
 try{await admin(ctx,a.roomId,'content:edit');return await ctx.db.get(a.roomId)?await ctx.storage.generateUploadUrl():null}catch{return null}
}})
const uploadFields={roomId:v.id('rooms'),titleFr:v.string(),titleEn:v.string(),category:v.string(),sha256:v.string(),sizeBytes:v.number(),secret:v.string(),uploadKey:v.optional(v.string())}
type UploadMeta={roomId:Id<'rooms'>;titleFr:string;titleEn:string;category:string;sha256:string;sizeBytes:number;secret:string;uploadKey?:string}
function validateUploadAttempt(a:UploadMeta){
 if(!uploadEnabled(a.secret)||!validUpload(a)||!/^[a-f0-9]{64}$/.test(a.sha256)||a.uploadKey!==undefined&&!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(a.uploadKey))throw Error('Unavailable')
}
function uploadMetadata(a:UploadMeta){return JSON.stringify([a.titleFr.trim(),a.titleEn.trim(),a.category])}
async function existingUpload(ctx:MutationCtx,a:UploadMeta,authorId:string):Promise<Id<'documents'>|null>{
 if(!a.uploadKey)return null
 const key=a.uploadKey
 const prior=await ctx.db.query('documentVersions').withIndex('by_room_author_upload_key',q=>q.eq('roomId',a.roomId).eq('authorId',authorId).eq('uploadKey',key)).unique()
 if(!prior)return null
 const d=await ctx.db.get(prior.documentId)
 if(!d||d.roomId!==a.roomId||d.currentVersionId!==prior._id||d.status!=='draft'||prior.state!=='draft'||prior.sha256!==a.sha256||prior.sizeBytes!==a.sizeBytes||prior.uploadMetadata!==uploadMetadata(a))throw Error('Upload attempt conflict')
 const meta=await ctx.db.system.get(prior.storageId)
 if(!meta||meta.size!==prior.sizeBytes||!storageShaMatches(meta.sha256,prior.sha256)||meta.contentType!=='application/pdf')throw Error('Invalid storage object')
 return d._id
}
// Recheck the same current admin authorization even for a previously committed attempt.
export const findUpload=mutation({args:uploadFields,returns:v.union(v.id('documents'),v.null()),handler:async(ctx,a)=>{
 validateUploadAttempt(a)
 const {user}=await admin(ctx,a.roomId,'content:edit')
 return await existingUpload(ctx,a,user._id)
}})
async function registerUpload(ctx:MutationCtx,a:UploadMeta&{storageId:Id<'_storage'>},authorId:string):Promise<Id<'documents'>>{
 const prior=await existingUpload(ctx,a,authorId)
 if(prior)return prior
 const metadata=await ctx.db.system.get(a.storageId)
 if(!metadata||metadata.size!==a.sizeBytes||!storageShaMatches(metadata.sha256,a.sha256)||metadata.contentType!=='application/pdf'||await ctx.db.query('documentVersions').withIndex('by_storage',q=>q.eq('storageId',a.storageId)).first())throw Error('Invalid storage object')
 const id=await ctx.db.insert('documents',{roomId:a.roomId,titleFr:validateText(a.titleFr,180),titleEn:validateText(a.titleEn,180),category:a.category,status:'draft'})
 const versionId=await ctx.db.insert('documentVersions',{roomId:a.roomId,documentId:id,version:1,storageId:a.storageId,sha256:a.sha256,sizeBytes:a.sizeBytes,mime:'application/pdf',scanStatus:'pending',state:'draft',createdAt:Date.now(),authorId:authorId,...(a.uploadKey?{uploadKey:a.uploadKey,uploadMetadata:uploadMetadata(a)}:{})})
 await ctx.db.patch(id,{currentVersionId:versionId})
 await ctx.db.insert('auditLogs',{actorId:authorId,event:'document.uploaded',resourceId:id,at:Date.now()})
 return id
}
export const completeUpload=mutation({args:{...uploadFields,storageId:v.id('_storage')},returns:v.id('documents'),handler:async(ctx,a)=>{
 validateUploadAttempt(a)
 const {user}=await admin(ctx,a.roomId,'content:edit')
 // The legacy multipart route stays bounded independently of the overall limit.
 if(a.sizeBytes>MAX_MULTIPART_UPLOAD)throw Error('Use private upload ticket')
 return await registerUpload(ctx,a,user._id)
}})
const LARGE_TICKET_MS=5*60*1000
const STORED_RECEIPT_MS=60*60*1000
const largeTicketResult=v.union(v.object({status:v.literal('confirmed'),documentId:v.id('documents')}),v.object({status:v.literal('ready'),ticket:v.string(),offset:v.optional(v.number())}),v.object({status:v.literal('busy')}))
function largeMeta(a:UploadMeta){validateUploadAttempt(a);if(!a.uploadKey||a.sizeBytes<=MAX_MULTIPART_UPLOAD)throw Error('Unavailable');return a.uploadKey}
function matchesTicket(t:Doc<'documentUploadTickets'>,a:UploadMeta){return t.roomId===a.roomId&&t.uploadKey===a.uploadKey&&t.metadata===uploadMetadata(a)&&t.sizeBytes===a.sizeBytes&&t.sha256===a.sha256}
export const beginLargeUpload=mutation({
 args:{...uploadFields,ticket:v.string(),origin:v.string(),chunked:v.optional(v.boolean())},returns:largeTicketResult,
 handler:async(ctx,a):Promise<{status:'confirmed';documentId:Id<'documents'>}|{status:'ready';ticket:string;offset?:number}|{status:'busy'}>=>{
  const key=largeMeta(a),{user}=await admin(ctx,a.roomId,'content:edit')
  const room=await ctx.db.get(a.roomId)
  if(!room||room.status==='archived'||!/^[a-f0-9]{64}$/.test(a.ticket)||a.origin.length>256)throw Error('Unavailable')
  const existing=await existingUpload(ctx,a,user._id);if(existing)return {status:'confirmed',documentId:existing}
  const prior=await ctx.db.query('documentUploadTickets').withIndex('by_room_author_key',q=>q.eq('roomId',a.roomId).eq('authorId',user._id).eq('uploadKey',key)).unique()
  if(prior&&!roomCredentialOpen(room,prior)){
   // Never recover bytes or a stored receipt from a previous room lifecycle.
   if(prior.ticket===a.ticket)throw Error('Unavailable')
   await clearUploadParts(ctx,prior)
   await ctx.db.delete(prior._id)
  }else if(prior){
   if(!matchesTicket(prior,a)||prior.origin!==a.origin)throw Error('Upload attempt conflict')
   if(prior.state==='stored'&&prior.storageId&&prior.expiresAt>Date.now()){
    const documentId=await registerUpload(ctx,{...a,storageId:prior.storageId},user._id)
    await ctx.db.delete(prior._id);return {status:'confirmed',documentId}
   }
   if(prior.parts!==undefined&&prior.expiresAt>Date.now()){
    if(a.chunked!==true)throw Error('Upload attempt conflict')
    if(prior.state==='receiving'&&(prior.leaseUntil??0)>Date.now())return {status:'busy'}
    if(await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique())throw Error('Unavailable')
    await ctx.db.patch(prior._id,{ticket:a.ticket,state:'ready',leaseUntil:undefined,expiresAt:Date.now()+STORED_RECEIPT_MS})
    return {status:'ready',ticket:a.ticket,offset:partOffset(prior)}
   }
   if(prior.state==='receiving'&&prior.expiresAt>Date.now())return {status:'busy'}
   await clearUploadParts(ctx,prior)
   await ctx.db.delete(prior._id)
  }
  const active=await ctx.db.query('documentUploadTickets').withIndex('by_room_author_expiry',q=>q.eq('roomId',a.roomId).eq('authorId',user._id).gt('expiresAt',Date.now())).take(20)
  if(active.length>=20)return {status:'busy'}
  if(await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique())throw Error('Unavailable')
  await ctx.db.insert('documentUploadTickets',{ticket:a.ticket,roomId:a.roomId,roomEpoch:room.adminInvitationEpoch??0,authorId:user._id,uploadKey:key,metadata:uploadMetadata(a),sha256:a.sha256,sizeBytes:a.sizeBytes,origin:a.origin,state:'ready',expiresAt:Date.now()+(a.chunked?STORED_RECEIPT_MS:LARGE_TICKET_MS),...(a.chunked?{parts:[]}: {})})
  return {status:'ready',ticket:a.ticket,...(a.chunked?{offset:0}:{})}
 }})
export const claimLargeUpload=internalMutation({
 args:{ticket:v.string(),origin:v.string()},returns:v.union(v.null(),v.object({sizeBytes:v.number()})),
 handler:async(ctx,a)=>{
  if(process.env.ADC_CONVEX_UPLOAD_ENABLED!=='true')return null
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||t.parts!==undefined||t.state!=='ready'||t.expiresAt<=Date.now()||t.origin!==a.origin||t.sizeBytes<=MAX_MULTIPART_UPLOAD||t.sizeBytes>MAX_UPLOAD)return null
  const room=await ctx.db.get(t.roomId),membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',t.authorId).eq('roomId',t.roomId)).unique()
  if(!roomCredentialOpen(room,t)||!hasAdminCapability(membership,t.authorId,t.roomId,'content:edit'))return null
  await ctx.db.patch(t._id,{state:'receiving',expiresAt:Date.now()+LARGE_TICKET_MS})
  return {sizeBytes:t.sizeBytes}
 }})
function partOffset(t:Doc<'documentUploadTickets'>){return Math.min((t.parts?.length??0)*UPLOAD_PART_BYTES,t.sizeBytes)}
async function clearUploadParts(ctx:MutationCtx,t:Doc<'documentUploadTickets'>){
 // Only server-created temporary fragments, never registered PDFs.
 for(const id of t.parts??[]){
  const m=await ctx.db.system.get(id)
  if(m?.contentType==='application/octet-stream'&&!await ctx.db.query('documentVersions').withIndex('by_storage',q=>q.eq('storageId',id)).first())await ctx.storage.delete(id)
 }
}
async function canReceivePart(ctx:MutationCtx,t:Doc<'documentUploadTickets'>){
 if(process.env.ADC_CONVEX_UPLOAD_ENABLED!=='true'||t.expiresAt<=Date.now())return false
 const room=await ctx.db.get(t.roomId),membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',t.authorId).eq('roomId',t.roomId)).unique()
 return roomCredentialOpen(room,t)&&hasAdminCapability(membership,t.authorId,t.roomId,'content:edit')
}
export const claimUploadPart=internalMutation({
 args:{ticket:v.string(),origin:v.string(),offset:v.number()},
 returns:v.union(v.null(),v.object({sizeBytes:v.number(),totalBytes:v.number(),sha256:v.string(),parts:v.array(v.id('_storage'))})),
 handler:async(ctx,a)=>{
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||t.parts===undefined||t.state!=='ready'||t.origin!==a.origin||t.sizeBytes<=MAX_MULTIPART_UPLOAD||t.sizeBytes>MAX_UPLOAD||!Number.isSafeInteger(a.offset)||a.offset!==partOffset(t)||!await canReceivePart(ctx,t))return null
  const sizeBytes=Math.min(UPLOAD_PART_BYTES,t.sizeBytes-a.offset)
  await ctx.db.patch(t._id,{state:'receiving',leaseUntil:Date.now()+LARGE_TICKET_MS})
  return {sizeBytes,totalBytes:t.sizeBytes,sha256:t.sha256,parts:sizeBytes===0?t.parts:[]}
 }})
export const resetCorruptUploadParts=internalMutation({
 args:{ticket:v.string()},returns:v.boolean(),
 handler:async(ctx,a)=>{
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||t.parts===undefined||t.state!=='receiving'||(t.leaseUntil??0)<=Date.now()||partOffset(t)!==t.sizeBytes||!await canReceivePart(ctx,t))return false
  await clearUploadParts(ctx,t)
  await ctx.db.patch(t._id,{parts:[],state:'ready',leaseUntil:undefined,expiresAt:Date.now()+STORED_RECEIPT_MS})
  return true
 }})
export const recordUploadPart=internalMutation({
 args:{ticket:v.string(),offset:v.number(),storageId:v.id('_storage')},returns:v.boolean(),
 handler:async(ctx,a)=>{
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||t.parts===undefined||t.state!=='receiving'||(t.leaseUntil??0)<=Date.now()||a.offset!==partOffset(t)||a.offset>=t.sizeBytes||!await canReceivePart(ctx,t))return false
  const meta=await ctx.db.system.get(a.storageId)
  if(!meta||meta.contentType!=='application/octet-stream'||meta.size!==Math.min(UPLOAD_PART_BYTES,t.sizeBytes-a.offset)||t.parts.includes(a.storageId))return false
  await ctx.db.patch(t._id,{parts:[...t.parts,a.storageId],state:'ready',leaseUntil:undefined,expiresAt:Date.now()+STORED_RECEIPT_MS})
  return true
 }})
export const recordLargeUpload=internalMutation({
 args:{ticket:v.string(),storageId:v.id('_storage')},returns:v.boolean(),
 handler:async(ctx,a)=>{
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||t.state!=='receiving'||t.expiresAt<=Date.now()||t.parts!==undefined&&((t.leaseUntil??0)<=Date.now()||partOffset(t)!==t.sizeBytes))return false
  if(process.env.ADC_CONVEX_UPLOAD_ENABLED!=='true')return false
  const room=await ctx.db.get(t.roomId),membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',t.authorId).eq('roomId',t.roomId)).unique()
  if(!roomCredentialOpen(room,t)||!hasAdminCapability(membership,t.authorId,t.roomId,'content:edit'))return false
  const m=await ctx.db.system.get(a.storageId)
  if(!m||m.size!==t.sizeBytes||m.contentType!=='application/pdf'||!storageShaMatches(m.sha256,t.sha256))return false
  await clearUploadParts(ctx,t)
  await ctx.db.patch(t._id,{state:'stored',storageId:a.storageId,expiresAt:Date.now()+STORED_RECEIPT_MS,...(t.parts!==undefined?{parts:[],leaseUntil:undefined}:{})})
  return true
 }})
export const abandonLargeUpload=internalMutation({
 args:{ticket:v.string()},returns:v.null(),handler:async(ctx,a)=>{
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(t?.state==='receiving'){
   if(t.parts!==undefined)await ctx.db.patch(t._id,{state:'ready',leaseUntil:undefined})
   else await ctx.db.delete(t._id)
  }
  return null
 }})
export const finishLargeUpload=mutation({
 args:{...uploadFields,ticket:v.string()},returns:v.id('documents'),handler:async(ctx,a)=>{
  largeMeta(a);const {user}=await admin(ctx,a.roomId,'content:edit')
  const room=await ctx.db.get(a.roomId);if(!room||room.status==='archived')throw Error('Unavailable')
  const existing=await existingUpload(ctx,a,user._id);if(existing)return existing
  const t=await ctx.db.query('documentUploadTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  if(!t||!roomCredentialOpen(room,t)||t.authorId!==user._id||!matchesTicket(t,a)||t.state!=='stored'||!t.storageId||t.expiresAt<=Date.now())throw Error('Unavailable')
  const id=await registerUpload(ctx,{...a,storageId:t.storageId},user._id)
  await ctx.db.delete(t._id);return id
 }})
export const purgeUploadTickets=internalMutation({
 args:{},returns:v.number(),handler:async ctx=>{
  const expired=await ctx.db.query('documentUploadTickets').withIndex('by_expiry',q=>q.lt('expiresAt',Date.now())).take(20)
  // Only temporary, unregistered chunk objects are deleted. Final PDFs remain audit-only.
  for(const t of expired){await clearUploadParts(ctx,t);await ctx.db.delete(t._id)}
  return expired.length
 }})
export const adminPublish=mutation({args:{roomId:v.id('rooms'),documentId:v.id('documents')},handler:async(ctx,a):Promise<{ok:boolean}>=>{
 const {user}=await admin(ctx,a.roomId,'content:review')
 const d=await ctx.db.get(a.documentId);if(!d||d.roomId!==a.roomId||!d.currentVersionId||!(await ctx.db.get(d.currentVersionId))?.storageId)throw Error('Unavailable')
 await ctx.runMutation(internal.documents.publish,{documentId:a.documentId,operatorId:user._id});return {ok:true}
}})
export const adminArchive=mutation({args:{roomId:v.id('rooms'),documentId:v.id('documents')},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'content:review')
 const d=await ctx.db.get(a.documentId)
 if(!d||d.roomId!==a.roomId||d.status!=='published'||!d.currentVersionId)throw Error('Unavailable')
 const version=await ctx.db.get(d.currentVersionId)
 if(!version||version.documentId!==d._id||version.roomId!==a.roomId)throw Error('Unavailable')
 await ctx.db.patch(d._id,{status:'archived'});await ctx.db.patch(version._id,{state:'archived'})
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'document.archived',resourceId:d._id,at:Date.now()});return {ok:true}
}})

export const consumeDelivery=internalMutation({args:{ticket:v.string()},returns:v.union(v.null(),v.object({storageId:v.id('_storage'),sizeBytes:v.number(),sha256:v.string()})),handler:async(ctx,a)=>{
 if(!enabled())return null
 const ticket=await ctx.db.query('documentDeliveryTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
 if(!ticket||ticket.reviewConsumedAt!==undefined)return null
 const room=await ctx.db.get(ticket.roomId)
 if(ticket.expiresAt<=Date.now()||!roomCredentialOpen(room,ticket)){await ctx.db.delete(ticket._id);return null}
 if(ticket.reviewSessionId===undefined)await ctx.db.delete(ticket._id)
 if(ticket.reviewSessionId!==undefined){
  // Keep the spent ticket briefly for server-side integrity confirmation; never serve it again.
  await ctx.db.patch(ticket._id,{reviewConsumedAt:Date.now()})
  if(!reviewEnabled()||ticket.download)return null
  const membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',ticket.authUserId).eq('roomId',ticket.roomId)).unique()
  if(!hasAdminCapability(membership,ticket.authUserId,ticket.roomId,'content:review'))return null
  try{await requireMfaForSession(ctx,ticket.authUserId,ticket.reviewSessionId)}catch{return null}
  const version=await draftVersionFor(ctx,ticket.roomId,ticket.documentId)
  if(!version?.storageId||version._id!==ticket.versionId)return null
  const meta=await ctx.db.system.get(version.storageId)
  if(!meta||meta.size!==version.sizeBytes||!storageShaMatches(meta.sha256,version.sha256)||meta.contentType!=='application/pdf')return null
  return {storageId:version.storageId,sizeBytes:version.sizeBytes,sha256:version.sha256}
 }
 // Legacy investor tickets deliberately fail closed; they were never bound to a session.
 if(!ticket.investorSessionId||!await hasLiveVerifiedSession(ctx,ticket.authUserId,ticket.investorSessionId))return null
 const grants=await grantsFor(ctx,ticket.authUserId,ticket.roomId),nda=await acceptance(ctx,ticket.authUserId,ticket.roomId,room.ndaVersion),now=Date.now()
 if(!permits(ticket.authUserId,room,grants,now,'room:read',undefined,nda)||!permits(ticket.authUserId,room,grants,now,'document:read',ticket.documentId,nda)||ticket.download&&!permits(ticket.authUserId,room,grants,now,'document:download',ticket.documentId,nda))return null
 const result=await versionFor(ctx,ticket.documentId,ticket.roomId)
 if(!result?.version.storageId||result.version._id!==ticket.versionId)return null
 const meta=await ctx.db.system.get(result.version.storageId)
 if(!meta||meta.size!==result.version.sizeBytes||!storageShaMatches(meta.sha256,result.version.sha256)||meta.contentType!=='application/pdf')return null
 return {storageId:result.version.storageId,sizeBytes:result.version.sizeBytes,sha256:result.version.sha256}
}})
/** App-server only: confirms the exact bytes passed SHA-256 verification before responding. */
export const completeReviewDelivery=mutation({
 args:{ticket:v.string(),deliverySecret:v.string(),sha256:v.string()},
 returns:v.boolean(),
 handler:async(ctx,a)=>{
  const secret=process.env.ADC_DOCUMENT_DELIVERY_SECRET
  if(!reviewEnabled()||!secret||secret.length<32||a.deliverySecret!==secret||!/^[a-f0-9]{64}$/.test(a.ticket))return false
  const ticket=await ctx.db.query('documentDeliveryTickets').withIndex('by_ticket',q=>q.eq('ticket',a.ticket)).unique()
  const now=Date.now()
  if(!ticket||!ticket.reviewSessionId||ticket.download||ticket.reviewConsumedAt===undefined||ticket.reviewCompletedAt!==undefined||ticket.expiresAt<=now||!roomCredentialOpen(await ctx.db.get(ticket.roomId),ticket))return false
  const {user}=await admin(ctx,ticket.roomId,'content:review')
  const identity=await ctx.auth.getUserIdentity()
  if(user._id!==ticket.authUserId||identity?.sessionId!==ticket.reviewSessionId)return false
  const version=await draftVersionFor(ctx,ticket.roomId,ticket.documentId)
  if(!version||version._id!==ticket.versionId||version.sha256!==a.sha256)return false
  await ctx.db.patch(ticket._id,{reviewCompletedAt:now,expiresAt:now+REVIEW_RECEIPT_MS})
  await ctx.db.insert('auditLogs',{actorId:user._id,event:'document.review_delivery_verified',resourceId:version._id,at:now})
  return true
 }
})
export const purgeTickets=internalMutation({args:{},handler:async ctx=>{
 const expired=await ctx.db.query('documentDeliveryTickets').withIndex('by_expiry',q=>q.lt('expiresAt',Date.now())).take(200)
 for(const t of expired)await ctx.db.delete(t._id)
 return expired.length
}})

/** Recette-only manual review in place of an antivirus. A reviewer other than the uploader attests the exact SHA-256 they opened. */
export const attestManualReview=mutation({args:{roomId:v.id('rooms'),documentId:v.id('documents'),sha256:v.string(),verdict:v.union(v.literal('clean'),v.literal('rejected'))},returns:v.object({ok:v.boolean()}),handler:async(ctx,a)=>{
 if(process.env.ADC_MANUAL_SCAN_ALLOWED!=='true')throw new Error('Manual review disabled')
 const {user}=await admin(ctx,a.roomId,'content:review')
 const d=await ctx.db.get(a.documentId);if(!d||d.roomId!==a.roomId||d.status!=='draft'||!d.currentVersionId)throw new Error('Unavailable')
 const version=await ctx.db.get(d.currentVersionId)
 if(!version||version.documentId!==d._id||version.state!=='draft'||version.scanStatus!=='pending')throw new Error('Invalid scan transition')
 if(version.authorId===user._id)throw new Error('Separate reviewer required')
 if(version.sha256!==a.sha256||version.roomId!==a.roomId)throw new Error('Fingerprint mismatch')
 // Rejection may be precautionary; a positive attestation requires a recent verified delivery.
 if(a.verdict==='clean'){
  if(!reviewEnabled())throw new Error('Review delivery disabled')
  const identity=await ctx.auth.getUserIdentity(),sessionId=typeof identity?.sessionId==='string'?identity.sessionId:null
  if(!sessionId)throw new Error('Verified review delivery required')
  const now=Date.now()
  const receipt=await ctx.db.query('documentDeliveryTickets').withIndex('by_review_receipt',q=>q.eq('versionId',version._id).eq('authUserId',user._id).eq('reviewSessionId',sessionId).gt('reviewCompletedAt',now-REVIEW_RECEIPT_MS)).order('desc').first()
  if(!receipt||!roomCredentialOpen(await ctx.db.get(a.roomId),receipt)||receipt.documentId!==d._id||receipt.reviewConsumedAt===undefined||receipt.expiresAt<=now)throw new Error('Verified review delivery required')
  await ctx.db.delete(receipt._id)
 }
 await ctx.db.patch(version._id,{scanStatus:a.verdict,scanMethod:'manual',scanBy:user._id,scanAt:Date.now()})
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'document.manual_review_'+a.verdict,resourceId:version._id,at:Date.now()})
 return {ok:true}
}})

/** A relative authenticated app route, never a Convex storage URL. */
export const reviewUrl=query({args:{roomId:v.id('rooms'),documentId:v.id('documents')},returns:v.union(v.null(),v.string()),handler:async(ctx,a)=>{
 if(!reviewEnabled())return null
 await admin(ctx,a.roomId,'content:review')
 if(!await draftVersionFor(ctx,a.roomId,a.documentId))return null
 return '/api/documents/file?review=1&roomId='+encodeURIComponent(a.roomId)+'&documentId='+encodeURIComponent(a.documentId)
}})

// Operator-only, read-only inventory. A candidate is NOT permission to delete.
// Pin asOf across pages; the grace period protects recent in-flight uploads.
const STORAGE_AUDIT_PAGE=50
const STORAGE_AUDIT_GRACE_MS=24*60*60*1000
export const auditStorage=internalQuery({
 args:{cursor:v.union(v.null(),v.string()),asOf:v.number()},
 returns:v.object({cursor:v.string(),done:v.boolean(),scanned:v.number(),referenced:v.number(),recent:v.number(),other:v.number(),candidateBytes:v.number(),candidates:v.array(v.object({storageId:v.id('_storage'),createdAt:v.number(),sizeBytes:v.number()}))}),
 handler:async(ctx,a)=>{
  if(!Number.isSafeInteger(a.asOf)||a.asOf<STORAGE_AUDIT_GRACE_MS)throw Error('Invalid audit timestamp')
  const page=await ctx.db.system.query('_storage').paginate({cursor:a.cursor,numItems:STORAGE_AUDIT_PAGE})
  const result={cursor:page.continueCursor,done:page.isDone,scanned:page.page.length,referenced:0,recent:0,other:0,candidateBytes:0,candidates:[] as {storageId:Id<'_storage'>;createdAt:number;sizeBytes:number}[]}
  for(const object of page.page){
   // Protect all document versions, including archived, rejected and superseded versions.
   if(await ctx.db.query('documentVersions').withIndex('by_storage',q=>q.eq('storageId',object._id)).first()){result.referenced++;continue}
   if(object.contentType!=='application/pdf'){result.other++;continue}
   if(object._creationTime>=a.asOf-STORAGE_AUDIT_GRACE_MS){result.recent++;continue}
   result.candidates.push({storageId:object._id,createdAt:object._creationTime,sizeBytes:object.size})
   result.candidateBytes+=object.size
  }
  return result
 }
})


// Reverse inventory: verify every version (including archived/rejected) and every current pointer.
// Internal only, one bounded page per invocation, no URLs, bytes, titles or digests.
const integrityIssue=v.union(v.literal('missing_room'),v.literal('missing_document'),v.literal('wrong_room'),v.literal('missing_storage'),v.literal('invalid_size'),v.literal('size_mismatch'),v.literal('mime_mismatch'),v.literal('digest_mismatch'),v.literal('missing_current_version'),v.literal('wrong_document'),v.literal('state_mismatch'))
type IntegrityIssue='missing_room'|'missing_document'|'wrong_room'|'missing_storage'|'invalid_size'|'size_mismatch'|'mime_mismatch'|'digest_mismatch'|'missing_current_version'|'wrong_document'|'state_mismatch'
export const auditIntegrity=internalQuery({
 args:{scope:v.union(v.literal('versions'),v.literal('documents')),cursor:v.union(v.null(),v.string())},
 returns:v.object({scope:v.union(v.literal('versions'),v.literal('documents')),cursor:v.string(),done:v.boolean(),scanned:v.number(),healthy:v.number(),issues:v.array(v.object({id:v.string(),codes:v.array(integrityIssue)}))}),
 handler:async(ctx,a)=>{
  const issues:{id:string;codes:IntegrityIssue[]}[]=[]
  if(a.scope==='versions'){
   const page=await ctx.db.query('documentVersions').paginate({cursor:a.cursor,numItems:STORAGE_AUDIT_PAGE})
   for(const version of page.page){
    const codes:IntegrityIssue[]=[]
    const [room,document,metadata]=await Promise.all([ctx.db.get(version.roomId),ctx.db.get(version.documentId),ctx.db.system.get(version.storageId)])
    if(!room)codes.push('missing_room')
    if(!document)codes.push('missing_document')
    else if(document.roomId!==version.roomId)codes.push('wrong_room')
    if(!Number.isSafeInteger(version.sizeBytes)||version.sizeBytes<5||version.sizeBytes>maxSize)codes.push('invalid_size')
    if(!metadata)codes.push('missing_storage')
    else{
     if(metadata.size!==version.sizeBytes)codes.push('size_mismatch')
     if(metadata.contentType!=='application/pdf'||version.mime!=='application/pdf')codes.push('mime_mismatch')
     if(!storageShaMatches(metadata.sha256,version.sha256))codes.push('digest_mismatch')
    }
    if(codes.length)issues.push({id:version._id,codes})
   }
   return {scope:a.scope,cursor:page.continueCursor,done:page.isDone,scanned:page.page.length,healthy:page.page.length-issues.length,issues}
  }
  const page=await ctx.db.query('documents').paginate({cursor:a.cursor,numItems:STORAGE_AUDIT_PAGE})
  for(const document of page.page){
   const codes:IntegrityIssue[]=[]
   const room=await ctx.db.get(document.roomId)
   if(!room)codes.push('missing_room')
   const version=document.currentVersionId?await ctx.db.get(document.currentVersionId):null
   if(!version)codes.push('missing_current_version')
   else{
    if(version.documentId!==document._id)codes.push('wrong_document')
    if(version.roomId!==document.roomId)codes.push('wrong_room')
    if(version.state!==document.status)codes.push('state_mismatch')
   }
   if(codes.length)issues.push({id:document._id,codes})
  }
  return {scope:a.scope,cursor:page.continueCursor,done:page.isDone,scanned:page.page.length,healthy:page.page.length-issues.length,issues}
 }
})
