// Isolated staging UI only. Explicit memberships, no auto-enrollment, MFA still required for production.
import { query,mutation,internalMutation } from './_generated/server'
import type { QueryCtx,MutationCtx } from './_generated/server'
import type { Id,Doc } from './_generated/dataModel'
import { internal } from './_generated/api'
import { authComponent } from './auth'
import { hasAdminCapability,isAdminRoomOpen,cancelRoomInvites } from './lib/adminPolicy'
import type { AdminCapability } from './lib/adminPolicy'
import { v } from 'convex/values'
import { requireMfa } from './mfa'
import { imagesFor,imageIdsIn } from './media'
import { currentPublication } from './lib/roomPolicy'
import { parseBlocks } from '../src/features/blocks/schema'
import { z } from 'zod'
import { MAX_UPLOAD,pdfCategories } from '../src/features/documents/uploadRules'
const cap=v.union(v.literal('investors:read'),v.literal('access:manage'),v.literal('content:edit'),v.literal('content:review'),v.literal('finance:edit'),v.literal('finance:review'),v.literal('crm:read'),v.literal('crm:edit'),v.literal('qa:read'),v.literal('qa:reply'),v.literal('analytics:read'),v.literal('technical:read'))
function enabled(){return process.env.ADC_STAGING_ADMIN_UI==='true'&&process.env.ADC_STAGING_CMS==='true'}
export async function admin(ctx:QueryCtx|MutationCtx,roomId:Id<'rooms'>,capability?:AdminCapability){
 if(!enabled())throw new Error('Unavailable')
 const user=await authComponent.safeGetAuthUser(ctx)
 if(!user?.emailVerified)throw new Error('Unauthorized')
 const membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',user._id).eq('roomId',roomId)).unique()
 if(!isAdminRoomOpen(await ctx.db.get(roomId))||!hasAdminCapability(membership,user._id,roomId,capability))throw new Error('Unauthorized')
 await requireMfa(ctx,user._id)
 return {user,membership:membership!}
}
/** Lightweight read-only heartbeat. The same room membership and session-bound MFA gate
 * is enforced as for every privileged operation. No renewal or confidential records. */
