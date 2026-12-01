import type {QueryCtx} from './_generated/server'
// ADC team management: explicit invitations (no self-enrolment), claimed only by the exact verified email, MFA still required afterwards.
import { mutation,query,internalMutation } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Id,Doc } from './_generated/dataModel'
import { v } from 'convex/values'
import { authComponent } from './auth'
import { admin } from './admin'
import { enqueue } from './outbox'
import {isAdminRoomOpen,invitationRoomOpen,pendingRoomInvites,cancelRoomInvites} from './lib/adminPolicy'
export const CAPS=['investors:read','access:manage','content:edit','content:review','finance:edit','finance:review','crm:read','crm:edit','qa:read','qa:reply','analytics:read','technical:read'] as const
type Cap=typeof CAPS[number]
const INVITE_TTL=14*86400_000
const norm=(e:string)=>e.trim().toLowerCase()
function caps(list:string[]):Cap[]{const out=[...new Set(list)].filter((c):c is Cap=>(CAPS as readonly string[]).includes(c));if(!out.length)throw new Error('Capabilities required');return out}
export async function activeInvites(ctx:QueryCtx|MutationCtx,email:string,now:number){
 const rows=await ctx.db.query('adminInvites').withIndex('by_email_pending_expires',q=>q.eq('email',norm(email)).eq('acceptedAt',undefined).eq('revokedAt',undefined).gt('expiresAt',now)).take(101)
 if(rows.length>100)throw Error('Invitation review required')
 const live=[]
 for(const row of rows)if(invitationRoomOpen(await ctx.db.get(row.roomId),row))live.push(row)
 return live
}
async function createInvite(ctx:MutationCtx,roomId:Id<'rooms'>,email:string,capabilities:string[],invitedBy:string){
 const e=norm(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)||e.length>254)throw new Error('Invalid email')
 const room=await ctx.db.get(roomId);if(!isAdminRoomOpen(room))throw new Error('Unavailable')
 const requested=caps(capabilities),now=Date.now()
 const pending=await pendingRoomInvites(ctx,e,roomId,now)
 const existing=pending.find(prior=>invitationRoomOpen(room,prior)&&prior.expiresAt>now&&prior.capabilities.length===requested.length&&requested.every(c=>prior.capabilities.includes(c)))
 if(existing)return existing._id
 for(const prior of pending)await ctx.db.patch(prior._id,{revokedAt:now})
 const id=await ctx.db.insert('adminInvites',{email:e,roomId,roomEpoch:room.adminInvitationEpoch??0,capabilities:requested,invitedBy,createdAt:now,expiresAt:now+INVITE_TTL})
 await ctx.db.insert('auditLogs',{actorId:invitedBy,event:'team.invited',resourceId:id,at:Date.now()})
 await enqueue(ctx,{key:'admin_invite:'+id,kind:'admin_invite',to:e,roomId,vars:{email:e,expires:new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(Date.now()+INVITE_TTL)}})
 return id
}
/** Operator CLI bootstrap. */
export const inviteInternal=internalMutation({args:{roomId:v.id('rooms'),email:v.string(),capabilities:v.array(v.string()),operatorId:v.string()},handler:(ctx,a)=>createInvite(ctx,a.roomId,a.email,a.capabilities,a.operatorId)})
const inviteView=v.object({id:v.id('adminInvites'),email:v.string(),capabilities:v.array(v.string()),createdAt:v.number(),expiresAt:v.number(),status:v.string()})
function viewInvite(i:Doc<'adminInvites'>,now:number,room?:Doc<'rooms'>|null){return {id:i._id,email:i.email,capabilities:i.capabilities,createdAt:i.createdAt,expiresAt:i.expiresAt,status:i.revokedAt!==undefined?'revoked':i.acceptedAt!==undefined?'accepted':room!==undefined&&!invitationRoomOpen(room,i)?'revoked':i.expiresAt<=now?'expired':'pending'}}
/** An admin may only delegate capabilities they hold themselves. */
export const invite=mutation({args:{roomId:v.id('rooms'),email:v.string(),capabilities:v.array(v.string())},handler:async(ctx,a)=>{
 const {user,membership}=await admin(ctx,a.roomId,'access:manage')
 if(a.capabilities.some(c=>!membership.capabilities.includes(c as Cap)))throw new Error('Cannot delegate capabilities you do not hold')
 return createInvite(ctx,a.roomId,a.email,a.capabilities,user._id)
}})
/** Return the persisted receipt in the same transaction, without a second read over HTTP. */
export const inviteWithReceipt=mutation({args:{roomId:v.id('rooms'),email:v.string(),capabilities:v.array(v.string())},returns:inviteView,handler:async(ctx,a)=>{
 const {user,membership}=await admin(ctx,a.roomId,'access:manage')
 if(a.capabilities.some(c=>!membership.capabilities.includes(c as Cap)))throw Error('Cannot delegate capabilities you do not hold')
 const id=await createInvite(ctx,a.roomId,a.email,a.capabilities,user._id),row=await ctx.db.get(id)
 if(!row)throw Error('Invitation not recorded')
 return viewInvite(row,Date.now())
}})
/** Called on admin sign-in: turns matching, unexpired invites into memberships for the verified email only. */
export const claim=mutation({args:{},handler:async ctx=>{
 const user=await authComponent.safeGetAuthUser(ctx);if(!user?.emailVerified)return {claimed:0}
 const now=Date.now();let claimed=0
 for(const inv of await activeInvites(ctx,user.email,now)){
  const prior=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',user._id).eq('roomId',inv.roomId)).unique()
  const capabilities=caps(inv.capabilities)
  if(prior)await ctx.db.patch(prior._id,{capabilities:[...new Set([...(prior.revokedAt?[]:prior.capabilities),...capabilities])],revokedAt:undefined})
  else await ctx.db.insert('stagingAdminMemberships',{authUserId:user._id,roomId:inv.roomId,capabilities})
  await ctx.db.patch(inv._id,{acceptedAt:now,acceptedBy:user._id});await ctx.db.insert('auditLogs',{actorId:user._id,event:'team.invite_accepted',resourceId:inv._id,at:now});claimed++
 }
 return {claimed}
}})
export async function readTeam(ctx:QueryCtx,a:{roomId:Id<'rooms'>},actor:Awaited<ReturnType<typeof admin>>){
 const {user}=actor
 const members=[]
 for(const m of await ctx.db.query('stagingAdminMemberships').withIndex('by_room',q=>q.eq('roomId',a.roomId)).collect()){const u=await authComponent.getAnyUserById(ctx,m.authUserId).catch(()=>null);members.push({id:m._id,name:u?.name??'—',email:u?.email??'—',capabilities:m.capabilities,revoked:!!m.revokedAt,self:m.authUserId===user._id})}
 const room=await ctx.db.get(a.roomId)
 const invites=(await ctx.db.query('adminInvites').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(100)).map(i=>viewInvite(i,Date.now(),room))
 return {members,invites}
}
export const list=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>{const actor=await admin(ctx,a.roomId,'access:manage');return readTeam(ctx,a,actor)}})
/** Edit existing membership only. Unheld permissions may be preserved but never changed. */
export const setCapabilities=mutation({args:{roomId:v.id('rooms'),membershipId:v.id('stagingAdminMemberships'),capabilities:v.array(v.string()),expectedCapabilities:v.optional(v.array(v.string()))},handler:async(ctx,a)=>{
 const {user,membership}=await admin(ctx,a.roomId,'access:manage');const m=await ctx.db.get(a.membershipId)
 if(!m||m.roomId!==a.roomId||m.revokedAt!==undefined)throw Error('Unavailable')
 if(m.authUserId===user._id)throw Error('Cannot change your own rights')
 if(a.capabilities.some(c=>!(CAPS as readonly string[]).includes(c)))throw Error('Invalid capabilities')
 const requested=caps(a.capabilities),prior=m.capabilities
 const equal=(x:string[],y:string[])=>new Set(x).size===new Set(y).size&&x.every(c=>y.includes(c))
 if(a.expectedCapabilities&&!equal(a.expectedCapabilities,prior))throw Error('Membership rights changed')
 const changes=[...prior.filter(c=>!requested.includes(c)),...requested.filter(c=>!prior.includes(c))]
 if(changes.some(c=>!membership.capabilities.includes(c)))throw Error('Cannot delegate capabilities you do not hold')
 if(!changes.length)return {ok:true,member:{id:m._id,capabilities:prior},revokedInviteIds:[] as Id<'adminInvites'>[]}
 // Cancel pending invitations for the same active member so old links cannot restore removed permissions.
 const target=await authComponent.getAnyUserById(ctx,m.authUserId)
 if(!target?.email)throw Error('Member identity unavailable')
 const revokedInviteIds=await cancelRoomInvites(ctx,target.email,a.roomId,user._id)
 await ctx.db.patch(m._id,{capabilities:requested});await ctx.db.insert('auditLogs',{actorId:user._id,event:'team.capabilities_changed',resourceId:m._id,at:Date.now()})
 return {ok:true,member:{id:m._id,capabilities:requested},revokedInviteIds}
}})
export const revokeMember=mutation({args:{roomId:v.id('rooms'),membershipId:v.id('stagingAdminMemberships')},handler:async(ctx,a)=>{
 const {user,membership}=await admin(ctx,a.roomId,'access:manage');const m=await ctx.db.get(a.membershipId)
 if(!m||m.roomId!==a.roomId)throw new Error('Unavailable');if(m.authUserId===user._id)throw new Error('Cannot revoke yourself')
 if(m.capabilities.some(c=>!membership.capabilities.includes(c)))throw Error('Cannot revoke capabilities you do not hold')
 const target=await authComponent.getAnyUserById(ctx,m.authUserId)
 if(!target?.email)throw Error('Member identity unavailable')
 await cancelRoomInvites(ctx,target.email,a.roomId,user._id)
 await ctx.db.patch(m._id,{revokedAt:Date.now()})
 // Room membership is the revocation boundary. Do not invalidate other rooms' MFA sessions.
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'team.revoked',resourceId:m._id,at:Date.now()});return {ok:true}
}})
export const revokeInvite=mutation({args:{roomId:v.id('rooms'),inviteId:v.id('adminInvites')},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage');const i=await ctx.db.get(a.inviteId);if(!i||i.roomId!==a.roomId)throw new Error('Unavailable')
 if(!i.revokedAt&&!i.acceptedAt)await ctx.db.patch(i._id,{revokedAt:Date.now()});await ctx.db.insert('auditLogs',{actorId:user._id,event:'team.invite_revoked',resourceId:i._id,at:Date.now()});return {ok:true}
}})
