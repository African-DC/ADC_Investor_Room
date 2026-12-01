import type {Doc} from '../_generated/dataModel'
export type AdminCapability=Doc<'stagingAdminMemberships'>['capabilities'][number]
export function hasAdminCapability(membership:Pick<Doc<'stagingAdminMemberships'>,'authUserId'|'roomId'|'capabilities'|'revokedAt'>|null,userId:string,roomId:string,capability?:AdminCapability):boolean{
 return !!membership&&membership.authUserId===userId&&membership.roomId===roomId&&membership.revokedAt===undefined&&membership.capabilities.length>0&&(!capability||membership.capabilities.includes(capability))
}

/** Archived or missing rooms never authorize administration. Archive fences invalidate old invitations even after reopening. */
export function isAdminRoomOpen(room:Doc<'rooms'>|null):room is Doc<'rooms'>{return !!room&&room.status!=='archived'}
export function invitationRoomOpen(room:Doc<'rooms'>|null,invite:Pick<Doc<'adminInvites'>,'roomId'|'createdAt'>):boolean{
 return isAdminRoomOpen(room)&&room._id===invite.roomId&&(room.adminInvitesInvalidBefore===undefined||invite.createdAt>room.adminInvitesInvalidBefore)
}
