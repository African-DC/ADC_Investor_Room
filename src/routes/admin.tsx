import { createFileRoute,redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader,setResponseHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { getAuthBridge } from '../lib/auth-server'
import { AdminProblem } from '../features/admin/AdminProblem'
import { RoomRecovery } from '../features/admin/RoomRecovery'
import { safeAuthFailure } from '../lib/auth-token'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { adminCommand } from '../features/admin/contracts'
import {executeCommand} from '../features/admin/executeCommand'
import {LiveConvex,liveConvexEnabled} from '../lib/LiveConvex'
import {useConvex,useConvexAuth} from 'convex/react'
import type {ComponentProps} from 'react'
import { targetsFor,draftText } from '../features/technical/model'
import { getTechnicalSnapshot } from '../server/githubReporting'
import {lazy} from 'react'
import {DeferredPanel} from '../components/ui/DeferredPanel'
const AdminRoom=lazy(()=>import('../features/admin/AdminRoom').then(m=>({default:m.AdminRoom})))
import { useCallback } from 'react'
const MfaGate=lazy(()=>import('../features/admin/MfaGate').then(m=>({default:m.MfaGate})))
const LiveEmailLog=lazy(()=>import('../features/admin/LivePanels').then(m=>({default:m.LiveEmailLog})))
const LiveCrm=lazy(()=>import('../features/admin/LivePanels').then(m=>({default:m.LiveCrm})))
const LiveAnalytics=lazy(()=>import('../features/admin/LivePanels').then(m=>({default:m.LiveAnalytics})))
const headers=()=>({'Cache-Control':'private, no-store','Vary':'Cookie, Authorization','Referrer-Policy':'no-referrer'})
// Admin UI is allowed wherever the flag is on: every privileged Convex call enforces session-bound TOTP MFA.
// A missing capability for one panel must not break the whole back office.
const adminAllowed=()=>process.env.ADC_STAGING_ADMIN_UI==='true'
const search=z.object({roomId:z.string().max(128).optional(),restore:z.boolean().optional()})
const load=createServerFn({method:'GET'}).validator(search).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(reason=>console.info('[adc:admin] session missing',{reason}))
 if(!bridge||!adminAllowed())return null
 let stage='token'
 try{
  if(!await bridge.getToken())return {problem:'signin' as const}
  stage='bootstrap'
  const roomId=data.roomId as Id<'rooms'>|undefined
  let result=await bridge.fetchAuthQuery(api.adminPanels.bootstrap,{roomId,deferHeavy:liveConvexEnabled()})
  if(result.kind==='claim'){
   stage='invitation-claim';await bridge.fetchAuthMutation(api.team.claim,{})
   stage='bootstrap';result=await bridge.fetchAuthQuery(api.adminPanels.bootstrap,{roomId,skipClaim:true,deferHeavy:liveConvexEnabled()})
  }
  if(result.kind==='mfa')return {mfa:result.mfa} as const
  if(data.restore||result.kind==='membership'){
   const verified=result.kind==='ready'||(await bridge.fetchAuthQuery(api.mfa.status,{}))?.verified
   if(verified){
    const archivedRooms=await bridge.fetchAuthQuery(api.access.archivedRooms,{})
    if(data.restore||archivedRooms.length)return {archivedRooms} as const
   }
  }
  if(result.kind!=='ready')return {problem:'membership' as const}
  const {identity,dashboard,panels:{metrics,contacts,questions,analytics,access,team,emails,nda}}=result
  const technicalRead=dashboard.capabilities.includes('technical:read')
  const technicalTargets=technicalRead?targetsFor(process.env.ADC_GITHUB_TARGETS,dashboard.room.id):[]
  const technicalConfig=technicalRead?{enabled:process.env.ADC_GITHUB_REPORTING_ENABLED==='true',tokenPresent:!!process.env.ADC_GITHUB_READ_TOKEN}:undefined
  return {identity,dashboard:{...dashboard,metrics:metrics??[],contacts:contacts??[],questions:questions??[],analytics,access,team,emails,nda,technicalTargets,technicalConfig,uploadEnabled:process.env.ADC_UPLOAD_ENABLED==='true',manualScan:process.env.ADC_MANUAL_SCAN_ALLOWED==='true'}}
 }catch(error){
  const failure=safeAuthFailure(error)
  console.warn('[adc:admin] load failed',{stage,...failure})
  if(failure.kind==='rate-limit')return {problem:'throttled' as const}
  if(failure.kind==='mfa-required'){
   try{const mfa=await bridge.fetchAuthQuery(api.mfa.status,{});if(mfa&&!mfa.verified)return {mfa} as const}catch{/* remain fail-closed */}
  }
  return {problem:'unavailable' as const}
 }
})
const command=createServerFn({method:'POST'}).validator(adminCommand).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN
 if(!bridge||!adminAllowed()||!origin||getRequestHeader('origin')!==origin)return {ok:false}
 return executeCommand(bridge,data)
})
const history=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().max(128),profileId:z.string().max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!adminAllowed())return null
 try{return await bridge.fetchAuthQuery(api.crm.history,{roomId:data.roomId as Id<'rooms'>,profileId:data.profileId as Id<'investorProfiles'>})}catch{return null}
})
const applicantPage=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().min(1).max(128),cursor:z.string().max(8192).nullable(),search:z.string().max(180).optional()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return await bridge.fetchAuthQuery(api.admin.applicantPage,{...data,roomId:data.roomId as Id<'rooms'>})
})
const documentPageInput=z.object({roomId:z.string().min(1).max(128),cursor:z.string().max(8192).nullable(),status:z.enum(['draft','published','archived']).optional(),category:z.string().max(40).optional(),search:z.string().max(180).optional(),ids:z.array(z.string().max(64)).max(50).optional(),purpose:z.literal('finance').optional()})
const documentPage=createServerFn({method:'POST'}).validator(documentPageInput).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return await bridge.fetchAuthQuery(api.admin.documentPage,{...data,roomId:data.roomId as Id<'rooms'>})
})
const sectionHistory=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().min(1).max(128),sectionId:z.string().min(1).max(128),before:z.number().int().positive().optional(),versionId:z.string().min(1).max(128).optional()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!adminAllowed())return null
 try{return await bridge.fetchAuthQuery(api.admin.sectionHistory,{roomId:data.roomId as Id<'rooms'>,sectionId:data.sectionId as Id<'sections'>,before:data.before,versionId:data.versionId as Id<'sectionVersions'>|undefined})}catch{return null}
})
const questionRead=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().max(128),questionId:z.string().max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!adminAllowed())return null
 try{return await bridge.fetchAuthQuery(api.qa.adminRead,{roomId:data.roomId as Id<'rooms'>,questionId:data.questionId as Id<'questions'>})}catch{return null}
})
const technical=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().max(128),key:z.string().regex(/^[a-z0-9-]{1,40}$/),draft:z.boolean()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN
 if(!bridge||!origin||getRequestHeader('origin')!==origin||!adminAllowed()||process.env.ADC_GITHUB_REPORTING_ENABLED!=='true')return null
 const roomId=data.roomId as Id<'rooms'>
 try{
  const rights=await bridge.fetchAuthQuery(api.admin.technicalAccess,{roomId,slug:data.draft?'technical-'+data.key:undefined})
  if(data.draft&&!rights.canDraft)return null
  const target=targetsFor(process.env.ADC_GITHUB_TARGETS,roomId).find(t=>t.key===data.key)
  if(!target)return null
  const snapshot=await getTechnicalSnapshot(roomId,data.key)
  const current=await bridge.fetchAuthQuery(api.admin.technicalAccess,{roomId})
  if(data.draft){
   if(!current.canDraft)return null
   await bridge.fetchAuthMutation(api.admin.draft,{roomId,slug:'technical-'+target.key,category:'technology',order:target.order,...draftText(snapshot),expectedVersionId:rights.expectedVersionId,source:'GitHub REST metadata · '+target.repo+' · '+snapshot.observedAt+' · latest release and up to 30 recently updated closed PRs'})
  }
  return {snapshot,drafted:data.draft}
 }catch{return null}
})
const restoreRoom=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().min(1).max(128),expectedEpoch:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return {ok:false}
 try{return await bridge.fetchAuthMutation(api.access.restoreRoom,{roomId:data.roomId as Id<'rooms'>,expectedEpoch:data.expectedEpoch})}catch{return {ok:false}}
})
const mfaCode=z.object({code:z.string().trim().min(6).max(12)})
const sameOrigin=()=>{const origin=process.env.ADC_APP_ORIGIN;return !!origin&&getRequestHeader('origin')===origin}