export const sessionCheck=query({args:{roomId:v.id('rooms'),nonce:v.optional(v.number())},returns:v.object({capabilities:v.array(cap)}),handler:async(ctx,a)=>{
 const {membership}=await admin(ctx,a.roomId)
 return {capabilities:membership.capabilities}
}})
export const provision=internalMutation({args:{roomId:v.id('rooms'),authUserId:v.string(),capabilities:v.array(cap)},handler:async(ctx,a)=>{
 if(!enabled()||!isAdminRoomOpen(await ctx.db.get(a.roomId))||!a.authUserId.trim()||!a.capabilities.length)throw new Error('Unavailable')
 const prior=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',a.authUserId).eq('roomId',a.roomId)).unique()
 if(prior)await ctx.db.patch(prior._id,{capabilities:[...new Set(a.capabilities)],revokedAt:undefined})
 else await ctx.db.insert('stagingAdminMemberships',{...a,capabilities:[...new Set(a.capabilities)]})
 await ctx.db.insert('auditLogs',{actorId:'staging-cli',event:'staging.admin.provisioned',resourceId:a.roomId,at:Date.now()})
}})
export const revokeMembership=internalMutation({args:{roomId:v.id('rooms'),authUserId:v.string()},handler:async(ctx,a)=>{
 if(!enabled())throw new Error('Unavailable')
 const prior=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',a.authUserId).eq('roomId',a.roomId)).unique()
 if(prior){const target=await authComponent.getAnyUserById(ctx,a.authUserId);if(target?.email)await cancelRoomInvites(ctx,target.email,a.roomId,'staging-cli');await ctx.db.patch(prior._id,{revokedAt:Date.now()});await ctx.db.insert('auditLogs',{actorId:'staging-cli',event:'staging.admin.revoked',resourceId:a.roomId,at:Date.now()})}
}})
export const assignApplicant=internalMutation({args:{roomId:v.id('rooms'),profileId:v.id('investorProfiles')},handler:async(ctx,a)=>{
 if(!enabled()||!await ctx.db.get(a.roomId)||!await ctx.db.get(a.profileId))throw new Error('Unavailable')
 const existing=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',a.profileId)).unique()
 if(!existing){await ctx.db.insert('roomApplicants',a);await ctx.db.insert('auditLogs',{actorId:'staging-cli',event:'staging.applicant.assigned',resourceId:a.roomId,at:Date.now()})}
}})
export async function readRooms(ctx:QueryCtx){
 if(!enabled())return null
 const user=await authComponent.safeGetAuthUser(ctx)
 if(!user?.emailVerified)return null
 const memberships=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',user._id)).take(101)
 if(memberships.length>100)throw new Error('Access review required')
 const rooms=[]
 for(const m of memberships){if(!hasAdminCapability(m,user._id,m.roomId))continue;const room=await ctx.db.get(m.roomId);if(isAdminRoomOpen(room))rooms.push({id:room._id,name:room.name,status:room.status})}
 return rooms.length?{name:user.name,rooms}:null
}
export const rooms=query({args:{},handler:readRooms})
async function adminDocumentItem(ctx:QueryCtx,document:Doc<'documents'>,userId:string){
 const version=document.currentVersionId?await ctx.db.get(document.currentVersionId):null
 return {id:document._id,titleFr:document.titleFr,titleEn:document.titleEn,category:document.category,status:document.status,version:version&&version.roomId===document.roomId&&version.documentId===document._id?{id:version._id,number:version.version,scanStatus:version.scanStatus,scanMethod:version.scanMethod??null,sha256:version.sha256,sizeBytes:version.sizeBytes,own:version.authorId===userId}:null}
}
const documentStatus=v.union(v.literal('draft'),v.literal('published'),v.literal('archived'))
const adminDocumentValidator=v.object({id:v.id('documents'),titleFr:v.string(),titleEn:v.string(),category:v.string(),status:documentStatus,version:v.union(v.null(),v.object({id:v.id('documentVersions'),number:v.number(),scanStatus:v.union(v.literal('pending'),v.literal('clean'),v.literal('rejected')),scanMethod:v.union(v.null(),v.literal('external'),v.literal('manual')),sha256:v.string(),sizeBytes:v.number(),own:v.boolean()}))})
const normalizeTitle=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
/** Private bounded library: category/status via indexes, title matching within each scanned page. */
export const documentPage=query({
 args:{roomId:v.id('rooms'),cursor:v.union(v.null(),v.string()),status:v.optional(documentStatus),category:v.optional(v.string()),search:v.optional(v.string()),ids:v.optional(v.array(v.string())),purpose:v.optional(v.literal('finance'))},
 returns:v.object({items:v.array(adminDocumentValidator),cursor:v.union(v.null(),v.string()),done:v.boolean()}),
 handler:async(ctx,a)=>{
  const {user,membership}=await admin(ctx,a.roomId)
  const financial=a.purpose==='finance'
  if(financial?!membership.capabilities.some(c=>c==='finance:edit'||c==='finance:review'):!membership.capabilities.some(c=>c==='content:edit'||c==='content:review'||c==='access:manage'))throw Error('Unauthorized')
  if(financial&&a.status!==undefined&&a.status!=='published')throw Error('Invalid evidence filter')
  const project=async(d:Doc<'documents'>)=>{
   if(financial){
    if(d.status!=='published'||!d.currentVersionId)return null
    const version=await ctx.db.get(d.currentVersionId)
    if(!version||version.roomId!==a.roomId||version.documentId!==d._id||version.state!=='published'||version.scanStatus!=='clean')return null
   }
   return adminDocumentItem(ctx,d,user._id)
  }
  if(a.category!==undefined&&!(pdfCategories as readonly string[]).includes(a.category)||a.search!==undefined&&a.search.length>180||a.cursor!==null&&a.cursor.length>8192)throw Error('Invalid filters')
  if(a.ids!==undefined){
   if(a.ids.length>50||a.ids.some(id=>id.length>64)||a.cursor!==null||a.status!==undefined||a.category!==undefined||a.search!==undefined)throw Error('Invalid reference lookup')
   const rows=await Promise.all([...new Set(a.ids)].map(async raw=>{const id=ctx.db.normalizeId('documents',raw);return id?await ctx.db.get(id):null}))
   const items=(await Promise.all(rows.filter((d):d is Doc<'documents'>=>d!==null&&d.roomId===a.roomId).map(project))).filter(item=>item!==null)
   return {items,cursor:null,done:true}
  }
  const status=financial?'published':a.status,category=a.category
  const q=status&&category?ctx.db.query('documents').withIndex('by_room_status_category',q=>q.eq('roomId',a.roomId).eq('status',status).eq('category',category)):
   status?ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',a.roomId).eq('status',status)):
   category?ctx.db.query('documents').withIndex('by_room_category',q=>q.eq('roomId',a.roomId).eq('category',category)):
   ctx.db.query('documents').withIndex('by_room',q=>q.eq('roomId',a.roomId))
  const page=await q.order('desc').paginate({cursor:a.cursor,numItems:25})
  const needle=normalizeTitle(a.search??'')
  const items=(await Promise.all(page.page.filter(d=>!needle||normalizeTitle(d.titleFr).includes(needle)||normalizeTitle(d.titleEn).includes(needle)).map(project))).filter(item=>item!==null)
  return {items,cursor:page.isDone?null:page.continueCursor,done:page.isDone}
 }
})

