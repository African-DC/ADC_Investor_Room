import { createFileRoute,redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader,setResponseHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { getAuthBridge } from '../lib/auth-server'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { selectPassages } from '../server/intelligence'
import { unchanged } from '../features/intelligence/retrieval'
import type { Answer } from '../features/intelligence/retrieval'
import { InvestorRoom } from '../features/portal/InvestorRoom'
import {LiveConvex,liveConvexEnabled} from '../lib/LiveConvex'
import {useConvex,useConvexAuth} from 'convex/react'
import type {ComponentProps} from 'react'
const headers=()=>({'Cache-Control':'private, no-store','Vary':'Cookie, Authorization','Referrer-Policy':'no-referrer'})
const roomSearch=z.object({roomId:z.string().max(128).optional(),adminPreview:z.boolean().optional()})
const getAdminPreview=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().min(1).max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||process.env.ADC_STAGING_ADMIN_UI!=='true')return null
 try{if(!await bridge.getToken())return null;const result=await bridge.fetchAuthQuery(api.admin.publishedPreview,{roomId:data.roomId as Id<'rooms'>});return result?{...result,documents:process.env.ADC_DOCUMENTS_ENABLED==='true'?result.documents:[],documentPage:process.env.ADC_DOCUMENTS_ENABLED==='true'?result.documentPage:{cursor:null,done:true},metrics:[],qaEnabled:false,questions:[],analytics:null,aiEnabled:false,aiExternal:false}:null}catch{return null}
})
const documentPageArgs=z.object({roomId:z.string().min(1).max(128),cursor:z.string().min(1).max(8192)})
const documentRefsArgs=z.object({roomId:z.string().min(1).max(128),documentIds:z.array(z.string().max(128)).max(100)})
const adminPreviewPage=createServerFn({method:'GET'}).validator(documentPageArgs).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||process.env.ADC_STAGING_ADMIN_UI!=='true'||process.env.ADC_DOCUMENTS_ENABLED!=='true'||!await bridge.getToken())throw Error('Documents unavailable')
 return await bridge.fetchAuthQuery(api.admin.publishedPreviewPage,{roomId:data.roomId as Id<'rooms'>,cursor:data.cursor})
})
const adminPreviewRefs=createServerFn({method:'POST'}).validator(documentRefsArgs).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!process.env.ADC_APP_ORIGIN||getRequestHeader('origin')!==process.env.ADC_APP_ORIGIN||process.env.ADC_STAGING_ADMIN_UI!=='true'||process.env.ADC_DOCUMENTS_ENABLED!=='true'||!await bridge.getToken())throw Error('Documents unavailable')
 return await bridge.fetchAuthQuery(api.admin.publishedPreviewRefs,{roomId:data.roomId as Id<'rooms'>,documentIds:data.documentIds})
})
const documentPage=createServerFn({method:'GET'}).validator(documentPageArgs).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_DOCUMENTS_ENABLED!=='true'||!await bridge.getToken())throw Error('Documents unavailable')
 return await bridge.fetchAuthQuery(api.documents.listPage,{roomId:data.roomId as Id<'rooms'>,cursor:data.cursor})
})
const documentRefs=createServerFn({method:'POST'}).validator(documentRefsArgs).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||!process.env.ADC_APP_ORIGIN||getRequestHeader('origin')!==process.env.ADC_APP_ORIGIN||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_DOCUMENTS_ENABLED!=='true'||!await bridge.getToken())throw Error('Documents unavailable')
 return await bridge.fetchAuthQuery(api.documents.resolveItems,{roomId:data.roomId as Id<'rooms'>,documentIds:data.documentIds})
})
const getOverview=createServerFn({method:'GET'}).validator(roomSearch).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||process.env.ADC_PORTAL_ENABLED!=='true')return null
 try{if(!await bridge.getToken())return null;const overview=await bridge.fetchAuthQuery(api.portal.overview,{roomId:data.roomId as Id<'rooms'>|undefined});if(!overview)return null;const documentPage=overview.room&&!overview.nda&&process.env.ADC_DOCUMENTS_ENABLED==='true'?await bridge.fetchAuthQuery(api.documents.listPage,{roomId:overview.room.id,cursor:null}):{items:[],cursor:null,done:true};const metrics=overview.room&&!overview.nda&&process.env.ADC_FINANCE_ENABLED==='true'?await bridge.fetchAuthQuery(api.finance.published,{roomId:overview.room.id}):[];const qaEnabled=!!overview.room&&!overview.nda&&process.env.ADC_QA_ENABLED==='true';const questions=qaEnabled&&overview.room?await bridge.fetchAuthQuery(api.qa.list,{roomId:overview.room.id}):[];const analytics=overview.room&&!overview.nda&&process.env.ADC_ANALYTICS_ENABLED==='true'?await bridge.fetchAuthQuery(api.analytics.settings,{roomId:overview.room.id}):null;return {...overview,documents:documentPage.items,documentPage:{cursor:documentPage.cursor,done:documentPage.done},metrics,qaEnabled,questions,analytics,transportFlags:{documents:process.env.ADC_DOCUMENTS_ENABLED==='true',finance:process.env.ADC_FINANCE_ENABLED==='true',qa:process.env.ADC_QA_ENABLED==='true',analytics:process.env.ADC_ANALYTICS_ENABLED==='true',ai:process.env.ADC_AI_ENABLED==='true'},aiEnabled:!!overview.room&&!overview.nda&&process.env.ADC_AI_ENABLED==='true',aiExternal:process.env.ADC_AI_GATEWAY_APPROVED==='true'&&process.env.VERCEL_ENV!=='production'}}catch{throw Error('Temporary portal refresh failure')}
})
const accept=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().max(128),version:z.string().max(100),accepted:z.literal(true)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const expected=process.env.ADC_APP_ORIGIN
 if(!expected||getRequestHeader('origin')!==expected||process.env.ADC_PORTAL_ENABLED!=='true')return {ok:false}
 const bridge=getAuthBridge();if(!bridge)return {ok:false}
 try{return await bridge.fetchAuthMutation(api.portal.acceptNda,{...data,roomId:data.roomId as Id<'rooms'>})}catch{return {ok:false}}
})
const questionRead=createServerFn({method:'GET'}).validator(z.object({roomId:z.string().max(128),questionId:z.string().max(128)})).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge()
 if(!bridge||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_QA_ENABLED!=='true')return null
 try{return await bridge.fetchAuthQuery(api.qa.read,{roomId:data.roomId as Id<'rooms'>,questionId:data.questionId as Id<'questions'>})}catch{return null}
})
const questionSend=createServerFn({method:'POST'}).validator(z.discriminatedUnion('kind',[z.object({kind:z.literal('ask'),roomId:z.string().max(128),subject:z.string().trim().min(1).max(180),body:z.string().trim().min(1).max(4000)}),z.object({kind:z.literal('reply'),roomId:z.string().max(128),questionId:z.string().max(128),body:z.string().trim().min(1).max(4000)})])).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN
 if(!bridge||!origin||getRequestHeader('origin')!==origin||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_QA_ENABLED!=='true')return {ok:false}
 const roomId=data.roomId as Id<'rooms'>
 try{return data.kind==='ask'?await bridge.fetchAuthMutation(api.qa.ask,{roomId,subject:data.subject,body:data.body}):await bridge.fetchAuthMutation(api.qa.reply,{roomId,questionId:data.questionId as Id<'questions'>,body:data.body})}catch{return {ok:false}}
})
const engagement=createServerFn({method:'POST'}).validator(z.discriminatedUnion('kind',[z.object({kind:z.literal('consent'),roomId:z.string().max(128),allowed:z.boolean()}),z.object({kind:z.literal('section'),roomId:z.string().max(128),sectionId:z.string().max(128)})])).handler(async({data})=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN
 if(!bridge||!origin||getRequestHeader('origin')!==origin||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_ANALYTICS_ENABLED!=='true')return {ok:false}
 const roomId=data.roomId as Id<'rooms'>
 try{return data.kind==='consent'?await bridge.fetchAuthMutation(api.analytics.consent,{roomId,allowed:data.allowed}):await bridge.fetchAuthMutation(api.analytics.sectionOpen,{roomId,sectionId:data.sectionId as Id<'sections'>})}catch{return {ok:false}}
})
const askIntelligence=createServerFn({method:'POST'}).validator(z.object({roomId:z.string().max(128),question:z.string().trim().min(3).max(600),lang:z.enum(['fr','en']),externalConsent:z.boolean()})).handler(async({data}):Promise<Answer>=>{
 setResponseHeaders(new Headers(headers()))
 const bridge=getAuthBridge(),origin=process.env.ADC_APP_ORIGIN
 const unavailable:Answer={status:'unavailable',sources:[]},empty:Answer={status:'no_evidence',sources:[]}
 if(!bridge||!origin||getRequestHeader('origin')!==origin||process.env.ADC_PORTAL_ENABLED!=='true'||process.env.ADC_AI_ENABLED!=='true')return unavailable
 const roomId=data.roomId as Id<'rooms'>,args={roomId,question:data.question,lang:data.lang,includeFinance:process.env.ADC_FINANCE_ENABLED==='true'}
 try{
  const quota=await bridge.fetchAuthMutation(api.intelligence.quota,{roomId})
  if(!quota.ok)return quota.limit?{status:'limit',sources:[]}:unavailable
  const candidates=await bridge.fetchAuthQuery(api.intelligence.sources,args)
  if(!candidates)return unavailable
  if(!candidates.length)return empty
  const selected=await selectPassages(data.question,candidates,data.externalConsent)
  if(!selected.length)return empty
  const current=await bridge.fetchAuthQuery(api.intelligence.sources,args)
  if(!current||!unchanged(selected,current))return unavailable
  return {status:'ok',sources:selected.map(({sectionId,title,text,kind})=>({sectionId,title,text,kind}))}
 }catch{return unavailable}
})
export const Route=createFileRoute('/investor')({headers,validateSearch:roomSearch,beforeLoad:async({search})=>{
 if(search.adminPreview){const preview=search.roomId?await getAdminPreview({data:{roomId:search.roomId}}):null;return {overview:null,adminPreview:preview,previewRequested:true as const}}
 const data=await getOverview({data:search});if(!data)throw redirect({to:'/connexion',search:{next:'/investor'}});return {overview:data,adminPreview:null,previewRequested:false as const}
},component:Page})
function Page(){
 const {overview,adminPreview,previewRequested}=Route.useRouteContext()
 if(previewRequested){if(!adminPreview)return <main className="dr-empty"><h1>Aperçu indisponible</h1><p>Vérifiez votre session administrative et vos droits de rédaction ou de relecture.</p><a className="dr-btn" href="/admin">Retour à l’administration</a></main>;return <InvestorRoom key={'admin-preview-'+adminPreview.room.id} adminPreview initial={adminPreview} loadDocuments={(roomId,cursor)=>adminPreviewPage({data:{roomId,cursor}})} resolveDocuments={(roomId,documentIds)=>adminPreviewRefs({data:{roomId,documentIds}})} refresh={id=>id?getAdminPreview({data:{roomId:id}}):Promise.resolve(null)} acceptNda={async()=>({ok:false})} questionRead={async()=>null} questionSend={async()=>({ok:false})} engagement={async()=>({ok:false})} intelligence={async()=>({status:'unavailable',sources:[]})}/>}
 if(!overview)return null
 return <InvestorTransport flags={overview.transportFlags} key={overview.room?.id??'none'} initial={overview} loadDocuments={overview.transportFlags.documents?(roomId,cursor)=>documentPage({data:{roomId,cursor}}):undefined} resolveDocuments={overview.transportFlags.documents?(roomId,documentIds)=>documentRefs({data:{roomId,documentIds}}):undefined} refresh={roomId=>getOverview({data:{roomId}})} acceptNda={(roomId,version)=>accept({data:{roomId,version,accepted:true}})} questionRead={(roomId,questionId)=>questionRead({data:{roomId,questionId}})} engagement={(data)=>engagement({data})} intelligence={data=>askIntelligence({data})} questionSend={(roomId,a)=>a.kind==='close'?Promise.resolve({ok:false}):questionSend({data:{...a,roomId}})}/>
}

