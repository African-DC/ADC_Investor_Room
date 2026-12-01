// Trusted Convex operator functions ONLY. Not callable by browsers. No production activation.
import { internalMutation } from './_generated/server'
import { internal } from './_generated/api'
import type { MutationCtx } from './_generated/server'
import type { Doc,Id } from './_generated/dataModel'
import { hasAdminCapability } from './lib/adminPolicy'
import { v } from 'convex/values'
import { parseBlocks,blocksToText } from '../src/features/blocks/schema'
function staging(){if(process.env.ADC_STAGING_CMS!=='true')throw new Error('Staging CMS disabled')}
function text(value:string,max:number){const s=value.trim();if(!s||s.length>max)throw new Error('Invalid content');return s}
const categories=['company','products','investment','finance','traction','team','technology','legal','compliance','documents','updates']
export const createRoom=internalMutation({args:{name:v.string(),organizationId:v.string(),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200)
 const id=await ctx.db.insert('rooms',{name:text(a.name,160),organizationId:text(a.organizationId,160),status:'draft'})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.room.created',resourceId:id,at:Date.now()});return id
}})
export const setRoomStatus=internalMutation({args:{roomId:v.id('rooms'),status:v.union(v.literal('draft'),v.literal('published'),v.literal('archived')),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200);const room=await ctx.db.get(a.roomId);if(!room)throw new Error('Unavailable')
 await ctx.db.patch(room._id,{status:a.status,...(a.status==='archived'?{adminInvitationEpoch:(room.adminInvitationEpoch??0)+1}: {})});await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.room.'+a.status,resourceId:room._id,at:Date.now()})
}})
export const setNda=internalMutation({args:{roomId:v.id('rooms'),version:v.string(),textFr:v.string(),textEn:v.string(),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200);const room=await ctx.db.get(a.roomId);if(!room)throw new Error('Unavailable')
 const version=text(a.version,100),fr=text(a.textFr,40000),en=text(a.textEn,40000)
 if(room.ndaVersion===version)throw new Error('Use a new NDA version')
 // Do not reuse a historical version: prior acceptances must never apply to different wording.
 const existing=await ctx.db.query('ndaVersions').withIndex('by_room_version',q=>q.eq('roomId',room._id).eq('version',version)).unique()
 if(existing)throw new Error('NDA version already used')
 await ctx.db.insert('ndaVersions',{roomId:room._id,version,textFr:fr,textEn:en,createdAt:Date.now()})
 await ctx.db.patch(room._id,{ndaVersion:version,ndaTextFr:fr,ndaTextEn:en})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.nda.updated',resourceId:room._id,at:Date.now()})
}})
export const grant=internalMutation({args:{roomId:v.id('rooms'),authUserId:v.string(),capability:v.union(v.literal('room:read'),v.literal('section:read')),sectionId:v.optional(v.id('sections')),effect:v.union(v.literal('allow'),v.literal('deny')),expiresAt:v.optional(v.number()),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),user=text(a.authUserId,200)
 if(!await ctx.db.get(a.roomId))throw new Error('Unavailable')
 if(a.capability==='room:read'&&a.sectionId)throw new Error('Invalid scope')
 if(a.sectionId){const section=await ctx.db.get(a.sectionId);if(!section||section.roomId!==a.roomId)throw new Error('Invalid scope')}
 if(a.expiresAt!==undefined&&(!Number.isFinite(a.expiresAt)||a.expiresAt<=Date.now()))throw new Error('Invalid expiry')
 const id=await ctx.db.insert('accessGrants',{roomId:a.roomId,authUserId:user,capability:a.capability,resourceId:a.sectionId,effect:a.effect,expiresAt:a.expiresAt})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.grant.created',resourceId:id,at:Date.now()});return id
}})
export const revoke=internalMutation({args:{grantId:v.id('accessGrants'),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200);const grant=await ctx.db.get(a.grantId);if(!grant)throw new Error('Unavailable')
 if(grant.revokedAt!==undefined)return
 await ctx.db.patch(grant._id,{revokedAt:Date.now()});await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.grant.revoked',resourceId:grant._id,at:Date.now()})
}})
export const draft=internalMutation({args:{roomId:v.id('rooms'),slug:v.string(),category:v.string(),order:v.number(),titleFr:v.string(),titleEn:v.string(),bodyFr:v.string(),bodyEn:v.string(),blocksFr:v.optional(v.string()),blocksEn:v.optional(v.string()),source:v.string(),expectedVersionId:v.optional(v.union(v.id('sectionVersions'),v.null())),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),slug=text(a.slug,80)
 const bf=parseBlocks(a.blocksFr),be=parseBlocks(a.blocksEn)
 if(!/^[a-z0-9-]+$/.test(slug)||!categories.includes(a.category)||!Number.isSafeInteger(a.order)||!await ctx.db.get(a.roomId))throw new Error('Invalid section')
 for(const b of [...(bf??[]),...(be??[])])if(b.type==='document'&&b.documentId){const id=ctx.db.normalizeId('documents',b.documentId);const d=id?await ctx.db.get(id):null;if(!d||d.roomId!==a.roomId)throw Error('Invalid document reference')}
 let section=await ctx.db.query('sections').withIndex('by_room_slug',q=>q.eq('roomId',a.roomId).eq('slug',slug)).unique()
 if(!section){const id=await ctx.db.insert('sections',{roomId:a.roomId,slug,category:a.category,order:a.order});section=await ctx.db.get(id)}
 if(!section||section.category!==a.category||section.order!==a.order)throw new Error('Section metadata cannot change through draft')
 const latest=section.latestVersionId?await ctx.db.get(section.latestVersionId):null
 if(section.latestVersionId&&(!latest||latest.sectionId!==section._id||latest.roomId!==a.roomId))throw Error('Invalid version')
 if(a.expectedVersionId!==undefined&&(latest?._id??null)!==a.expectedVersionId)throw Error('Version conflict')
 if(latest?.state==='review'||latest?.state==='approved')throw Error('Withdraw review before editing')
 const id=await ctx.db.insert('sectionVersions',{sectionId:section._id,roomId:a.roomId,version:(latest?.version??0)+1,titleFr:text(a.titleFr,180),titleEn:text(a.titleEn,180),bodyFr:text(bf?blocksToText(bf)||a.bodyFr:a.bodyFr,40000),bodyEn:text(be?blocksToText(be)||a.bodyEn:a.bodyEn,40000),blocksFr:bf?JSON.stringify(bf):undefined,blocksEn:be?JSON.stringify(be):undefined,source:text(a.source,2000),authorId:actor,state:'draft',createdAt:Date.now()})
 if(latest&&latest._id!==section.publishedVersionId&&latest.state!=='archived')await ctx.db.patch(latest._id,{state:'archived'})
 await ctx.db.patch(section._id,{latestVersionId:id})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.drafted',resourceId:id,at:Date.now()});return id
}})
export const restoreVersion=internalMutation({args:{roomId:v.id('rooms'),sectionId:v.id('sections'),versionId:v.id('sectionVersions'),expectedVersionId:v.id('sectionVersions'),operatorId:v.string()},returns:v.id('sectionVersions'),handler:async(ctx,a):Promise<Id<'sectionVersions'>>=>{
 staging();const section=await ctx.db.get(a.sectionId),old=await ctx.db.get(a.versionId)
 if(!section||section.roomId!==a.roomId||!old||old.roomId!==a.roomId||old.sectionId!==section._id)throw Error('Unavailable')
 if(section.latestVersionId!==a.expectedVersionId)throw Error('Version conflict')
 if(old._id===section.latestVersionId)throw Error('Invalid version')
 const id=await ctx.runMutation(internal.stagingCms.draft,{roomId:a.roomId,slug:section.slug,category:section.category,order:section.order,titleFr:old.titleFr,titleEn:old.titleEn,bodyFr:old.bodyFr,bodyEn:old.bodyEn,blocksFr:old.blocksFr,blocksEn:old.blocksEn,source:old.source,expectedVersionId:a.expectedVersionId,operatorId:a.operatorId})
 await ctx.db.patch(id,{restoredFromVersionId:old._id})
 await ctx.db.insert('auditLogs',{actorId:a.operatorId,event:'staging.section.restored',resourceId:id,at:Date.now()})
 return id
}})
async function eligibleReviewer(ctx:MutationCtx,version:Doc<'sectionVersions'>,id:Id<'stagingAdminMemberships'>|null|undefined){
 if(!id)return undefined
 const m=await ctx.db.get(id)
 if(!m||m.authUserId===version.authorId||!hasAdminCapability(m,m.authUserId,version.roomId,'content:review'))throw Error('Reviewer unavailable')
 return m._id
}
export const submit=internalMutation({args:{versionId:v.id('sectionVersions'),operatorId:v.string(),assignedReviewerMembershipId:v.optional(v.union(v.id('stagingAdminMemberships'),v.null()))},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),version=await ctx.db.get(a.versionId)
 if(!version||version.state!=='draft'||version.authorId!==actor)throw new Error('Invalid transition')
 const section=await ctx.db.get(version.sectionId);if(!section||section.roomId!==version.roomId||section.latestVersionId!==version._id)throw new Error('Not current draft')
 const assignedReviewerMembershipId=await eligibleReviewer(ctx,version,a.assignedReviewerMembershipId)
 await ctx.db.patch(version._id,{state:'review',assignedReviewerMembershipId});await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.submitted',resourceId:version._id,at:Date.now()})
}})
export const assignReviewer=internalMutation({args:{versionId:v.id('sectionVersions'),operatorId:v.string(),assignedReviewerMembershipId:v.union(v.id('stagingAdminMemberships'),v.null())},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),version=await ctx.db.get(a.versionId)
 if(!version||version.state!=='review'||version.authorId!==actor)throw Error('Invalid transition')
 const section=await ctx.db.get(version.sectionId)
 if(!section||section.roomId!==version.roomId||section.latestVersionId!==version._id)throw Error('Invalid version')
 const next=await eligibleReviewer(ctx,version,a.assignedReviewerMembershipId)
 if(next===version.assignedReviewerMembershipId)return
 await ctx.db.patch(version._id,{assignedReviewerMembershipId:next})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.reviewer_assigned',resourceId:version._id,at:Date.now()})
}})
export const reviewDecision=internalMutation({args:{versionId:v.id('sectionVersions'),operatorId:v.string(),action:v.union(v.literal('approve'),v.literal('changes'),v.literal('withdraw')),note:v.optional(v.string())},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),version=await ctx.db.get(a.versionId)
 if(!version)throw Error('Invalid transition')
 const section=await ctx.db.get(version.sectionId)
 if(!section||section.roomId!==version.roomId||section.latestVersionId!==version._id)throw Error('Invalid version')
 const now=Date.now()
 if(a.action==='withdraw'){
  if(version.authorId!==actor||!['review','approved'].includes(version.state))throw Error('Invalid transition')
  await ctx.db.patch(version._id,{state:'draft',reviewerId:undefined,reviewedAt:undefined,reviewNote:undefined,assignedReviewerMembershipId:undefined,...(version.scheduleStatus==='pending'?{scheduleStatus:'cancelled' as const}:{})})
  if(version.scheduleStatus==='pending')await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.schedule_cancelled',resourceId:version._id,at:now})
 }else{
  if(version.state!=='review'||version.authorId===actor)throw Error('Separate reviewer required')
  const note=a.action==='changes'?text(a.note??'',2000):undefined
  await ctx.db.patch(version._id,{state:a.action==='approve'?'approved':'changes',reviewerId:actor,reviewedAt:now,reviewNote:note})
 }
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.'+a.action,resourceId:version._id,at:now})
}})
export const publish=internalMutation({args:{versionId:v.id('sectionVersions'),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),version=await ctx.db.get(a.versionId)
 if(!version||version.state!=='approved'||version.authorId===actor||!version.reviewerId||version.reviewerId===version.authorId)throw new Error('Separate reviewer required')
 const section=await ctx.db.get(version.sectionId)
 if(!section||section.roomId!==version.roomId||section.latestVersionId!==version._id)throw new Error('Invalid version')
 const now=Date.now()
 if(section.publishedVersionId){const prior=await ctx.db.get(section.publishedVersionId);if(prior&&prior.sectionId===section._id)await ctx.db.patch(prior._id,{state:'archived'})}
 await ctx.db.patch(version._id,{state:'published',publishedAt:now,...(version.scheduleStatus==='pending'?{scheduleStatus:'published' as const}:{})})
 await ctx.db.patch(section._id,{publishedVersionId:version._id})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.published',resourceId:version._id,at:now})
}})
export const archive=internalMutation({args:{sectionId:v.id('sections'),operatorId:v.string()},handler:async(ctx,a)=>{
 staging();const actor=text(a.operatorId,200),section=await ctx.db.get(a.sectionId);if(!section)return
 const latest=section.latestVersionId?await ctx.db.get(section.latestVersionId):null
 if(latest&&latest.sectionId===section._id&&latest.roomId===section.roomId&&latest.scheduleStatus==='pending'){
  await ctx.db.patch(latest._id,{scheduleStatus:'cancelled'});await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.schedule_cancelled',resourceId:latest._id,at:Date.now()})
 }
 if(!section.publishedVersionId)return
 const version=await ctx.db.get(section.publishedVersionId);if(!version||version.sectionId!==section._id)throw new Error('Invalid version')
 await ctx.db.patch(version._id,{state:'archived'});await ctx.db.patch(section._id,{publishedVersionId:undefined})
 await ctx.db.insert('auditLogs',{actorId:actor,event:'staging.section.archived',resourceId:version._id,at:Date.now()})
}})
