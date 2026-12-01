import type {QueryCtx,MutationCtx} from '../_generated/server'
import type {Id} from '../_generated/dataModel'
import type {Doc} from '../_generated/dataModel'
export type AdminCapability=Doc<'stagingAdminMemberships'>['capabilities'][number]
export function hasAdminCapability(membership:Pick<Doc<'stagingAdminMemberships'>,'authUserId'|'roomId'|'capabilities'|'revokedAt'>|null,userId:string,roomId:string,capability?:AdminCapability):boolean{
 return !!membership&&membership.authUserId===userId&&membership.roomId===roomId&&membership.revokedAt===undefined&&membership.capabilities.length>0&&(!capability||membership.capabilities.includes(capability))
}

/** Archived or missing rooms never authorize administration. Archive fences invalidate old invitations even after reopening. */
export function isAdminRoomOpen(room:Doc<'rooms'>|null):room is Doc<'rooms'>{return !!room&&room.status!=='archived'}
/** Recovery is a separate, narrow authority; never use it for ordinary room content. */
export function canRestoreRoom(membership:Doc<'stagingAdminMemberships'>|null,room:Doc<'rooms'>|null,userId:string):room is Doc<'rooms'>{
 return !!room&&room.status==='archived'&&hasAdminCapability(membership,userId,room._id,'content:review')&&hasAdminCapability(membership,userId,room._id,'access:manage')
}
/** All temporary room credentials share the monotonic archive epoch; legacy credentials belong to epoch zero. */
export function roomCredentialOpen(room:Doc<'rooms'>|null,credential:{roomId:Id<'rooms'>;roomEpoch?:number}):room is Doc<'rooms'>{
 return isAdminRoomOpen(room)&&room._id===credential.roomId&&(room.adminInvitationEpoch??0)===(credential.roomEpoch??0)
}
export function invitationRoomOpen(room:Doc<'rooms'>|null,invite:Pick<Doc<'adminInvites'>,'roomId'|'roomEpoch'>):boolean{
 return roomCredentialOpen(room,invite)
}

/** Scope cancellation by exact normalized email and room. Refuse an oversized legacy backlog rather than partially revoke. */
export async function pendingRoomInvites(ctx:QueryCtx|MutationCtx,email:string,roomId:Id<'rooms'>,now:number){
 const rows=await ctx.db.query('adminInvites').withIndex('by_email_room_pending_expires',q=>q.eq('email',email.trim().toLowerCase()).eq('roomId',roomId).eq('acceptedAt',undefined).eq('revokedAt',undefined).gt('expiresAt',now)).take(101)
 if(rows.length>100)throw Error('Invitation review required')
 return rows
}
export async function cancelRoomInvites(ctx:MutationCtx,email:string,roomId:Id<'rooms'>,actor:string){
 const now=Date.now(),rows=await pendingRoomInvites(ctx,email,roomId,now)
 for(const row of rows){
  await ctx.db.patch(row._id,{revokedAt:now})
  await ctx.db.insert('auditLogs',{actorId:actor,event:'team.invite_revoked',resourceId:row._id,at:now})
 }
 return rows.map(row=>row._id)
}