const noticesRead=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().min(1).max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed())throw Error('Unavailable')
 return bridge.fetchAuthQuery(api.admin.editorialNotices,{roomId:data.roomId as Id<'rooms'>})
})
const noticeRead=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().min(1).max(128),noticeId:z.string().min(1).max(128),createdAt:z.number().finite()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return bridge.fetchAuthMutation(api.admin.readEditorialNotice,{roomId:data.roomId as Id<'rooms'>,noticeId:data.noticeId as Id<'editorialNotifications'>,createdAt:data.createdAt})
})
const recoveryKey=z.object({roomId:z.string().min(1).max(128),sectionId:z.string().min(1).max(128)})
const recoveryRead=createServerFn({method:'GET'}).validator(recoveryKey).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed())throw Error('Unavailable')
 return bridge.fetchAuthQuery(api.admin.recoveryRead,{roomId:data.roomId as Id<'rooms'>,sectionId:data.sectionId as Id<'sections'>})
})
const recoveryWrite=createServerFn({method:'POST'}).validator(recoveryKey.extend({baseVersionId:z.string().min(1).max(128),payload:z.string().max(510000),expectedUpdatedAt:z.number().finite().nullable()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return bridge.fetchAuthMutation(api.admin.recoveryWrite,{...data,roomId:data.roomId as Id<'rooms'>,sectionId:data.sectionId as Id<'sections'>,baseVersionId:data.baseVersionId as Id<'sectionVersions'>})
})
const recoveryDiscard=createServerFn({method:'POST'}).validator(recoveryKey.extend({updatedAt:z.number().finite()})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return bridge.fetchAuthMutation(api.admin.recoveryDiscard,{...data,roomId:data.roomId as Id<'rooms'>,sectionId:data.sectionId as Id<'sections'>})
})

