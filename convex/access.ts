import type {QueryCtx} from './_generated/server'
// Fine-grained, time-boxed access management (admin) and time-limited invitation links (investor redemption).
import { action,mutation,query,internalMutation } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { internal } from './_generated/api'
import { v } from 'convex/values'
import { admin } from './admin'
import { identity } from './portal'
import { sha256Hex } from './lib/totp'
import { enqueue } from './outbox'
import {roomCredentialOpen,canRestoreRoom} from './lib/adminPolicy'
import {authComponent} from './auth'
import {requireMfa} from './mfa'
const capability=v.union(v.literal('room:read'),v.literal('section:read'),v.literal('document:read'),v.literal('document:download'))
const target=v.object({capability,resourceId:v.optional(v.string())})
type Target={capability:'room:read'|'section:read'|'document:read'|'document:download';resourceId?:string}
const MAX_BATCH=500,MAX_LINK_USES=500,MAX_LINK_DAYS=365
function clean(s:string,max:number){const x=s.trim();if(!x||x.length>max)throw new Error('Invalid value');return x}
async function checkTargets(ctx:MutationCtx,roomId:Id<'rooms'>,targets:Target[]){
 if(!targets.length||targets.length>50)throw new Error('Invalid scope')
 for(const t of targets){
  if(t.capability==='room:read'){if(t.resourceId)throw new Error('Invalid scope');continue}
  if(!t.resourceId)throw new Error('Specific resource required')
  if(t.capability==='section:read'){const s=await ctx.db.get(t.resourceId as Id<'sections'>).catch(()=>null);if(!s||s.roomId!==roomId)throw new Error('Invalid scope')}
  else{const d=await ctx.db.get(t.resourceId as Id<'documents'>).catch(()=>null);if(!d||d.roomId!==roomId)throw new Error('Invalid scope')}
 }
}
function checkWindow(startsAt:number|undefined,expiresAt:number|undefined,now:number){
 if(startsAt!==undefined&&!Number.isFinite(startsAt))throw new Error('Invalid dates')
 if(expiresAt!==undefined&&(!Number.isFinite(expiresAt)||expiresAt<=now||(startsAt!==undefined&&expiresAt<=startsAt)))throw new Error('Invalid dates')
}
/** Grants the same targets to many investors at once (or to a saved group). */
export const setAccess=mutation({args:{roomId:v.id('rooms'),profileIds:v.array(v.id('investorProfiles')),targets:v.array(target),effect:v.union(v.literal('allow'),v.literal('deny')),startsAt:v.optional(v.number()),expiresAt:v.optional(v.number()),groupId:v.optional(v.id('investorGroups'))},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage'),now=Date.now()
 if(!a.profileIds.length||a.profileIds.length*a.targets.length>MAX_BATCH)throw new Error('Batch too large')
 checkWindow(a.startsAt,a.expiresAt,now);await checkTargets(ctx,a.roomId,a.targets)
 if(a.groupId){const g=await ctx.db.get(a.groupId);if(!g||g.roomId!==a.roomId)throw new Error('Invalid group')}
 let count=0
 for(const profileId of new Set(a.profileIds)){
  const link=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',profileId)).unique()
  const profile=link?await ctx.db.get(profileId):null;if(!profile)throw new Error('Investor not in room')
  let first:string|null=null
  for(const t of a.targets){const gid=await ctx.db.insert('accessGrants',{authUserId:profile.authUserId,roomId:a.roomId,capability:t.capability,resourceId:t.resourceId,effect:a.effect,startsAt:a.startsAt,expiresAt:a.expiresAt,groupId:a.groupId});if(t.capability==='room:read'||t.capability==='section:read'){if(!first||t.capability==='room:read')first=gid}count++}
  if(a.effect==='allow'&&first&&a.targets.some(t=>t.capability==='room:read'||t.capability==='section:read'))await enqueue(ctx,{key:'access_granted:'+first,kind:'access_granted',to:profile.email,roomId:a.roomId,vars:{}})
 }
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'access.batch_'+a.effect+':'+count,resourceId:a.roomId,at:now})
 return {count}
}})
/** Atomic, explicit per-document policy. Historical exact grants are revoked, not deleted. */
export async function replaceDocumentAccess(ctx:MutationCtx,a:{roomId:Id<'rooms'>;profileId:Id<'investorProfiles'>;documentId:Id<'documents'>;mode:'none'|'view'|'download';expiresAt?:number;expectedGrantIds:string[]},actorId:string,now=Date.now()){
 const doc=await ctx.db.get(a.documentId),applicant=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',a.profileId)).unique()
 const profile=applicant?await ctx.db.get(a.profileId):null
 if(!doc||doc.roomId!==a.roomId||!profile)throw Error('Invalid scope')
 checkWindow(undefined,a.expiresAt,now)
 const grants=await ctx.db.query('accessGrants').withIndex('by_user_room',q=>q.eq('authUserId',profile.authUserId).eq('roomId',a.roomId)).take(201)
 const applicable=grants.filter(g=>g.revokedAt===undefined&&(g.expiresAt===undefined||g.expiresAt>now)&&(g.capability==='document:read'||g.capability==='document:download'))
 if(applicable.some(g=>!g.resourceId))throw Error('Broad document grants require advanced review')
 const exact=applicable.filter(g=>g.resourceId===a.documentId)
 if(JSON.stringify(exact.map(g=>String(g._id)).sort())!==JSON.stringify([...a.expectedGrantIds].sort()))throw Error('Document access changed')
 // Preserve existing audit history and never exceed the dashboard's current bounded grant capacity.
 if(grants.length>198)throw Error('Access review required')
 for(const g of exact)await ctx.db.patch(g._id,{revokedAt:now})
 for(const capability of ['document:read','document:download'] as const){
  const allowed=a.mode==='download'||(a.mode==='view'&&capability==='document:read')
  await ctx.db.insert('accessGrants',{authUserId:profile.authUserId,roomId:a.roomId,resourceId:a.documentId,capability,effect:allowed?'allow':'deny',expiresAt:allowed?a.expiresAt:undefined})
 }
 await ctx.db.insert('auditLogs',{actorId,event:'document.access_'+a.mode,resourceId:a.documentId,at:now})
 return {ok:true}
}
export const setDocumentAccess=mutation({args:{roomId:v.id('rooms'),profileId:v.id('investorProfiles'),documentId:v.id('documents'),mode:v.union(v.literal('none'),v.literal('view'),v.literal('download')),expiresAt:v.optional(v.number()),expectedGrantIds:v.array(v.string())},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage')
 if(a.expectedGrantIds.length>200)throw Error('Invalid scope')
 return replaceDocumentAccess(ctx,a,user._id)
}})
export const revokeMany=mutation({args:{roomId:v.id('rooms'),grantIds:v.array(v.id('accessGrants'))},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage'),now=Date.now();if(a.grantIds.length>MAX_BATCH)throw new Error('Batch too large')
 for(const id of a.grantIds){const g=await ctx.db.get(id);if(!g||g.roomId!==a.roomId)throw new Error('Unavailable');if(g.revokedAt===undefined)await ctx.db.patch(id,{revokedAt:now})}
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'access.revoked:'+a.grantIds.length,resourceId:a.roomId,at:now});return {ok:true}
}})
export const saveGroup=mutation({args:{roomId:v.id('rooms'),groupId:v.optional(v.id('investorGroups')),name:v.string(),profileIds:v.array(v.id('investorProfiles'))},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage');if(a.profileIds.length>200)throw new Error('Group too large')
 for(const p of a.profileIds){if(!await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',a.roomId).eq('profileId',p)).unique())throw new Error('Investor not in room')}
 const data={roomId:a.roomId,name:clean(a.name,80),profileIds:[...new Set(a.profileIds)],createdBy:user._id,updatedAt:Date.now()}
 if(a.groupId){const g=await ctx.db.get(a.groupId);if(!g||g.roomId!==a.roomId)throw new Error('Invalid group');await ctx.db.patch(g._id,data);return g._id}
 return await ctx.db.insert('investorGroups',data)
}})
export const deleteGroup=mutation({args:{roomId:v.id('rooms'),groupId:v.id('investorGroups')},handler:async(ctx,a)=>{
 await admin(ctx,a.roomId,'access:manage');const g=await ctx.db.get(a.groupId);if(!g||g.roomId!==a.roomId)throw new Error('Invalid group');await ctx.db.delete(g._id);return {ok:true}
}})
export const setRoomStatus=mutation({args:{roomId:v.id('rooms'),status:v.union(v.literal('draft'),v.literal('published'),v.literal('archived'))},handler:async(ctx,a)=>{
 const {user,membership}=await admin(ctx,a.roomId,'content:review');const room=await ctx.db.get(a.roomId);if(!room)throw new Error('Unavailable')
 if((a.status==='archived'||room.status==='archived')&&!membership.capabilities.includes('access:manage'))throw Error('Unauthorized')
 // Archived rooms are denied by admin(); restoration is only through restoreRoom.
 await ctx.db.patch(room._id,{status:a.status,...(a.status==='archived'?{adminInvitationEpoch:(room.adminInvitationEpoch??0)+1}:{})});await ctx.db.insert('auditLogs',{actorId:user._id,event:'room.'+a.status,resourceId:room._id,at:Date.now()});return {ok:true}
}})
/** Only lifecycle metadata, not archived contents, is available to recovery managers. */
async function recoveryActor(ctx:QueryCtx|MutationCtx){
 if(process.env.ADC_STAGING_ADMIN_UI!=='true'||process.env.ADC_STAGING_CMS!=='true')throw Error('Unavailable')
 const user=await authComponent.safeGetAuthUser(ctx)
 if(!user?.emailVerified)throw Error('Unauthorized')
 await requireMfa(ctx,user._id)
 return user
}
export const archivedRooms=query({
 args:{},returns:v.array(v.object({id:v.id('rooms'),name:v.string(),epoch:v.number()})),
 handler:async ctx=>{
  const user=await recoveryActor(ctx)
  const memberships=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',user._id)).take(101)
  if(memberships.length>100)throw Error('Access review required')
  const rooms:{id:Id<'rooms'>;name:string;epoch:number}[]=[]
  for(const membership of memberships){
   const room=await ctx.db.get(membership.roomId)
   if(canRestoreRoom(membership,room,user._id))rooms.push({id:room._id,name:room.name,epoch:room.adminInvitationEpoch??0})
  }
  return rooms
 }
})
/** Restore only to draft. The expected epoch fences stale UI requests and archive races. */
export const restoreRoom=mutation({
 args:{roomId:v.id('rooms'),expectedEpoch:v.number()},returns:v.object({ok:v.literal(true)}),
 handler:async(ctx,a)=>{
  const user=await recoveryActor(ctx)
  const room=await ctx.db.get(a.roomId)
  const membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',user._id).eq('roomId',a.roomId)).unique()
  if(!canRestoreRoom(membership,room,user._id))throw Error('Unauthorized')
  if(!Number.isSafeInteger(a.expectedEpoch)||a.expectedEpoch<0||a.expectedEpoch!==(room.adminInvitationEpoch??0))throw Error('Room lifecycle changed')
  await ctx.db.patch(room._id,{status:'draft'})
  await ctx.db.insert('auditLogs',{actorId:user._id,event:'room.restored_to_draft',resourceId:room._id,at:Date.now()})
  return {ok:true as const}
 }
})
export async function readAccess(ctx:QueryCtx,a:{roomId:Id<'rooms'>}){
 const now=Date.now()
 const groups=await ctx.db.query('investorGroups').withIndex('by_room',q=>q.eq('roomId',a.roomId)).take(200)
 const room=await ctx.db.get(a.roomId)
 const links=await ctx.db.query('accessLinks').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(200)
 return {groups:groups.map(g=>({id:g._id,name:g.name,profileIds:g.profileIds})),links:links.map(l=>({id:l._id,label:l.label,targets:l.targets,email:l.email??null,startsAt:l.startsAt,expiresAt:l.expiresAt,grantUntil:l.grantUntil??null,maxUses:l.maxUses,uses:l.uses,active:roomCredentialOpen(room,l)&&l.revokedAt===undefined&&l.startsAt<=now&&l.expiresAt>now&&l.uses<l.maxUses,revoked:!!l.revokedAt}))}
}
export const overview=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>{await admin(ctx,a.roomId,'access:manage');return readAccess(ctx,a)}})
// ---- Time-limited links ----
export const storeLink=internalMutation({args:{roomId:v.id('rooms'),tokenHash:v.string(),label:v.string(),targets:v.array(target),email:v.optional(v.string()),startsAt:v.number(),expiresAt:v.number(),grantUntil:v.optional(v.number()),maxUses:v.number()},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage'),now=Date.now()
 if(a.expiresAt<=now||a.expiresAt<=a.startsAt||a.expiresAt-a.startsAt>MAX_LINK_DAYS*86400000)throw new Error('Invalid dates')
 if(a.grantUntil!==undefined&&a.grantUntil<=Math.max(now,a.startsAt))throw new Error('Invalid dates')
 if(!Number.isSafeInteger(a.maxUses)||a.maxUses<1||a.maxUses>MAX_LINK_USES)throw new Error('Invalid uses')
 if(a.email!==undefined&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email))throw new Error('Invalid email')
 await checkTargets(ctx,a.roomId,a.targets)
 if(!a.targets.some(t=>t.capability==='room:read'))throw new Error('Room entry required')
 const room=await ctx.db.get(a.roomId);if(!room||room.status==='archived')throw Error('Unavailable')
 const id=await ctx.db.insert('accessLinks',{...a,roomEpoch:room.adminInvitationEpoch??0,label:clean(a.label,120),email:a.email?.toLowerCase(),uses:0,createdBy:user._id,createdAt:now})
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'access.link_created',resourceId:id,at:now});return id
}})
/** Token is generated with real randomness in an action, returned once, and only its SHA-256 is stored. */
export const createLink=action({args:{roomId:v.id('rooms'),label:v.string(),targets:v.array(target),email:v.optional(v.string()),startsAt:v.number(),expiresAt:v.number(),grantUntil:v.optional(v.number()),maxUses:v.number()},returns:v.union(v.null(),v.object({token:v.string(),id:v.id('accessLinks')})),handler:async(ctx,a):Promise<{token:string;id:Id<'accessLinks'>}|null>=>{
 const bytes=crypto.getRandomValues(new Uint8Array(32)),token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
 const id=await ctx.runMutation(internal.access.storeLink,{...a,tokenHash:await sha256Hex(token)});return {token,id}
}})