const applicantGrant=v.object({id:v.id('accessGrants'),capability:v.string(),resourceId:v.union(v.string(),v.null()),effect:v.union(v.literal('allow'),v.literal('deny')),startsAt:v.union(v.number(),v.null()),expiresAt:v.union(v.number(),v.null()),revokedAt:v.union(v.number(),v.null())})
const applicantItem=v.object({id:v.id('investorProfiles'),name:v.string(),email:v.string(),organization:v.string(),grants:v.array(applicantGrant),grantsUnavailable:v.boolean()})
async function applicantItems(ctx:QueryCtx,roomId:Id<'rooms'>,links:Doc<'roomApplicants'>[],canManage:boolean,search=''){
 const items=[]
 for(const link of links){
  if(link.roomId!==roomId)continue
  const p=await ctx.db.get(link.profileId)
  if(!p||search&&!normalizeTitle(p.name+' '+p.email+' '+(p.organization??'')).includes(search))continue
  const grants=canManage?await ctx.db.query('accessGrants').withIndex('by_user_room',q=>q.eq('authUserId',p.authUserId).eq('roomId',roomId)).take(201):[]
  const grantsUnavailable=!canManage||grants.length>200
  items.push({id:p._id,name:p.name,email:p.email,organization:p.organization??'',grantsUnavailable,grants:grantsUnavailable?[]:grants.map(g=>({id:g._id,capability:g.capability,resourceId:g.resourceId??null,effect:g.effect,startsAt:g.startsAt??null,expiresAt:g.expiresAt??null,revokedAt:g.revokedAt??null}))})
 }
 return items
}
export const applicantPage=query({
 args:{roomId:v.id('rooms'),cursor:v.union(v.string(),v.null()),search:v.optional(v.string())},
 returns:v.object({items:v.array(applicantItem),cursor:v.union(v.string(),v.null()),done:v.boolean()}),
 handler:async(ctx,a)=>{
  const {membership}=await admin(ctx,a.roomId)
  if(!membership.capabilities.includes('investors:read')&&!membership.capabilities.includes('access:manage'))throw Error('Unauthorized')
  if(a.cursor!==null&&(!a.cursor||a.cursor.length>8192)||a.search!==undefined&&a.search.length>180)throw Error('Invalid filters')
  const page=await ctx.db.query('roomApplicants').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').paginate({cursor:a.cursor,numItems:25})
  return {items:await applicantItems(ctx,a.roomId,page.page,membership.capabilities.includes('access:manage'),normalizeTitle(a.search??'')),cursor:page.isDone?null:page.continueCursor,done:page.isDone}
 }
})
export async function readDashboard(ctx:QueryCtx,a:{roomId:Id<'rooms'>},actor:Awaited<ReturnType<typeof admin>>){
 const {user,membership}=actor
 const room=await ctx.db.get(a.roomId)
 if(!room)throw new Error('Unavailable')
 const capabilities=membership.capabilities
 const canList=capabilities.includes('investors:read')||capabilities.includes('access:manage')
 const links=canList?await ctx.db.query('roomApplicants').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(26):[]
 const applicants=await applicantItems(ctx,a.roomId,links.slice(0,25),capabilities.includes('access:manage'))
 const applicantsTruncated=links.length>25
 const reviewers:{id:string;name:string;self:boolean}[]=[]
 if(capabilities.includes('content:edit')||capabilities.includes('content:review')){
  const members=await ctx.db.query('stagingAdminMemberships').withIndex('by_room',q=>q.eq('roomId',a.roomId)).take(101)
  if(members.length<=100)for(const m of members){if(!hasAdminCapability(m,m.authUserId,a.roomId,'content:review'))continue;const u=await authComponent.getAnyUserById(ctx,m.authUserId).catch(()=>null);if(!u?.emailVerified)continue;reviewers.push({id:m._id,name:u.name?.trim()||'Relecteur '+(reviewers.length+1),self:m.authUserId===user._id})}
 }
 const sections=[]
 if(capabilities.includes('content:edit')||capabilities.includes('content:review')||capabilities.includes('access:manage')||capabilities.includes('finance:edit')||capabilities.includes('finance:review')){
  const rows=await ctx.db.query('sections').withIndex('by_room',q=>q.eq('roomId',a.roomId)).take(101)
  if(rows.length>100)throw new Error('Pagination required')
  for(const section of rows){
   const version=section.latestVersionId?await ctx.db.get(section.latestVersionId):null
   const canEdit=capabilities.includes('content:edit')||capabilities.includes('content:review')
   const live=canEdit&&section.publishedVersionId?await ctx.db.get(section.publishedVersionId):null
   sections.push({id:section._id,slug:section.slug,category:section.category,order:section.order,published:!!section.publishedVersionId,publishedNumber:live?.sectionId===section._id?live.version:null,latest:canEdit&&version&&version.roomId===a.roomId&&version.sectionId===section._id?{id:version._id,number:version.version,state:version.state,titleFr:version.titleFr,titleEn:version.titleEn,bodyFr:version.bodyFr,bodyEn:version.bodyEn,blocksFr:version.blocksFr??null,blocksEn:version.blocksEn??null,source:version.source,reviewNote:version.reviewNote??null,assignedReviewerMembershipId:version.assignedReviewerMembershipId??null,own:version.authorId===user._id,scheduledAt:version.scheduledAt??null,scheduleStatus:version.scheduleStatus??null}:null})
  }
 }
 const documents=[]
 let documentsTruncated=false
 if(capabilities.includes('content:edit')||capabilities.includes('content:review')||capabilities.includes('access:manage')||capabilities.includes('finance:edit')||capabilities.includes('finance:review')){
  const rows=await ctx.db.query('documents').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(101)
  documentsTruncated=rows.length>100
  for(const document of rows.slice(0,100))documents.push(await adminDocumentItem(ctx,document,user._id))
 }
 const images=await imagesFor(ctx,room._id,sections.flatMap(s=>s.latest?[...imageIdsIn(s.latest.blocksFr),...imageIdsIn(s.latest.blocksEn)]:[]))
 return {room:{id:room._id,name:room.name,description:room.description??'',status:room.status},capabilities,applicants,applicantsTruncated,sections,documents,documentsTruncated,images,reviewers}
}
// Administrative read-only preview. Never impersonates a real investor or grants access.
const previewDocumentItem=v.object({id:v.id('documents'),titleFr:v.string(),titleEn:v.string(),category:v.string(),version:v.number(),sizeBytes:v.number(),download:v.literal(false)})
async function previewDocuments(ctx:QueryCtx,roomId:Id<'rooms'>,docs:Doc<'documents'>[]){
 const documents=[]
 for(const d of docs){
  if(d.roomId!==roomId||d.status!=='published'||!d.currentVersionId)continue
  const version=await ctx.db.get(d.currentVersionId)
  if(!version||version.roomId!==roomId||version.documentId!==d._id||version.state!=='published'||version.scanStatus!=='clean'||version.mime!=='application/pdf'||!version.storageId||!Number.isSafeInteger(version.sizeBytes)||version.sizeBytes<=0||version.sizeBytes>MAX_UPLOAD)continue
  documents.push({id:d._id,titleFr:d.titleFr,titleEn:d.titleEn,category:d.category,version:version.version,sizeBytes:version.sizeBytes,download:false as const})
 }
 return documents
}
async function previewPage(ctx:QueryCtx,roomId:Id<'rooms'>,cursor:string|null){
 if(cursor!==null&&(!cursor||cursor.length>8192))throw Error('Invalid cursor')
 const page=await ctx.db.query('documents').withIndex('by_room_status',q=>q.eq('roomId',roomId).eq('status','published')).paginate({cursor,numItems:25})
 return {items:await previewDocuments(ctx,roomId,page.page),cursor:page.isDone?null:page.continueCursor,done:page.isDone}
}
async function requirePreview(ctx:QueryCtx,roomId:Id<'rooms'>){
 const {membership}=await admin(ctx,roomId)
 if(!membership.capabilities.includes('content:edit')&&!membership.capabilities.includes('content:review'))throw Error('Unauthorized')
 const room=await ctx.db.get(roomId)
 if(!room||room.status==='archived')throw Error('Unavailable')
}
export const publishedPreviewPage=query({
 args:{roomId:v.id('rooms'),cursor:v.union(v.null(),v.string())},
 returns:v.object({items:v.array(previewDocumentItem),cursor:v.union(v.null(),v.string()),done:v.boolean()}),
 handler:async(ctx,a)=>{await requirePreview(ctx,a.roomId);return await previewPage(ctx,a.roomId,a.cursor)}
})
export const publishedPreviewRefs=query({
 args:{roomId:v.id('rooms'),documentIds:v.array(v.string())},
 returns:v.array(previewDocumentItem),
 handler:async(ctx,a)=>{
  await requirePreview(ctx,a.roomId)
  if(a.documentIds.length>100||a.documentIds.some(id=>id.length>128))throw Error('Too many document references')
  const ids=[...new Set(a.documentIds.map(raw=>ctx.db.normalizeId('documents',raw)).filter((id):id is Id<'documents'>=>id!==null))]
  const rows=await Promise.all(ids.map(id=>ctx.db.get(id)))
  return await previewDocuments(ctx,a.roomId,rows.filter((d):d is Doc<'documents'>=>d!==null&&d.roomId===a.roomId))
 }
})
export async function readPublishedPreview(ctx:QueryCtx,roomId:Id<'rooms'>){
 const room=await ctx.db.get(roomId)
 if(!room||room.status==='archived')return null
 const rows=await ctx.db.query('sections').withIndex('by_room',q=>q.eq('roomId',roomId)).take(101)
 if(rows.length>100)throw Error('Pagination required')
 const sections=[]
 for(const section of rows){
  const version=section.publishedVersionId?await ctx.db.get(section.publishedVersionId):null
  const projection=currentPublication(section,version)
  if(projection&&version)sections.push({...projection,versionId:version._id,slug:section.slug,category:section.category,order:section.order})
 }
 const images=await imagesFor(ctx,roomId,sections.flatMap(s=>[...imageIdsIn(s.blocksFr),...imageIdsIn(s.blocksEn)]))
 const page=await previewPage(ctx,roomId,null)
 const selected={id:room._id,name:room.name}
 return {name:'ADC',rooms:[selected],room:selected,nda:null,sections:sections.sort((a,b)=>a.order-b.order),images,documents:page.items,documentPage:{cursor:page.cursor,done:page.done}}
}
export const publishedPreview=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>{
 await requirePreview(ctx,a.roomId)
 return readPublishedPreview(ctx,a.roomId)
}})
export const dashboard=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>readDashboard(ctx,a,await admin(ctx,a.roomId))})
export const grant=mutation({args:{roomId:v.id('rooms'),profileId:v.id('investorProfiles'),capability:v.union(v.literal('room:read'),v.literal('section:read')),sectionId:v.optional(v.id('sections')),effect:v.union(v.literal('allow'),v.literal('deny')),expiresAt:v.optional(v.number())},handler:async(ctx,a):Promise<Id<'accessGrants'>>=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 const applicant=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',a.profileId)).unique()
 const profile=applicant?await ctx.db.get(applicant.profileId):null
 if(!profile)throw new Error('Unavailable')
 if(a.capability==='section:read'&&!a.sectionId)throw new Error('Specific section required')
 if(a.sectionId){const section=await ctx.db.get(a.sectionId);if(!section||section.roomId!==a.roomId)throw new Error('Invalid scope')}
 return await ctx.runMutation(internal.stagingCms.grant,{roomId:a.roomId,authUserId:profile.authUserId,capability:a.capability,sectionId:a.sectionId,effect:a.effect,expiresAt:a.expiresAt,operatorId:user._id})
}})
export const revoke=mutation({args:{roomId:v.id('rooms'),grantId:v.id('accessGrants')},handler:async(ctx,a):Promise<{ok:boolean}>=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 const grant=await ctx.db.get(a.grantId)
 if(!grant||grant.roomId!==a.roomId)throw new Error('Unavailable')
 await ctx.runMutation(internal.stagingCms.revoke,{grantId:a.grantId,operatorId:user._id});return {ok:true}
}})
export const draft=mutation({args:{roomId:v.id('rooms'),slug:v.string(),category:v.string(),order:v.number(),titleFr:v.string(),titleEn:v.string(),bodyFr:v.string(),bodyEn:v.string(),blocksFr:v.optional(v.string()),blocksEn:v.optional(v.string()),source:v.string(),expectedVersionId:v.union(v.id('sectionVersions'),v.null())},handler:async(ctx,a):Promise<Id<'sectionVersions'>>=>{
 const {user}=await admin(ctx,a.roomId,'content:edit')
 return await ctx.runMutation(internal.stagingCms.draft,{...a,operatorId:user._id})
}})
const versionSummary=v.object({id:v.id('sectionVersions'),number:v.number(),state:v.string(),titleFr:v.string(),createdAt:v.number(),publishedAt:v.union(v.number(),v.null()),live:v.boolean(),latest:v.boolean(),restoredFromVersionId:v.union(v.id('sectionVersions'),v.null())})
const versionContent=v.object({id:v.id('sectionVersions'),number:v.number(),titleFr:v.string(),titleEn:v.string(),bodyFr:v.string(),bodyEn:v.string(),blocksFr:v.union(v.string(),v.null()),blocksEn:v.union(v.string(),v.null()),source:v.string(),reviewNote:v.union(v.string(),v.null())})
export async function readSectionHistory(ctx:QueryCtx,a:{roomId:Id<'rooms'>;sectionId:Id<'sections'>;before?:number;versionId?:Id<'sectionVersions'>}){
 const section=await ctx.db.get(a.sectionId)
 if(!section||section.roomId!==a.roomId)throw Error('Unavailable')
 if(a.before!==undefined&&(!Number.isSafeInteger(a.before)||a.before<1))throw Error('Invalid cursor')
 const rows=await ctx.db.query('sectionVersions').withIndex('by_section_version',q=>a.before===undefined?q.eq('sectionId',section._id):q.eq('sectionId',section._id).lt('version',a.before)).order('desc').take(9)
 if(rows.some(row=>row.roomId!==a.roomId||row.sectionId!==section._id))throw Error('Unavailable')
 const items=rows.slice(0,8).map(row=>({id:row._id,number:row.version,state:row.state,titleFr:row.titleFr,createdAt:row.createdAt,publishedAt:row.publishedAt??null,live:row._id===section.publishedVersionId,latest:row._id===section.latestVersionId,restoredFromVersionId:row.restoredFromVersionId??null}))
 const row=a.versionId?await ctx.db.get(a.versionId):null
 if(a.versionId&&(!row||row.roomId!==a.roomId||row.sectionId!==section._id))throw Error('Unavailable')
 return {items,nextBefore:rows.length>8?items[items.length-1].number:null,detail:row?{id:row._id,number:row.version,titleFr:row.titleFr,titleEn:row.titleEn,bodyFr:row.bodyFr,bodyEn:row.bodyEn,blocksFr:row.blocksFr??null,blocksEn:row.blocksEn??null,source:row.source,reviewNote:row.reviewNote??null}:null}
}
export const sectionHistory=query({args:{roomId:v.id('rooms'),sectionId:v.id('sections'),before:v.optional(v.number()),versionId:v.optional(v.id('sectionVersions'))},returns:v.object({items:v.array(versionSummary),nextBefore:v.union(v.number(),v.null()),detail:v.union(versionContent,v.null())}),handler:async(ctx,a)=>{
 const {membership}=await admin(ctx,a.roomId)
 if(!membership.capabilities.includes('content:edit')&&!membership.capabilities.includes('content:review'))throw Error('Unauthorized')
 return readSectionHistory(ctx,a)
}})
export const restoreVersion=mutation({args:{roomId:v.id('rooms'),sectionId:v.id('sections'),versionId:v.id('sectionVersions'),expectedVersionId:v.id('sectionVersions')},returns:v.id('sectionVersions'),handler:async(ctx,a):Promise<Id<'sectionVersions'>>=>{
 const {user}=await admin(ctx,a.roomId,'content:edit')
 return ctx.runMutation(internal.stagingCms.restoreVersion,{...a,operatorId:user._id})
}})
export const transition=mutation({args:{roomId:v.id('rooms'),versionId:v.id('sectionVersions'),action:v.union(v.literal('submit'),v.literal('publish'),v.literal('approve'),v.literal('changes'),v.literal('withdraw'),v.literal('assign'),v.literal('schedule'),v.literal('cancelSchedule')),scheduledAt:v.optional(v.number()),note:v.optional(v.string()),assignedReviewerMembershipId:v.optional(v.union(v.id('stagingAdminMemberships'),v.null()))},handler:async(ctx,a):Promise<{ok:boolean}>=>{
 const {user}=await admin(ctx,a.roomId,a.action==='submit'||a.action==='withdraw'||a.action==='assign'?'content:edit':'content:review')
 const version=await ctx.db.get(a.versionId)
 if(!version||version.roomId!==a.roomId)throw new Error('Unavailable')
 if(a.action==='schedule'||a.action==='cancelSchedule'){
  const section=await ctx.db.get(version.sectionId),room=await ctx.db.get(a.roomId)
  if(!section||section.roomId!==a.roomId||section.latestVersionId!==version._id||version.state!=='approved'||version.authorId===user._id)throw Error('Unavailable')
  const now=Date.now()
  if(a.action==='cancelSchedule'){
   if(version.scheduleStatus!=='pending'||version.scheduledAt!==a.scheduledAt)throw Error('Schedule changed')
   await ctx.db.patch(version._id,{scheduleStatus:'cancelled'})
  }else{
   const at=a.scheduledAt
   if(room?.status!=='published'||version.scheduleStatus==='pending'||!version.reviewerId||version.reviewerId===version.authorId||version.reviewedAt===undefined||at===undefined||!Number.isSafeInteger(at)||at<now+60000||at>now+90*86400000)throw Error('Invalid schedule')
   const reviewer=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',version.reviewerId!).eq('roomId',a.roomId)).unique()
   if(!hasAdminCapability(reviewer,version.reviewerId,a.roomId,'content:review'))throw Error('Reviewer unavailable')
   await ctx.db.patch(version._id,{scheduledAt:at,scheduledBy:user._id,scheduledReviewAt:version.reviewedAt,scheduleStatus:'pending'})
  }
  await ctx.db.insert('auditLogs',{actorId:user._id,event:'staging.section.'+(a.action==='schedule'?'scheduled':'schedule_cancelled'),resourceId:version._id,at:now})
  return {ok:true}
 }
 if((a.action==='submit'||a.action==='assign')&&a.assignedReviewerMembershipId){const candidate=await ctx.db.get(a.assignedReviewerMembershipId);if(!candidate||!hasAdminCapability(candidate,candidate.authUserId,a.roomId,'content:review')||candidate.authUserId===version.authorId)throw Error('Reviewer unavailable');const u=await authComponent.getAnyUserById(ctx,candidate.authUserId).catch(()=>null);if(!u?.emailVerified)throw Error('Reviewer unavailable')}
 if(a.action==='submit')await ctx.runMutation(internal.stagingCms.submit,{versionId:a.versionId,operatorId:user._id,assignedReviewerMembershipId:a.assignedReviewerMembershipId})
 else if(a.action==='assign'){if(a.assignedReviewerMembershipId===undefined)throw Error('Reviewer selection required');await ctx.runMutation(internal.stagingCms.assignReviewer,{versionId:a.versionId,operatorId:user._id,assignedReviewerMembershipId:a.assignedReviewerMembershipId})}
 else if(a.action==='publish')await ctx.runMutation(internal.stagingCms.publish,{versionId:a.versionId,operatorId:user._id})
 else await ctx.runMutation(internal.stagingCms.reviewDecision,{versionId:a.versionId,operatorId:user._id,action:a.action,note:a.note})
 const next=await ctx.db.get(a.versionId)
 if(next&&(a.action==='submit'||a.action==='assign')&&next.assignedReviewerMembershipId&&(a.action==='submit'||next.assignedReviewerMembershipId!==version.assignedReviewerMembershipId)){
  const recipient=await ctx.db.get(next.assignedReviewerMembershipId)
  if(recipient&&hasAdminCapability(recipient,recipient.authUserId,a.roomId,'content:review'))await notifyEditor(ctx,next,recipient.authUserId,'review')
 }else if(next&&(a.action==='approve'||a.action==='changes'||a.action==='publish')){
  const recipient=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',next.authorId).eq('roomId',a.roomId)).unique()
  if(hasAdminCapability(recipient,next.authorId,a.roomId,'content:edit'))await notifyEditor(ctx,next,next.authorId,a.action==='approve'?'approved':a.action==='publish'?'published':'changes')
 }
 return {ok:true}
}})
export const archive=mutation({args:{roomId:v.id('rooms'),sectionId:v.id('sections')},handler:async(ctx,a):Promise<{ok:boolean}>=>{
 const {user}=await admin(ctx,a.roomId,'content:review')
 const section=await ctx.db.get(a.sectionId);if(!section||section.roomId!==a.roomId)throw new Error('Unavailable')
 await ctx.runMutation(internal.stagingCms.archive,{sectionId:a.sectionId,operatorId:user._id});return {ok:true}
}})

