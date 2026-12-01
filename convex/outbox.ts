import type {QueryCtx} from './_generated/server'
// Idempotent e-mail outbox: one row per logical notification (unique key), delivered by a worker with retries.
// Status is "sent" only after Resend accepted the message; failures keep their reason.
import { internalAction,internalMutation,internalQuery,mutation,query } from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Id,Doc } from './_generated/dataModel'
import {paginationOptsValidator,type PaginationOptions} from 'convex/server'
import { internal } from './_generated/api'
import { v } from 'convex/values'
import { authComponent,createAuth } from './auth'
import { admin } from './admin'
import { grantsFor,acceptance } from './portal'
import { permits } from './lib/roomPolicy'
import {invitationRoomOpen,roomCredentialOpen} from './lib/adminPolicy'
import { transactionalEmail,unifiedLoginEmail } from './lib/emailTemplate'
import {emailChallengeLink} from '../src/features/access/emailChallenge'
const BACKOFF=[60_000,300_000,1_800_000,7_200_000,21_600_000],MAX_ATTEMPTS=BACKOFF.length+1
const LEASE_MS=15*60_000
// Better Auth sign-in OTP is per email, not per room. Keep the code hashed in
// Better Auth only. The initial window covers an interrupted action (10 min)
// plus the 10-minute code lifetime, with a conservative margin.
const OTP_CRASH_WINDOW_MS=25*60_000,OTP_SETTLED_WINDOW_MS=11*60_000
const cycleAttempts=(row:Doc<'emailOutbox'>)=>row.attempts-(row.retryBase??0)
type Kind='request_received'|'new_request'|'access_granted'|'document_published'|'qa_answer'|'admin_invite'|'investor_invite'
const site=()=>process.env.SITE_URL??'https://dataroom.africandigitconsulting.com'
function render(kind:Kind,vars:Record<string,string>){
 switch(kind){
  case 'request_received':return {subject:'ADC Investor Room — Demande d’accès reçue',...transactionalEmail(site(),{kicker:'ESPACE PRIVÉ · INVESTISSEURS',title:'Votre demande est entre de bonnes mains.',lead:'L’équipe d’African Digit Consulting examine votre demande d’accès. Connectez-vous à votre espace privé pour suivre les informations disponibles.',en:'Thank you. ADC is reviewing your access request; you will be notified once it is approved.'})}
  case 'new_request':return {subject:'ADC Investor Room — Nouvelle demande d’accès',...transactionalEmail(site(),{kicker:'ADMINISTRATION ADC',title:'Nouvelle demande d’accès.',lead:'Une demande d’accès est disponible dans votre espace d’administration. Connectez-vous pour la consulter selon vos permissions.',cta:{label:'Examiner la demande',path:'/admin#access'},note:'Notification interne ADC.'})}
  case 'access_granted':return {subject:'ADC Investor Room — Mise à jour de votre accès',...transactionalEmail(site(),{kicker:'ESPACE PRIVÉ · INVESTISSEURS',title:'Votre accès a évolué.',lead:'Connectez-vous à votre espace privé pour vérifier vos accès actuels et les éventuelles conditions à remplir.',cta:{label:'Entrer dans la Data Room',path:'/connexion?next=%2Finvestor'},en:'Sign in to your private space to check your current access and any outstanding requirements.'})}
  case 'document_published':return {subject:'ADC Investor Room — Nouvelle information',...transactionalEmail(site(),{kicker:'ESPACE PRIVÉ · INVESTISSEURS',title:'Une mise à jour vous attend.',lead:'Connectez-vous à votre espace privé pour consulter les informations actuellement accessibles.',cta:{label:'Ouvrir mon espace',path:'/connexion?next=%2Finvestor'},en:'Sign in to your private space to view the information currently available to you.'})}
  case 'qa_answer':return {subject:'ADC a répondu à votre question',...transactionalEmail(site(),{kicker:'QUESTIONS & RÉPONSES',title:'Vous avez une réponse.',lead:'Une réponse est disponible dans votre espace privé. Connectez-vous pour consulter les échanges auxquels vous avez accès.',cta:{label:'Lire la réponse',path:'/connexion?next=%2Finvestor'},en:'ADC answered your question. Read it securely in the data room.'})}
  case 'investor_invite':return {subject:'Invitation privée — ADC Investor Room',...transactionalEmail(site(),{kicker:'INVITATION · INVESTISSEURS',title:'Votre invitation est prête.',lead:'African Digit Consulting vous invite dans une salle privée. Le lien personnel sera généré lors de l’envoi.',note:'Ne transmettez pas cette invitation.'})}
  case 'admin_invite':return {subject:'Invitation — Administration de la Data Room ADC',...transactionalEmail(site(),{kicker:'ADMINISTRATION ADC',title:'Vous êtes invité à administrer la Data Room.',lead:`Connectez-vous avec cette adresse (${vars.email}) avant le ${vars.expires}. Une double authentification vous sera demandée à la première connexion.`,cta:{label:'Accepter l’invitation',path:'/connexion?next=%2Fadmin'},note:'Si vous n’attendiez pas cette invitation, ignorez cet e-mail.'})}
 }
}
/** Enqueue once per key. Safe to call from any mutation. */
export async function enqueue(ctx:MutationCtx,o:{key:string;kind:Kind;to:string;roomId?:Id<'rooms'>;vars:Record<string,string>;inviteToken?:string}){
 const to=o.to.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to))return null
 if(await ctx.db.query('emailOutbox').withIndex('by_key',q=>q.eq('key',o.key)).first())return null
 const r=render(o.kind,o.vars),now=Date.now()
 const id=await ctx.db.insert('emailOutbox',{key:o.key,roomId:o.roomId,kind:o.kind,inviteToken:o.inviteToken,to,subject:r.subject,html:r.html,text:r.text,status:'pending',attempts:0,nextAttemptAt:now,createdAt:now})
 await ctx.scheduler.runAfter(0,internal.outbox.deliver,{id});return id
}
export async function emailOf(ctx:MutationCtx,authUserId:string){const u=await authComponent.getAnyUserById(ctx,authUserId).catch(()=>null);return u?{email:u.email,name:u.name}:null}
// Bound the fan-out; no partial recipient list on overflow.
export async function adminRecipients(ctx:MutationCtx,roomId:Id<'rooms'>){
 const memberships=await ctx.db.query('stagingAdminMemberships').withIndex('by_room',q=>q.eq('roomId',roomId)).take(101)
 if(memberships.length>100)return []
 const out:{email:string;authUserId:string}[]=[]
 for(const m of memberships){
  if(m.revokedAt!==undefined||!m.capabilities.some(c=>c==='access:manage'||c==='investors:read'))continue
  const user=await authComponent.getAnyUserById(ctx,m.authUserId).catch(()=>null)
  if(user?.emailVerified)out.push({email:user.email.trim().toLowerCase(),authUserId:m.authUserId})
 }
 return out
}
// Use the exact originating grant and current verified identity. Room listing deliberately
// permits an outstanding NDA; section access still requires its current NDA and scope.
async function accessNoticeAllowed(ctx:MutationCtx,row:Doc<'emailOutbox'>){
 if(!row.roomId)return false
 const [prefix,grantKey,...extra]=row.key.split(':')
 if(prefix==='smoke'&&!extra.length&&/^\d+$/.test(grantKey??''))return process.env.ADC_STAGING_CMS==='true'&&process.env.ADC_STAGING_ADMIN_UI==='true'&&!!await ctx.db.get(row.roomId)
 if(process.env.ADC_CONVEX_PORTAL_ENABLED!=='true'||prefix!=='access_granted'||extra.length||!grantKey)return false
 const grantId=ctx.db.normalizeId('accessGrants',grantKey)
 const grant=grantId?await ctx.db.get(grantId):null,room=await ctx.db.get(row.roomId),now=Date.now()
 if(!grant||!room||grant.roomId!==room._id||grant.effect!=='allow'||grant.revokedAt!==undefined||(grant.startsAt!==undefined&&grant.startsAt>now)||(grant.expiresAt!==undefined&&grant.expiresAt<=now))return false
 if(grant.capability!=='room:read'&&grant.capability!=='section:read')return false
 const user=await authComponent.getAnyUserById(ctx,grant.authUserId)
 if(!user?.emailVerified||user.email.trim().toLowerCase()!==row.to)return false
 const grants=await grantsFor(ctx,grant.authUserId,room._id)
 if(!permits(grant.authUserId,room,grants,now,'room:read',undefined,undefined,true))return false
 if(grant.capability==='room:read')return grant.resourceId===undefined
 const sectionId=grant.resourceId?ctx.db.normalizeId('sections',grant.resourceId):null
 const section=sectionId?await ctx.db.get(sectionId):null
 if(!section||section.roomId!==room._id||!section.publishedVersionId)return false
 const version=await ctx.db.get(section.publishedVersionId)
 if(!version||version.roomId!==room._id||version.sectionId!==section._id||version.state!=='published')return false
 const nda=await acceptance(ctx,grant.authUserId,room._id,room.ndaVersion)
 return permits(grant.authUserId,room,grants,now,'section:read',section._id,nda)
}
// Request acknowledgements and administrator notices share an exact applicant/room binding.
async function requestNoticeAllowed(ctx:MutationCtx,row:Doc<'emailOutbox'>){
 if(!row.roomId)return false
 const [prefix,roomKey,profileKey,recipientId,...extra]=row.key.split(':')
 if(prefix!==row.kind||roomKey!==row.roomId||!profileKey||extra.length)return false
 const room=await ctx.db.get(row.roomId),profileId=ctx.db.normalizeId('investorProfiles',profileKey)
 if(!room||room.status!=='published'||!profileId)return false
 const profile=await ctx.db.get(profileId),link=await ctx.db.query('roomApplicants').withIndex('by_room_profile',q=>q.eq('roomId',room._id).eq('profileId',profileId)).unique()
 if(!profile||!link)return false
 if(row.kind==='request_received'){
  if(recipientId!==undefined)return false
  const user=await authComponent.getAnyUserById(ctx,profile.authUserId)
  return !!user?.emailVerified&&user.email.trim().toLowerCase()===row.to
 }
 // Legacy email-keyed admin notices cannot prove the original recipient's identity.
 if(!recipientId||recipientId.includes('@')||process.env.ADC_STAGING_ADMIN_UI!=='true'||process.env.ADC_STAGING_CMS!=='true')return false
 const membership=await ctx.db.query('stagingAdminMemberships').withIndex('by_user_room',q=>q.eq('authUserId',recipientId).eq('roomId',room._id)).unique()
 if(!membership||membership.revokedAt!==undefined||!membership.capabilities.some(c=>c==='access:manage'||c==='investors:read'))return false
 const user=await authComponent.getAnyUserById(ctx,recipientId)
 return !!user?.emailVerified&&user.email.trim().toLowerCase()===row.to
}
// Verify the same effective room/document/NDA policy as the investor portal.
export async function documentNoticeRecipient(ctx:MutationCtx,roomId:Id<'rooms'>,versionId:Id<'documentVersions'>,authUserId:string){
 if(process.env.ADC_CONVEX_PORTAL_ENABLED!=='true'||process.env.ADC_CONVEX_DOCUMENTS_ENABLED!=='true')return null
 try{
  const room=await ctx.db.get(roomId),version=await ctx.db.get(versionId)
  if(!room||!version||version.roomId!==roomId||version.state!=='published'||version.scanStatus!=='clean')return null
  const doc=await ctx.db.get(version.documentId)
  if(!doc||doc.roomId!==roomId||doc.status!=='published'||doc.currentVersionId!==versionId)return null
  const user=await authComponent.getAnyUserById(ctx,authUserId)
  if(!user?.emailVerified)return null
  const grants=await grantsFor(ctx,authUserId,roomId),nda=await acceptance(ctx,authUserId,roomId,room.ndaVersion),now=Date.now()
  if(!permits(authUserId,room,grants,now,'room:read',undefined,nda)||!permits(authUserId,room,grants,now,'document:read',doc._id,nda))return null
  return {email:user.email.trim().toLowerCase()}
 }catch{return null}
}
// The thread owner and the current effective room/NDA policy determine the recipient.
export async function qaNoticeRecipient(ctx:MutationCtx,roomId:Id<'rooms'>,questionId:Id<'questions'>){
 if(process.env.ADC_CONVEX_PORTAL_ENABLED!=='true'||process.env.ADC_CONVEX_QA_ENABLED!=='true')return null
 try{
  const thread=await ctx.db.get(questionId),room=await ctx.db.get(roomId)
  if(!thread||thread.roomId!==roomId||!room)return null
  const user=await authComponent.getAnyUserById(ctx,thread.authUserId)
  if(!user?.emailVerified)return null
  const grants=await grantsFor(ctx,thread.authUserId,roomId),nda=await acceptance(ctx,thread.authUserId,roomId,room.ndaVersion)
  return permits(thread.authUserId,room,grants,Date.now(),'room:read',undefined,nda)?{email:user.email.trim().toLowerCase()}:null
 }catch{return null}
}
export const claim=internalMutation({args:{id:v.id('emailOutbox')},handler:async(ctx,a)=>{
 const row=await ctx.db.get(a.id);if(!row||row.status!=='pending'||row.nextAttemptAt>Date.now()+1000)return null
 if(cycleAttempts(row)>=MAX_ATTEMPTS){await ctx.db.patch(row._id,{status:'failed',lastError:'Limite de tentatives atteinte',inviteToken:undefined});return null}
 let content={subject:row.subject,html:row.html,text:row.text}
 if(row.kind==='access_granted'||row.kind==='request_received'||row.kind==='new_request'){
  content=render(row.kind,{})
  const allowed=await (row.kind==='access_granted'?accessNoticeAllowed(ctx,row):requestNoticeAllowed(ctx,row)).catch(()=>false)
  if(!allowed){await ctx.db.patch(row._id,{...content,status:'failed',lastError:'Notification indisponible',inviteToken:undefined});return null}
 }
 if(row.kind==='document_published'){
  const [prefix,versionKey,userId,...extra]=row.key.split(':')
  const versionId=versionKey?ctx.db.normalizeId('documentVersions',versionKey):null
  const recipient=prefix==='document_published'&&!extra.length&&row.roomId&&versionId&&userId?await documentNoticeRecipient(ctx,row.roomId,versionId,userId):null
  // Regenerate even legacy queued content. Never send a stored document title.
  content=render('document_published',{})
  if(!recipient||recipient.email!==row.to){await ctx.db.patch(row._id,{...content,status:'failed',lastError:'Accès documentaire indisponible',inviteToken:undefined});return null}
 }
 if(row.kind==='qa_answer'){
  const [prefix,threadKey,revision,...extra]=row.key.split(':')
  const questionId=threadKey?ctx.db.normalizeId('questions',threadKey):null
  const recipient=prefix==='qa_answer'&&!extra.length&&revision&&/^\d+$/.test(revision)&&row.roomId&&questionId?await qaNoticeRecipient(ctx,row.roomId,questionId):null
  content=render('qa_answer',{})
  if(!recipient||recipient.email!==row.to){await ctx.db.patch(row._id,{...content,status:'failed',lastError:'Accès Q&A indisponible',inviteToken:undefined});return null}
 }
 if(row.kind==='admin_invite'){
  const now=Date.now(),window=await ctx.db.query('adminInviteOtpWindows').withIndex('by_email',q=>q.eq('email',row.to)).unique()
  if(window&&window.holdUntil>now){
   // Deferral is not a delivery attempt; keep the retry budget intact.
   // Recheck at most once per minute so a settled or cancelled reservation
   // can shorten the initial conservative crash window.
   const next=Math.min(window.holdUntil,now+60_000)
   await ctx.db.patch(row._id,{nextAttemptAt:next})
   await ctx.scheduler.runAfter(next-now,internal.outbox.deliver,{id:row._id})
   return null
  }
  const reservation={email:row.to,ownerId:row._id,attempt:row.attempts+1,holdUntil:now+OTP_CRASH_WINDOW_MS}
  if(window)await ctx.db.patch(window._id,reservation)
  else await ctx.db.insert('adminInviteOtpWindows',reservation)
 }
 await ctx.db.patch(row._id,{...content,status:'sending',attempts:row.attempts+1,nextAttemptAt:Date.now()});return {key:row.key,to:row.to,kind:row.kind,...content,roomId:row.roomId,attempts:row.attempts+1,inviteToken:row.inviteToken}
}})
export const settle=internalMutation({args:{id:v.id('emailOutbox'),ok:v.boolean(),providerId:v.optional(v.string()),error:v.optional(v.string()),retryable:v.boolean(),attempt:v.number(),otpNotIssued:v.optional(v.boolean())},handler:async(ctx,a)=>{
 const row=await ctx.db.get(a.id);if(!row||row.status!=='sending'||a.attempt!==row.attempts)return
 if(row.kind==='admin_invite'){
  const window=await ctx.db.query('adminInviteOtpWindows').withIndex('by_email',q=>q.eq('email',row.to)).unique()
  if(window&&window.ownerId===row._id&&window.attempt===a.attempt){
   if(a.otpNotIssued&&!a.ok)await ctx.db.delete(window._id)
   else await ctx.db.patch(window._id,{holdUntil:Date.now()+OTP_SETTLED_WINDOW_MS})
  }
 }
 if(a.ok){await ctx.db.patch(row._id,{status:'sent',sentAt:Date.now(),providerId:a.providerId,lastError:undefined,inviteToken:undefined});return}
 const count=cycleAttempts(row),again=a.retryable&&count<MAX_ATTEMPTS,delay=BACKOFF[Math.max(0,Math.min(count-1,BACKOFF.length-1))]!
 await ctx.db.patch(row._id,{status:again?'pending':'failed',inviteToken:again?row.inviteToken:undefined,lastError:(a.error??'Erreur inconnue').slice(0,300),nextAttemptAt:Date.now()+delay})
 if(again)await ctx.scheduler.runAfter(delay,internal.outbox.deliver,{id:row._id})
}})
export const investorInvitationForDelivery=internalQuery({args:{key:v.string(),to:v.string(),roomId:v.optional(v.id('rooms'))},handler:async(ctx,a)=>{
 if(!a.key.startsWith('investor_invite:'))return null
 const id=ctx.db.normalizeId('accessLinks',a.key.slice('investor_invite:'.length)),link=id?await ctx.db.get(id):null
 if(!link||link.roomId!==a.roomId||link.email!==a.to||link.revokedAt!==undefined||link.expiresAt<=Date.now()||link.uses>=link.maxUses)return null
 const room=await ctx.db.get(link.roomId);if(!roomCredentialOpen(room,link))return null
 return {until:new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(link.expiresAt)}
}})
export const invitationForDelivery=internalQuery({args:{key:v.string(),to:v.string(),roomId:v.optional(v.id('rooms'))},handler:async(ctx,a)=>{
 if(!a.key.startsWith('admin_invite:'))return null
 const id=ctx.db.normalizeId('adminInvites',a.key.slice('admin_invite:'.length))
 const invite=id?await ctx.db.get(id):null
 if(!invite||invite.roomId!==a.roomId||invite.email!==a.to||invite.revokedAt!==undefined||invite.acceptedAt!==undefined||invite.expiresAt<=Date.now())return null
 const room=await ctx.db.get(invite.roomId);if(!invitationRoomOpen(room,invite))return null
 return {expires:new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(invite.expiresAt)}
}})
// A stale action cannot proceed after recovery or manual retry. This is a
// last-moment fence, not an atomic transaction with the external provider.
export const ownsAttempt=internalMutation({args:{id:v.id('emailOutbox'),attempt:v.number()},returns:v.boolean(),handler:async(ctx,a)=>{
 const row=await ctx.db.get(a.id)
 if(!row||row.status!=='sending'||row.attempts!==a.attempt||row.nextAttemptAt+LEASE_MS<=Date.now())return false
 if(row.kind!=='admin_invite')return true
 const window=await ctx.db.query('adminInviteOtpWindows').withIndex('by_email',q=>q.eq('email',row.to)).unique()
 return !!window&&window.ownerId===row._id&&window.attempt===a.attempt&&window.holdUntil>Date.now()
}})
export const deliver=internalAction({args:{id:v.id('emailOutbox')},handler:async(ctx,a)=>{
 const job=await ctx.runMutation(internal.outbox.claim,{id:a.id});if(!job)return
 const key=process.env.RESEND_API_KEY,from=process.env.MAIL_FROM
 if(!key||!from){await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:'Service e-mail non configuré',retryable:true,otpNotIssued:true});return}
 try{
  let content={subject:job.subject,html:job.html,text:job.text},deliveryKey=job.key
  if(job.kind==='investor_invite'){
   const details=await ctx.runQuery(internal.outbox.investorInvitationForDelivery,{key:job.key,to:job.to,roomId:job.roomId})
   if(!details||!job.inviteToken){await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:'Invitation inactive',retryable:false});return}
   content={subject:'Invitation privée — ADC Investor Room',...transactionalEmail(site(),{kicker:'INVITATION · INVESTISSEURS',title:'Votre invitation privée.',lead:'African Digit Consulting vous invite à consulter un espace privé. Connectez-vous avec la même adresse e-mail. Votre lien expire le '+details.until+'.',cta:{label:'Accepter l’invitation',path:'/invite#'+job.inviteToken},note:'Lien personnel, réservé à votre adresse. Ne le transférez pas.'})}
  }
  if(job.kind==='admin_invite'){
   if(!await ctx.runMutation(internal.outbox.ownsAttempt,{id:a.id,attempt:job.attempts}))return
   const invite=await ctx.runQuery(internal.outbox.invitationForDelivery,{key:job.key,to:job.to,roomId:job.roomId})
   if(!invite){await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:'Invitation inactive',retryable:false,otpNotIssued:true});return}
   let captured=''
   const auth=createAuth(ctx,undefined,async(email,otp)=>{if(email!==job.to)throw Error('Unexpected recipient');captured=otp})
   await auth.api.sendVerificationOTP({body:{email:job.to,type:'sign-in'},headers:new Headers({origin:site()})})
   if(!captured)throw Error('Missing verification link')
   content=unifiedLoginEmail(site(),emailChallengeLink(site(),job.to,captured,'/admin'),captured,true,invite.expires)
   // Fresh token per attempt: provider idempotency is per attempt, no token persisted in outbox.
   deliveryKey=job.key+':'+job.attempts
  }
  if(job.kind==='admin_invite'||job.kind==='investor_invite'){
   const args={key:job.key,to:job.to,roomId:job.roomId}
   const active=job.kind==='admin_invite'?await ctx.runQuery(internal.outbox.invitationForDelivery,args):await ctx.runQuery(internal.outbox.investorInvitationForDelivery,args)
   if(!active){await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:'Invitation inactive',retryable:false});return}
  }
  if(!await ctx.runMutation(internal.outbox.ownsAttempt,{id:a.id,attempt:job.attempts}))return
  const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':deliveryKey.slice(0,256)},body:JSON.stringify({from,to:[job.to],...content}),signal:AbortSignal.timeout(10000)})
  if(res.ok){const body=await res.json().catch(()=>({}))as {id?:string};await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:true,providerId:body.id,retryable:false});return}
  // Provider response bodies may echo personal data or credentials; retain only the status.
  await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:job.kind==='admin_invite'&&res.status>=500?'Envoi incertain (Resend '+res.status+') : vérifier avant une nouvelle invitation':'Resend '+res.status,retryable:res.status===429||(job.kind!=='admin_invite'&&res.status>=500)})
 }catch{await ctx.runMutation(internal.outbox.settle,{id:a.id,attempt:job.attempts,ok:false,error:job.kind==='admin_invite'?'Envoi incertain : vérifier avant une nouvelle invitation':'Service de connexion ou d’envoi indisponible',retryable:job.kind!=='admin_invite'})}
}})
/** Safety net: re-schedules due pending rows and recovers rows stuck in "sending" (worker crash). */
export const sweep=internalMutation({args:{},handler:async ctx=>{
 const now=Date.now();let n=0
 for(const window of await ctx.db.query('adminInviteOtpWindows').withIndex('by_hold_until',q=>q.lte('holdUntil',now)).take(50))await ctx.db.delete(window._id)
 for(const r of await ctx.db.query('emailOutbox').withIndex('by_status_next',q=>q.eq('status','pending').lte('nextAttemptAt',now)).take(50)){await ctx.scheduler.runAfter(0,internal.outbox.deliver,{id:r._id});n++}
 for(const r of await ctx.db.query('emailOutbox') .withIndex('by_status_next',q=>q.eq('status','sending').lt('nextAttemptAt',now-LEASE_MS)).take(50)){
  // An admin code may already have reached the recipient. Never rotate it automatically after an uncertain delivery.
  if(r.kind==='admin_invite'||cycleAttempts(r)>=MAX_ATTEMPTS){await ctx.db.patch(r._id,{status:'failed',lastError:r.kind==='admin_invite'?'Envoi incertain : vérifier avant une nouvelle invitation':'Limite de tentatives atteinte',inviteToken:undefined});n++;continue}
  await ctx.db.patch(r._id,{status:'pending',nextAttemptAt:now});await ctx.scheduler.runAfter(0,internal.outbox.deliver,{id:r._id});n++
 }
 return n
}})
export const forRoom=internalQuery({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>ctx.db.query('emailOutbox').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(100)})
const emailRow=(r:Doc<'emailOutbox'>)=>({id:r._id,kind:r.kind,to:r.to,subject:r.subject,status:r.status,attempts:r.attempts,lastError:r.lastError??null,createdAt:r.createdAt,sentAt:r.sentAt??null})
export async function readEmailPage(ctx:QueryCtx,roomId:Id<'rooms'>,paginationOpts:PaginationOptions){
 if(!Number.isSafeInteger(paginationOpts.numItems)||paginationOpts.numItems<1||paginationOpts.numItems>50)throw Error('Invalid page size')
 const result=await ctx.db.query('emailOutbox').withIndex('by_room',q=>q.eq('roomId',roomId)).order('desc').paginate(paginationOpts)
 return {...result,page:result.page.map(emailRow)}
}
export const page=query({args:{roomId:v.id('rooms'),paginationOpts:paginationOptsValidator},handler:async(ctx,a)=>{
 await admin(ctx,a.roomId,'access:manage');return readEmailPage(ctx,a.roomId,a.paginationOpts)
}})
export async function readEmails(ctx:QueryCtx,a:{roomId:Id<'rooms'>}){

 return (await ctx.db.query('emailOutbox').withIndex('by_room',q=>q.eq('roomId',a.roomId)).order('desc').take(100)).map(emailRow)
}
export const list=query({args:{roomId:v.id('rooms')},handler:async(ctx,a)=>{await admin(ctx,a.roomId,'access:manage');return readEmails(ctx,a)}})
// A manual retry starts a new budget, not a new attempt sequence. An old
// action's settlement or provider idempotency key can never match a new attempt.
export async function restartFailed(ctx:MutationCtx,row:Doc<'emailOutbox'>){
 if(row.status!=='failed'||(row.kind==='investor_invite'&&!row.inviteToken))throw Error('Unavailable')
 await ctx.db.patch(row._id,{status:'pending',retryBase:row.attempts,nextAttemptAt:Date.now(),lastError:undefined})
 await ctx.scheduler.runAfter(0,internal.outbox.deliver,{id:row._id})
}
export const retry=mutation({args:{roomId:v.id('rooms'),id:v.id('emailOutbox')},handler:async(ctx,a)=>{
 const {user}=await admin(ctx,a.roomId,'access:manage');const r=await ctx.db.get(a.id);if(!r||r.roomId!==a.roomId||r.status!=='failed')throw new Error('Unavailable')
 await restartFailed(ctx,r)
 await ctx.db.insert('auditLogs',{actorId:user._id,event:'email.retry',resourceId:r._id,at:Date.now()});return {ok:true}
}})
/** Operator smoke test (CLI only): queues one real notification through the normal pipeline. */
export const smokeTest=internalMutation({args:{to:v.string(),roomId:v.id('rooms')},handler:async(ctx,a)=>{
 if(process.env.ADC_STAGING_CMS!=='true'||process.env.ADC_STAGING_ADMIN_UI!=='true'||!await ctx.db.get(a.roomId))throw Error('Unavailable')
 return enqueue(ctx,{key:'smoke:'+Date.now(),kind:'access_granted',to:a.to,roomId:a.roomId,vars:{}})
}})