const mfaBegin=createServerFn({method:'POST'}).handler(async()=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return null
 try{return await bridge.fetchAuthAction(api.mfa.beginEnroll,{})}catch{return null}
})
// No credentials or codes in diagnostics.
const mfaFailure=async(bridge:NonNullable<ReturnType<typeof getAuthBridge>>,stage:string)=>{
 const status=await bridge.fetchAuthQuery(api.mfa.status,{})
 const reason=!status?'session' as const:status.lockedUntil&&status.lockedUntil>Date.now()?'locked' as const:'invalid' as const
 console.info('[adc:mfa] verification not completed',{stage,reason})
 return {ok:false,reason,lockedUntil:status?.lockedUntil??null}
}
const mfaConfirm=createServerFn({method:'POST'}).validator(mfaCode).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return {ok:false,reason:'temporary' as const}
 try{if(!await bridge.getToken())return {ok:false,reason:'session' as const};const result=await bridge.fetchAuthAction(api.mfa.confirmEnroll,{code:data.code});if(result.ok)return result;return await mfaFailure(bridge,'enroll')}catch(error){console.warn('[adc:mfa] enrollment failed',safeAuthFailure(error));return {ok:false,reason:'temporary' as const}}
})
const mfaVerify=createServerFn({method:'POST'}).validator(mfaCode).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return {ok:false,reason:'temporary' as const}
 try{if(!await bridge.getToken())return {ok:false,reason:'session' as const};const result=await bridge.fetchAuthAction(api.mfa.verify,{code:data.code});if(result.ok){console.info('[adc:mfa] verification succeeded');return result}return await mfaFailure(bridge,'verify')}catch(error){console.warn('[adc:mfa] verification failed',safeAuthFailure(error));return {ok:false,reason:'temporary' as const}}
})
const linkInput=z.object({roomId:z.string().max(128),label:z.string().trim().min(1).max(120),targets:z.array(z.object({capability:z.enum(['room:read','section:read','document:read','document:download']),resourceId:z.string().max(128).optional()})).min(1).max(50),email:z.string().email().max(254).optional(),startsAt:z.number().finite(),expiresAt:z.number().finite(),grantUntil:z.number().finite().optional(),maxUses:z.number().int().min(1).max(500)})
const createLink=createServerFn({method:'POST'}).validator(linkInput).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN;if(!bridge||!adminAllowed()||!sameOrigin()||!origin)return null
 try{const r=await bridge.fetchAuthAction(api.access.createLink,{...data,roomId:data.roomId as Id<'rooms'>});return r?{url:origin+'/invite#'+r.token,link:{id:r.id,label:data.label.trim(),targets:data.targets,email:data.email?.toLowerCase()??null,startsAt:data.startsAt,expiresAt:data.expiresAt,grantUntil:data.grantUntil??null,maxUses:data.maxUses,uses:0,active:data.startsAt<=Date.now()&&data.expiresAt>Date.now(),revoked:false}}:null}catch(error){console.warn('[adc:admin] link creation failed',safeAuthFailure(error));return null}
})
const reviewUrl=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().max(128),documentId:z.string().max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return null
 try{return await bridge.fetchAuthQuery(api.documents.reviewUrl,{roomId:data.roomId as Id<'rooms'>,documentId:data.documentId as Id<'documents'>})}catch{return null}
})
const uploadImage=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().max(128),dataUrl:z.string().max(900000),width:z.number().int().min(1).max(4000),height:z.number().int().min(1).max(4000)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())return null
 try{return await bridge.fetchAuthMutation(api.media.upload,{...data,roomId:data.roomId as Id<'rooms'>})}catch{return null}
})
const verifySession=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!adminAllowed())return {kind:'denied' as const}
 try{
  if(!await bridge.getToken())return {kind:'denied' as const}
  const result=await bridge.fetchAuthQuery(api.admin.sessionCheck,{roomId:data.roomId as Id<'rooms'>})
  return {kind:'verified' as const,capabilities:result.capabilities}
 }catch(error){
  const failure=safeAuthFailure(error)
  if(failure.kind==='mfa-required'||failure.kind==='unauthenticated')return {kind:'denied' as const}
  console.warn('[adc:admin] heartbeat failed',failure)
  return {kind:'temporary' as const}
 }
})
const touch=createServerFn({method:'POST'}).handler(async()=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge();if(!bridge||!adminAllowed()||!sameOrigin())throw Error('Unavailable')
 return bridge.fetchAuthMutation(api.mfa.touch,{})
})
export const Route=createFileRoute('/admin')({headers,validateSearch:search,beforeLoad:async({search})=>{
 const state=await load({data:search});if(!state)throw redirect({to:'/connexion',search:{next:'/admin'}});return {state}
},component:Page})
function Page(){const {state}=Route.useRouteContext();if(state.problem)return <AdminProblem problem={state.problem}/>;if(state.archivedRooms)return <RoomRecovery rooms={state.archivedRooms} restore={room=>restoreRoom({data:{roomId:room.id,expectedEpoch:room.epoch}})}/>;if(state.mfa)return <DeferredPanel><MfaGate status={state.mfa} begin={()=>mfaBegin()} confirm={code=>mfaConfirm({data:{code}})} verify={code=>mfaVerify({data:{code}})}/></DeferredPanel>;return <DeferredPanel><AdminTransport loadApplicantPage={input=>applicantPage({data:{...input,roomId:state.dashboard.room.id}})} loadDocumentPage={input=>documentPage({data:{...input,roomId:state.dashboard.room.id}})} uploadImage={f=>uploadImage({data:{...f,roomId:state.dashboard.room.id}})} reviewUrl={documentId=>reviewUrl({data:{roomId:state.dashboard.room.id,documentId}})} createLink={d=>createLink({data:{...d,roomId:state.dashboard.room.id}})} key={state.dashboard.room.id} initial={state} verifySession={()=>verifySession({data:{roomId:state.dashboard.room.id}})} touch={()=>touch()} reload={async()=>{const next=await load({data:{roomId:state.dashboard.room.id}});if(next?.problem==='throttled')throw Error('rate-limit');if(next?.problem==='unavailable')throw Error('Temporary refresh failure');return next&&!next.mfa&&!next.problem&&!next.archivedRooms?next:null}} command={data=>command({data})} notifications={{load:()=>noticesRead({data:{roomId:state.dashboard.room.id}}),markRead:(noticeId,createdAt)=>noticeRead({data:{roomId:state.dashboard.room.id,noticeId,createdAt}})}} recovery={{read:sectionId=>recoveryRead({data:{roomId:state.dashboard.room.id,sectionId}}),write:(sectionId,baseVersionId,payload,expectedUpdatedAt)=>recoveryWrite({data:{roomId:state.dashboard.room.id,sectionId,baseVersionId,payload,expectedUpdatedAt}}),discard:(sectionId,updatedAt)=>recoveryDiscard({data:{roomId:state.dashboard.room.id,sectionId,updatedAt}})}} sectionHistory={(sectionId,before,versionId)=>sectionHistory({data:{roomId:state.dashboard.room.id,sectionId,before,versionId}})} history={profileId=>history({data:{roomId:state.dashboard.room.id,profileId}})} questionRead={questionId=>questionRead({data:{roomId:state.dashboard.room.id,questionId}})} technical={(key,draft)=>technical({data:{roomId:state.dashboard.room.id,key,draft}})}/></DeferredPanel>}
function AdminTransport(props:ComponentProps<typeof AdminRoom>){
 if(!liveConvexEnabled())return <AdminRoom {...props}/>
 return <LiveConvex><SocketAdmin {...props}/></LiveConvex>
}
function SocketAdmin(props:ComponentProps<typeof AdminRoom>){
 const client=useConvex(),auth=useConvexAuth(),roomId=props.initial.dashboard.room.id as Id<'rooms'>
 const ready=auth.isAuthenticated&&!auth.isLoading
 const verifySession:NonNullable<ComponentProps<typeof AdminRoom>['verifySession']>=async()=>{
  if(!ready)return {kind:'temporary'}
  try{const result=await client.query(api.admin.sessionCheck,{roomId,nonce:Date.now()});return {kind:'verified',capabilities:result.capabilities}}
  catch(error){const failure=safeAuthFailure(error);return {kind:failure.kind==='mfa-required'||failure.kind==='unauthenticated'?'denied':'temporary'}}
 }
 const subscribeSession=useCallback<NonNullable<ComponentProps<typeof AdminRoom>['subscribeSession']>>(onResult=>{
  if(!ready)return ()=>{}
  const watch=client.watchQuery(api.admin.sessionCheck,{roomId})
  const update=()=>{try{const value=watch.localQueryResult();if(value)onResult({kind:'verified',capabilities:value.capabilities})}catch(error){const failure=safeAuthFailure(error);onResult({kind:failure.kind==='mfa-required'||failure.kind==='unauthenticated'?'denied':'temporary'})}}
  const stop=watch.onUpdate(update);update();return stop
 },[client,ready,roomId])
 const reload:ComponentProps<typeof AdminRoom>['reload']=async()=>{
  if(!ready)throw Error('Connection unavailable')
  const result=await client.query(api.adminPanels.bootstrap,{roomId,skipClaim:true,nonce:Date.now(),deferHeavy:true})
  if(result.kind!=='ready')return null
  const {identity,dashboard,panels}=result
  return {identity,dashboard:{...props.initial.dashboard,...dashboard,...panels,metrics:panels.metrics??[],contacts:panels.contacts??[],questions:panels.questions??[]}}
 }
 const subscribeNotices=useCallback<NonNullable<NonNullable<ComponentProps<typeof AdminRoom>['notifications']>['subscribe']>>(onResult=>{
  if(!ready){onResult(null);return ()=>{}}
  const watch=client.watchQuery(api.admin.editorialNotices,{roomId})
  const update=()=>{try{const value=watch.localQueryResult();if(value)onResult(value)}catch{onResult(null)}}
  const stop=watch.onUpdate(update);update();return stop
 },[client,ready,roomId])
 return <AdminRoom {...props} loadApplicantPage={async input=>{if(!ready)throw Error('Connection unavailable');return client.query(api.admin.applicantPage,{...input,roomId})}} loadDocumentPage={async input=>{if(!ready)throw Error('Connection unavailable');return client.query(api.admin.documentPage,{...input,roomId})}} notifications={{load:async()=>{if(!ready)throw Error('Unavailable');return client.query(api.admin.editorialNotices,{roomId})},markRead:async (noticeId,createdAt)=>{if(!ready)throw Error('Unavailable');return client.mutation(api.admin.readEditorialNotice,{roomId,noticeId:noticeId as Id<'editorialNotifications'>,createdAt})},subscribe:subscribeNotices}} investorEmailInvitesEnabled verifySession={verifySession} subscribeSession={subscribeSession} reload={reload}
   uploadImage={async file=>{if(!ready)return null;try{return await client.mutation(api.media.upload,{roomId,...file})}catch(error){console.warn('[adc:media] upload failed',safeAuthFailure(error));return null}}}
   renderEmails={panel=><LiveEmailLog {...panel}/>}
   renderCrm={panel=><LiveCrm {...panel}/>}
   renderAnalytics={id=><LiveAnalytics roomId={id}/>}
   createLink={async input=>{if(!ready)return null;const parsed=linkInput.safeParse({...input,roomId});if(!parsed.success)return null;const data=parsed.data;try{const r=await client.action(api.access.createLink,{...data,roomId});return r?{url:location.origin+'/invite#'+r.token,link:{id:r.id,label:data.label,targets:data.targets,email:data.email?.toLowerCase()??null,startsAt:data.startsAt,expiresAt:data.expiresAt,grantUntil:data.grantUntil??null,maxUses:data.maxUses,uses:0,active:data.startsAt<=Date.now()&&data.expiresAt>Date.now(),revoked:false}}:null}catch{return null}}}
   
   touch={async()=>{if(!ready)throw Error('Connection unavailable');return client.mutation(api.mfa.touch,{})}}
   command={async data=>{if(!ready)return {ok:false,reason:'connection-pending'};return executeCommand({fetchAuthMutation:(m,args)=>client.mutation(m,args)},data)}}/>
}