export const grantDocument=mutation({args:{roomId:v.id('rooms'),profileId:v.id('investorProfiles'),documentId:v.id('documents'),capability:v.union(v.literal('document:read'),v.literal('document:download')),effect:v.union(v.literal('allow'),v.literal('deny')),expiresAt:v.optional(v.number())},handler:async(ctx,a):Promise<Id<'accessGrants'>>=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 const applicant=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',a.profileId)).unique()
 const profile=applicant?await ctx.db.get(applicant.profileId):null
 if(!profile)throw Error('Unavailable')
 const document=await ctx.db.get(a.documentId)
 if(!document||document.roomId!==a.roomId)throw Error('Unavailable')
 return await ctx.runMutation(internal.documents.grant,{roomId:a.roomId,documentId:a.documentId,authUserId:profile.authUserId,capability:a.capability,effect:a.effect,expiresAt:a.expiresAt,operatorId:user._id})
}})

export const technicalAccess=query({args:{roomId:v.id('rooms'),slug:v.optional(v.string())},handler:async(ctx,a)=>{
 const {membership}=await admin(ctx,a.roomId,'technical:read')
 const canDraft=membership.capabilities.includes('content:edit')
 const section=canDraft&&a.slug?await ctx.db.query('sections').withIndex('by_room_slug',q=>q.eq('roomId',a.roomId).eq('slug',a.slug!)).unique():null
 return {canDraft,expectedVersionId:section?.latestVersionId??null}
}})