export const inviteInvestor=action({args:{roomId:v.id('rooms'),label:v.string(),email:v.string(),targets:v.array(target),startsAt:v.number(),expiresAt:v.number(),grantUntil:v.number()},returns:v.union(v.null(),v.object({id:v.id('accessLinks'),emailQueued:v.boolean()})),handler:async(ctx,a):Promise<{id:Id<'accessLinks'>;emailQueued:boolean}>=>{
 const bytes=crypto.getRandomValues(new Uint8Array(32)),token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
 const id:Id<'accessLinks'>=await ctx.runMutation(internal.access.storeInvestorInvite,{...a,tokenHash:await sha256Hex(token),token})
 return {id,emailQueued:true}
}})
export const storeInvestorInvite=internalMutation({args:{roomId:v.id('rooms'),label:v.string(),email:v.string(),targets:v.array(target),startsAt:v.number(),expiresAt:v.number(),grantUntil:v.number(),tokenHash:v.string(),token:v.string()},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage'),now=Date.now(),room=await ctx.db.get(a.roomId)
 if(!room||room.status==='archived')throw Error('Room unavailable')
 const email=a.email.trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)||email.length>254)throw Error('Invalid email')
 if(a.expiresAt<=now||a.expiresAt<=a.startsAt||a.expiresAt-a.startsAt>365*86400000||a.grantUntil<=now||a.grantUntil>now+365*86400000)throw Error('Invalid dates')
 if(!/^[a-f0-9]{64}$/.test(a.tokenHash)||!/^[A-Za-z0-9_-]{40,60}$/.test(a.token)||await sha256Hex(a.token)!==a.tokenHash)throw Error('Invalid token')
 await checkTargets(ctx,a.roomId,a.targets)
 if(!a.targets.some(t=>t.capability==='room:read'))throw Error('Room entry required')
 const id=await ctx.db.insert('accessLinks',{roomId:a.roomId,roomEpoch:room.adminInvitationEpoch??0,tokenHash:a.tokenHash,label:clean(a.label,120),targets:a.targets,email,startsAt:a.startsAt,expiresAt:a.expiresAt,grantUntil:a.grantUntil,maxUses:1,uses:0,createdBy:user._id,createdAt:now})
 const queued=await enqueue(ctx,{key:'investor_invite:'+id,kind:'investor_invite',to:email,roomId:a.roomId,inviteToken:a.token,vars:{room:room.name}})
 if(!queued)throw Error('Email unavailable')
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'investor.invite_created',resourceId:id,at:now})
 return id
}})
export const revokeLink=mutation({args:{roomId:v.id('rooms'),linkId:v.id('accessLinks')},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage');const l=await ctx.db.get(a.linkId);if(!l||l.roomId!==a.roomId)throw new Error('Unavailable')
 const now=Date.now();if(!l.revokedAt)await ctx.db.patch(l._id,{revokedAt:now})
 // Revoking a link also revokes the access it handed out.
 for(const use of await ctx.db.query('accessLinkUses').withIndex('by_link_user',q=>q.eq('linkId',l._id)).collect()){
  for(const g of await ctx.db.query('accessGrants').withIndex('by_user_room',q=>q.eq('authUserId',use.authUserId).eq('roomId',l.roomId)).collect())if(g.linkId===l._id&&g.revokedAt===undefined)await ctx.db.patch(g._id,{revokedAt:now})
 }
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'access.link_revoked',resourceId:l._id,at:now});return {ok:true}
}})
/** Redeemed by a signed-in investor with a verified email. Never usable anonymously. */
export const redeem=mutation({args:{token:v.string()},handler:async(ctx,a):Promise<Redeem>=>{
 const user=await identity(ctx);if(!user)return {ok:false,reason:'signin'}
 return redeemCore(ctx,{_id:user._id,email:user.email,name:user.name},a.token)
}})
type Redeem={ok:true;roomId:Id<'rooms'>}|{ok:false;reason:string}
export async function redeemCore(ctx:MutationCtx,user:{_id:string;email:string;name:string},token:string):Promise<Redeem>{
 const a={token}
 if(!/^[A-Za-z0-9_-]{40,60}$/.test(a.token))return {ok:false,reason:'invalid'}
 const hash=await sha256Hex(a.token),now=Date.now()
 const link=await ctx.db.query('accessLinks').withIndex('by_token',q=>q.eq('tokenHash',hash)).unique()
 if(!link||link.revokedAt!==undefined||!roomCredentialOpen(await ctx.db.get(link.roomId),link))return {ok:false,reason:'invalid'}
 if(now<link.startsAt)return {ok:false,reason:'notyet'}
 if(now>=link.expiresAt)return {ok:false,reason:'expired'}
 if(link.email&&link.email!==user.email.trim().toLowerCase())return {ok:false,reason:'email'}
 const used=await ctx.db.query('accessLinkUses').withIndex('by_link_user',q=>q.eq('linkId',link._id).eq('authUserId',user._id)).first()
 if(link.grantUntil!==undefined&&link.grantUntil<=now)return {ok:false,reason:'grantExpired'}
 if(used)return {ok:true,roomId:link.roomId}
 if(link.uses>=link.maxUses)return {ok:false,reason:'full'}
 let profile=await ctx.db.query('investorProfiles').withIndex('by_auth_user',q=>q.eq('authUserId',user._id)).unique()
 if(!profile){const id=await ctx.db.insert('investorProfiles',{authUserId:user._id,name:user.name,email:user.email,createdAt:now,updatedAt:now});profile=await ctx.db.get(id)}
 if(!profile)return {ok:false,reason:'invalid'}
 const pid=profile._id
 if(!await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',link.roomId).eq('profileId',pid)).unique())await ctx.db.insert('roomApplicants',{roomId:link.roomId,profileId:pid})
 for(const t of link.targets)await ctx.db.insert('accessGrants',{authUserId:user._id,roomId:link.roomId,capability:t.capability,resourceId:t.resourceId,effect:'allow',startsAt:now,expiresAt:link.grantUntil,linkId:link._id})
 await ctx.db.patch(link._id,{uses:link.uses+1});await ctx.db.insert('accessLinkUses',{linkId:link._id,authUserId:user._id,at:now})
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'access.link_redeemed',resourceId:link._id,at:now})
 return {ok:true,roomId:link.roomId}
}