type InvestorFlags={documents:boolean;finance:boolean;qa:boolean;analytics:boolean;ai:boolean}
type InvestorProps=ComponentProps<typeof InvestorRoom>&{flags:InvestorFlags}
function InvestorTransport(props:InvestorProps){
 if(!liveConvexEnabled())return <InvestorRoom {...props}/>
 return <LiveConvex><SocketInvestor {...props}/></LiveConvex>
}
function SocketInvestor({flags,...props}:InvestorProps){
 const client=useConvex(),auth=useConvexAuth(),ready=auth.isAuthenticated&&!auth.isLoading
 const refresh:InvestorProps['refresh']=async id=>{
  if(!ready)throw Error('Connection unavailable')
  const overview=await client.query(api.portal.overview,{roomId:id as Id<'rooms'>|undefined,nonce:Date.now()})
  if(!overview)return null
  const roomId=overview.room?.id,allowed=!!roomId&&!overview.nda
  const [documentPage,metrics,questions,analytics]=await Promise.all([
   roomId&&allowed&&flags.documents?client.query(api.documents.listPage,{roomId,cursor:null}):{items:[],cursor:null,done:true},
   roomId&&allowed&&flags.finance?client.query(api.finance.published,{roomId}):[],
   roomId&&allowed&&flags.qa?client.query(api.qa.list,{roomId}):[],
   roomId&&allowed&&flags.analytics?client.query(api.analytics.settings,{roomId}):null
  ])
  return {...overview,documents:documentPage.items,documentPage:{cursor:documentPage.cursor,done:documentPage.done},metrics,questions,analytics,qaEnabled:allowed&&flags.qa,aiEnabled:allowed&&flags.ai,aiExternal:props.initial.aiExternal}
 }
 return <InvestorRoom {...props} refresh={refresh} loadDocuments={flags.documents?async(roomId,cursor)=>{if(!ready)throw Error('Connection unavailable');return await client.query(api.documents.listPage,{roomId:roomId as Id<'rooms'>,cursor})}:undefined} resolveDocuments={flags.documents?async(roomId,documentIds)=>{if(!ready)throw Error('Connection unavailable');return await client.query(api.documents.resolveItems,{roomId:roomId as Id<'rooms'>,documentIds})}:undefined}/>
}