// Room lifecycle: identity and MFA are verified by the public wrappers; a creator cannot escalate its source membership.
function roomName(value:string){const name=value.trim();if(!name||name.length>160)throw Error('Invalid room name');return name}
function roomDescription(value:string){const description=value.trim();if(description.length>1000)throw Error('Invalid room description');return description}
export async function createRoomForActor(ctx:MutationCtx,sourceId:Id<'rooms'>,actorId:string,nameInput:string,descriptionInput:string){
 const source=await ctx.db.get(sourceId)
 const membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',actorId).eq('roomId',sourceId)).unique()
 if(!source||source.status==='archived'||!hasAdminCapability(membership,actorId,sourceId,'access:manage')||!hasAdminCapability(membership,actorId,sourceId,'content:review'))throw Error('Unauthorized')
 const name=roomName(nameInput),description=roomDescription(descriptionInput)
 const existing=await ctx.db.query('rooms').withIndex('by_organization',q=>q.eq('organizationId',source.organizationId)).filter(q=>q.eq(q.field('name'),name)).first()
 if(existing)throw Error('Room name already used')
 const roomId=await ctx.db.insert('rooms',{organizationId:source.organizationId,name,description,status:'draft'})
 await ctx.db.insert('stagingAdminMemberships',{authUserId:actorId,roomId,capabilities:[...new Set(membership!.capabilities)]})
 await ctx.db.insert('auditLogs',{actorId,event:'room.created',resourceId:roomId,at:Date.now()})
 return roomId
}
export const createRoom=mutation({args:{roomId:v.id('rooms'),name:v.string(),description:v.string()},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 return createRoomForActor(ctx,a.roomId,user._id,a.name,a.description)
}})
export const updateRoom=mutation({args:{roomId:v.id('rooms'),name:v.string(),description:v.string()},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 const room=await ctx.db.get(a.roomId);if(!room)throw Error('Unavailable')
 const name=roomName(a.name),description=roomDescription(a.description)
 if(name!==room.name){
  const prior=await ctx.db.query('rooms').withIndex('by_organization',q=>q.eq('organizationId',room.organizationId)).filter(q=>q.eq(q.field('name'),name)).first()
  if(prior&&prior._id!==room._id)throw Error('Room name already used')
 }
 await ctx.db.patch(room._id,{name,description})
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'room.settings_updated',resourceId:room._id,at:Date.now()})
 return {id:room._id,name,description,status:room.status}
}})

const recoveryTtl=7*86400000
const recoveryPayload=z.object({titleFr:z.string().max(180),titleEn:z.string().max(180),source:z.string().max(2000),blocksFr:z.string().max(250000),blocksEn:z.string().max(250000)}).strict()
async function recoveryScope(ctx:QueryCtx|MutationCtx,roomId:Id<'rooms'>,sectionId:Id<'sections'>){
 const {user}=await admin(ctx,roomId,'content:edit')
 const section=await ctx.db.get(sectionId),room=await ctx.db.get(roomId)
 if(!section||section.roomId!==roomId||!room||room.status==='archived'||!section.latestVersionId)throw Error('Unavailable')
 const latest=await ctx.db.get(section.latestVersionId)
 if(!latest||latest.roomId!==roomId||latest.sectionId!==sectionId||latest.state==='review'||latest.state==='approved')throw Error('Unavailable')
 const row=await ctx.db.query('editorialRecovery').withIndex('by_author_section',q=>q.eq('authorId',user._id).eq('sectionId',sectionId)).unique()
 if(row&&row.roomId!==roomId)throw Error('Unavailable')
 return {user,latest,row}
}
export const recoveryRead=query({args:{roomId:v.id('rooms'),sectionId:v.id('sections')},handler:async(ctx,a)=>{
 const {row}=await recoveryScope(ctx,a.roomId,a.sectionId)
 return row&&row.expiresAt>Date.now()?{payload:row.payload,updatedAt:row.updatedAt,baseVersionId:row.baseVersionId}:null
}})
export const recoveryWrite=mutation({args:{roomId:v.id('rooms'),sectionId:v.id('sections'),baseVersionId:v.id('sectionVersions'),payload:v.string(),expectedUpdatedAt:v.union(v.number(),v.null())},handler:async(ctx,a)=>{
 const {user,latest,row}=await recoveryScope(ctx,a.roomId,a.sectionId)
 if(latest._id!==a.baseVersionId||a.payload.length>510000)throw Error('Version conflict')
 const now=Date.now(),active=row&&row.expiresAt>now?row:null
 if((active?.updatedAt??null)!==a.expectedUpdatedAt)throw Error('Recovery conflict')
 const input=recoveryPayload.parse(JSON.parse(a.payload))
 const fr=parseBlocks(input.blocksFr),en=parseBlocks(input.blocksEn)
 if(!fr||!en)throw Error('Invalid recovery')
 for(const block of [...fr,...en])if(block.type==='document'&&block.documentId){const id=ctx.db.normalizeId('documents',block.documentId),doc=id?await ctx.db.get(id):null;if(!doc||doc.roomId!==a.roomId)throw Error('Invalid document reference')}
 const updatedAt=Math.max(now,(row?.updatedAt??0)+1)
 const fields={roomId:a.roomId,sectionId:a.sectionId,authorId:user._id,baseVersionId:a.baseVersionId,payload:JSON.stringify({...input,blocksFr:JSON.stringify(fr),blocksEn:JSON.stringify(en)}),updatedAt,expiresAt:now+recoveryTtl}
 if(row)await ctx.db.patch(row._id,fields);else await ctx.db.insert('editorialRecovery',fields)
 return {updatedAt}
}})
export const recoveryDiscard=mutation({args:{roomId:v.id('rooms'),sectionId:v.id('sections'),updatedAt:v.number()},handler:async(ctx,a)=>{
 const {row}=await recoveryScope(ctx,a.roomId,a.sectionId)
 if(!row||row.updatedAt!==a.updatedAt)return false
 await ctx.db.delete(row._id);return true
}})
export const purgeRecovery=internalMutation({args:{},handler:async(ctx)=>{
 const rows=await ctx.db.query('editorialRecovery').withIndex('by_expiry',q=>q.lte('expiresAt',Date.now())).take(100)
 for(const row of rows)await ctx.db.delete(row._id)
 return rows.length
}})

type EditorialNotice=Doc<'editorialNotifications'>
async function notifyEditor(ctx:MutationCtx,version:Doc<'sectionVersions'>,recipientId:string,kind:EditorialNotice['kind']){
 const prior=await ctx.db.query('editorialNotifications').withIndex('by_version_recipient_kind',q=>q.eq('versionId',version._id).eq('recipientId',recipientId).eq('kind',kind)).unique()
 const createdAt=Math.max(Date.now(),(prior?.createdAt??0)+1),fields={roomId:version.roomId,sectionId:version.sectionId,versionId:version._id,recipientId,kind,createdAt,expiresAt:createdAt+30*86400000}
 if(prior)await ctx.db.patch(prior._id,{...fields,readAt:undefined});else await ctx.db.insert('editorialNotifications',fields)
}
async function editorialNoticeActor(ctx:QueryCtx|MutationCtx,roomId:Id<'rooms'>){
 const actor=await admin(ctx,roomId)
 if(!actor.membership.capabilities.some(c=>c==='content:edit'||c==='content:review'))throw Error('Unauthorized')
 const room=await ctx.db.get(roomId)
 if(!room||room.status==='archived')throw Error('Unavailable')
 return actor
}
async function activeNotice(ctx:QueryCtx|MutationCtx,n:EditorialNotice,actor:Awaited<ReturnType<typeof admin>>,roomId:Id<'rooms'>){
 if(n.recipientId!==actor.user._id||n.roomId!==roomId||n.expiresAt<=Date.now())return null
 const section=await ctx.db.get(n.sectionId),version=await ctx.db.get(n.versionId)
 if(!section||!version||section.roomId!==roomId||version.roomId!==roomId||version.sectionId!==section._id||section.latestVersionId!==version._id||version.state!==n.kind)return null
 if(n.kind==='review'){
  if(!actor.membership.capabilities.includes('content:review')||version.assignedReviewerMembershipId!==actor.membership._id||version.authorId===actor.user._id)return null
 }else if(!actor.membership.capabilities.includes('content:edit')||version.authorId!==actor.user._id)return null
 return version
}
export const editorialNotices=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>{
 const actor=await editorialNoticeActor(ctx,a.roomId)
 const rows=await ctx.db.query('editorialNotifications').withIndex('by_recipient_room_date',q=>q.eq('recipientId',actor.user._id).eq('roomId',a.roomId)).order('desc').take(51)
 const items=[]
 for(const n of rows.slice(0,50)){
  const version=await activeNotice(ctx,n,actor,a.roomId);if(!version)continue
  items.push({id:n._id,sectionId:n.sectionId,versionId:n.versionId,kind:n.kind,title:version.titleFr,number:version.version,createdAt:n.createdAt,read:n.readAt!==undefined})
 }
 return {items,limited:rows.length>50}
}})
export const readEditorialNotice=mutation({args:{roomId:v.id('rooms'),noticeId:v.id('editorialNotifications'),createdAt:v.number()},handler:async(ctx,a)=>{
 const actor=await editorialNoticeActor(ctx,a.roomId),notice=await ctx.db.get(a.noticeId)
 if(!notice||notice.createdAt!==a.createdAt||!await activeNotice(ctx,notice,actor,a.roomId))throw Error('Unavailable')
 if(notice.readAt===undefined)await ctx.db.patch(notice._id,{readAt:Date.now()})
 return {ok:true}
}})
export const purgeEditorialNotices=internalMutation({args:{},handler:async(ctx)=>{
 const rows=await ctx.db.query('editorialNotifications').withIndex('by_expiry',q=>q.lte('expiresAt',Date.now())).take(100)
 for(const row of rows)await ctx.db.delete(row._id)
 return rows.length
}})

/** A schedule is a delegation authorized by MFA when created, not a permanent user session.
 * Revalidate current memberships, approval and room at execution; do not act on obsolete versions. */
export const runScheduledPublications=internalMutation({args:{},returns:v.number(),handler:async(ctx)=>{
 if(!enabled())return 0
 const now=Date.now()
 const due=await ctx.db.query('sectionVersions').withIndex('by_schedule_status_at',q=>q.eq('scheduleStatus','pending').lte('scheduledAt',now)).take(10)
 for(const version of due){
  try{await ctx.runMutation(internal.admin.publishScheduledVersion,{versionId:version._id})}catch{
   await ctx.db.patch(version._id,{scheduleStatus:'blocked'})
   await ctx.db.insert('auditLogs',{actorId:'editorial-scheduler',event:'staging.section.schedule_blocked',resourceId:version._id,at:now})
  }
 }
 return due.length
}})
export const publishScheduledVersion=internalMutation({args:{versionId:v.id('sectionVersions')},returns:v.boolean(),handler:async(ctx,a):Promise<boolean>=>{
  if(!enabled())return false
  const version=await ctx.db.get(a.versionId),now=Date.now()
  if(!version||version.scheduleStatus!=='pending'||version.scheduledAt===undefined||version.scheduledAt>now)return false
  const room=await ctx.db.get(version.roomId),section=await ctx.db.get(version.sectionId)
  const actorId=version.scheduledBy,reviewerId=version.reviewerId
  const publisher=actorId?await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',actorId).eq('roomId',version.roomId)).unique():null
  const reviewer=reviewerId?await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',reviewerId).eq('roomId',version.roomId)).unique():null
  const eligible=!!actorId&&!!reviewerId&&actorId!==version.authorId&&reviewerId!==version.authorId&&version.state==='approved'&&version.reviewedAt!==undefined&&version.reviewedAt===version.scheduledReviewAt&&version.scheduledAt!==undefined&&room?.status==='published'&&section?.roomId===version.roomId&&section.latestVersionId===version._id&&hasAdminCapability(publisher,actorId,version.roomId,'content:review')&&hasAdminCapability(reviewer,reviewerId,version.roomId,'content:review')
  const publisherUser=eligible&&actorId?await authComponent.getAnyUserById(ctx,actorId):null
  const reviewerUser=eligible&&reviewerId?await authComponent.getAnyUserById(ctx,reviewerId):null
  // Fail closed on missing user, revoked capability or stale approval.
  if(!eligible||!actorId||!publisherUser?.emailVerified||!reviewerUser?.emailVerified){
   await ctx.db.patch(version._id,{scheduleStatus:'blocked'})
   await ctx.db.insert('auditLogs',{actorId:'editorial-scheduler',event:'staging.section.schedule_blocked',resourceId:version._id,at:now})
   return false
  }
  await ctx.runMutation(internal.stagingCms.publish,{versionId:version._id,operatorId:actorId})
  const next=await ctx.db.get(version._id)
  const author=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',version.authorId).eq('roomId',version.roomId)).unique()
  if(next&&hasAdminCapability(author,version.authorId,version.roomId,'content:edit'))await notifyEditor(ctx,next,version.authorId,'published')
 return true
}})
