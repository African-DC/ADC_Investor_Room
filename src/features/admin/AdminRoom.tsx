import { useEffect,useRef,useState,lazy,type ReactNode } from 'react'
import { DeferredPanel } from '../../components/ui/DeferredPanel'
import { authClient } from '../../lib/auth-client'
import { sameCapabilities,canVerify,MAX_UNVERIFIED_MS,TOUCH_INTERVAL_MS } from './sessionPolicy'

import type { Question,Thread } from '../qa/Questions'

import type { TechnicalConfig,TechnicalTarget,TechnicalResult } from '../technical/TechnicalPanel'

import type { AnalyticsResult } from '../analytics/AnalyticsPanel'

import type { Contact,HistoryEvent } from '../crm/CrmBoard'






import type { Invite } from './TeamPanel'


import type { NdaState } from './NdaPanel'
import { LayoutDashboard,PanelsTopLeft,FolderLock,KeyRound,Contact2,MessagesSquare,Landmark,BarChart3,GitBranch,ShieldCheck,ShieldAlert,LogOut,Menu,Search,Eye,FileText,FileClock,Globe2,UserPlus,Users,Link2,ChevronRight,CheckCircle2,PenLine,UsersRound,Mails,FileSignature } from 'lucide-react'
import { Dialog,DialogBackdrop,DialogContent,DialogShortcut,DialogTitle,DialogTrigger } from '@ui-sdk/react/dialog'
import { Command,CommandEmpty,CommandGroup,CommandGroupLabel,CommandInput,CommandItem,CommandItemIcon,CommandList } from '@ui-sdk/react/command'
import { Toast,ToastDescription,ToastRegion,ToastTitle,toast } from '@ui-sdk/react/toast'
import { confirm } from '@ui-sdk/react/alert-dialog'
import { OverlayHost } from '@ui-sdk/react/overlays'
const success:Record<string,string>={draft:'Brouillon enregistré',restoreVersion:'Ancienne version restaurée en brouillon',transition:'Statut de la page mis à jour',archive:'Page retirée de la salle',setAccess:'Droits appliqués',revokeMany:'Droits révoqués',saveGroup:'Groupe enregistré',deleteGroup:'Groupe supprimé',roomStatus:'Statut de la salle mis à jour',revokeLink:'Lien révoqué',teamInvite:'Invitation créée',teamSetCaps:'Rôles mis à jour',teamRevoke:'Administrateur révoqué',teamRevokeInvite:'Invitation annulée',retryEmail:'Nouvel envoi programmé',ndaPublish:'Nouvelle version du NDA publiée',ndaRemove:'NDA retiré',grantDocument:'Droit documentaire enregistré',documentTransition:'Document mis à jour',financeDraft:'Indicateur enregistré',financeTransition:'Indicateur mis à jour',crmUpdate:'Fiche CRM mise à jour',crmNote:'Note ajoutée',qaReply:'Réponse envoyée',qaClose:'Question clôturée'}
import type { AdminMetric } from './FinanceEditor'
import type { AdminCommand } from './contracts'
import {ApplicantDirectory,type ApplicantPageLoader} from './ApplicantDirectory'
const Questions=lazy(()=>import('../qa/Questions').then(m=>({default:m.Questions})))
const TechnicalPanel=lazy(()=>import('../technical/TechnicalPanel').then(m=>({default:m.TechnicalPanel})))
const AnalyticsPanel=lazy(()=>import('../analytics/AnalyticsPanel').then(m=>({default:m.AnalyticsPanel})))
const CrmBoard=lazy(()=>import('../crm/CrmBoard').then(m=>({default:m.CrmBoard})))
const FinanceEditor=lazy(()=>import('./FinanceEditor').then(m=>({default:m.FinanceEditor})))
const PageEditor=lazy(()=>import('../blocks/PageEditor').then(m=>({default:m.PageEditor})))
const AccessManager=lazy(()=>import('./AccessManager').then(m=>({default:m.AccessManager})))
const DocumentsPanel=lazy(()=>import('./DocumentsPanel').then(m=>({default:m.DocumentsPanel})))
const TeamPanel=lazy(()=>import('./TeamPanel').then(m=>({default:m.TeamPanel})))
const RoomSettings=lazy(()=>import('./RoomSettings').then(m=>({default:m.RoomSettings})))
const EmailLog=lazy(()=>import('./EmailLog').then(m=>({default:m.EmailLog})))
const NdaPanel=lazy(()=>import('./NdaPanel').then(m=>({default:m.NdaPanel})))
type Grant={id:string;capability:string;resourceId:string|null;effect:string;startsAt?:number|null;expiresAt:number|null;revokedAt:number|null}
type Applicant={id:string;name:string;email:string;organization:string;grants:Grant[];grantsUnavailable?:boolean}
type Section={id:string;slug:string;category:string;order:number;published:boolean;publishedNumber?:number|null;latest:{id:string;number:number;state:string;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;source:string;own:boolean;reviewNote?:string|null;assignedReviewerMembershipId?:string|null;scheduledAt?:number|null;scheduleStatus?:'pending'|'cancelled'|'blocked'|'published'|null}|null}
type DocumentItem={id:string;titleFr:string;titleEn:string;category:string;status:string;version:{id:string;number:number;scanStatus:string;scanMethod?:string|null;sha256?:string;sizeBytes:number;own:boolean}|null}
type State={identity:{name:string;rooms:{id:string;name:string;status?:string}[]};dashboard:{room:{id:string;name:string;description?:string;status:string};capabilities:string[];applicants:Applicant[];applicantsTruncated?:boolean;sections:Section[];reviewers?:{id:string;name:string;self:boolean}[];documents:DocumentItem[];documentsTruncated?:boolean;metrics:AdminMetric[];uploadEnabled:boolean;manualScan?:boolean;nda?:NdaState|null;emails?:{id:string;kind:string;to:string;subject:string;status:string;attempts:number;lastError:string|null;createdAt:number;sentAt:number|null}[]|null;team?:{members:{id:string;name:string;email:string;capabilities:string[];revoked:boolean;self:boolean}[];invites:{id:string;email:string;capabilities:string[];createdAt:number;expiresAt:number;status:string}[]}|null;images?:Record<string,{src:string;width:number;height:number}>;contacts:Contact[];questions:Question[];analytics:AnalyticsResult|null;technicalTargets:TechnicalTarget[];technicalConfig?:TechnicalConfig;access:{groups:{id:string;name:string;profileIds:string[]}[];links:{id:string;label:string;targets:{capability:string;resourceId?:string}[];email:string|null;startsAt:number;expiresAt:number;grantUntil:number|null;maxUses:number;uses:number;active:boolean;revoked:boolean}[]}|null}}
export function AdminRoom({initial,reload,touch,command,history,sectionHistory,recovery,notifications,questionRead,technical,createLink,reviewUrl,uploadImage,loadDocumentPage,loadApplicantPage,verifySession,subscribeSession,renderEmails,renderCrm,renderAnalytics,preview=false,investorEmailInvitesEnabled=false}:{initial:State;loadApplicantPage?:ApplicantPageLoader;loadDocumentPage?:import('./DocumentsPanel').DocumentPageLoader;preview?:boolean;investorEmailInvitesEnabled?:boolean;verifySession?:()=>Promise<{kind:'verified';capabilities:string[]}|{kind:'denied'|'temporary'}>;renderEmails?:(props:{roomId:string;busy:boolean;run:(c:AdminCommand)=>Promise<void>})=>ReactNode;renderCrm?:(props:{roomId:string;canEdit:boolean;busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>;history:(id:string)=>Promise<HistoryEvent[]|null>})=>ReactNode;renderAnalytics?:(roomId:string)=>ReactNode;subscribeSession?:(onResult:(r:{kind:'verified';capabilities:string[]}|{kind:'denied'|'temporary'})=>void)=>()=>void;touch:()=>Promise<{ok:boolean}>;reload:()=>Promise<State|null>;command:(data:AdminCommand)=>Promise<{ok:boolean;draftVersionId?:string;invite?:Invite;teamUpdated?:{member:{id:string;capabilities:string[]};revokedInviteIds:string[]};reason?:string;retryAfterSeconds?:number;roomCreatedId?:string;roomUpdated?:{id:string;name:string;description:string;status:string}}>;history:(id:string)=>Promise<HistoryEvent[]|null>;sectionHistory?:import('../blocks/VersionHistory').HistoryLoader;recovery?:import('../blocks/PageEditor').RecoveryTransport;notifications?:import('../blocks/EditorialNotifications').NoticeTransport;questionRead:(id:string)=>Promise<Thread|null>;technical:(key:string,draft:boolean)=>Promise<TechnicalResult|null>;createLink:Parameters<typeof AccessManager>[0]['createLink'];reviewUrl:(documentId:string)=>Promise<string|null>;uploadImage:(f:{dataUrl:string;width:number;height:number})=>Promise<string|null>}){
 const [data,setData]=useState<State|null>(initial),[busy,setBusy]=useState(false),[view,setView]=useState('dashboard'),[menu,setMenu]=useState(false),[palette,setPalette]=useState(false)
 const [hydrated,setHydrated]=useState(false)
 useEffect(()=>{setHydrated(true)},[])
 const seq=useRef(0),lastTouch=useRef(Date.now()),touching=useRef(false),lastVerified=useRef(Date.now()),operation=useRef(false),cooldown=useRef(0)
 const [connectionWarning,setConnectionWarning]=useState(false),[retrying,setRetrying]=useState(false),[sessionWarning,setSessionWarning]=useState(false)
 const touchRef=useRef(touch);useEffect(()=>{touchRef.current=touch},[touch])
 useEffect(()=>{let alive=true;const activity=(event:Event)=>{if(!event.isTrusted||document.visibilityState!=='visible'||touching.current||operation.current||Date.now()<cooldown.current||Date.now()-lastTouch.current<TOUCH_INTERVAL_MS)return;touching.current=true;lastTouch.current=Date.now();void touchRef.current().then(async r=>{if(!r.ok){if(alive)setData(null);return}const session=await authClient.getSession();if(session.error)throw Error('Session refresh unavailable');if(alive&&!session.data)setData(null)}).catch(()=>{cooldown.current=Date.now()+60000;if(alive)setConnectionWarning(true)}).finally(()=>{touching.current=false})};const events=['pointerdown','keydown','wheel','touchstart'] as const;for(const event of events)window.addEventListener(event,activity,{passive:true});return()=>{alive=false;for(const event of events)window.removeEventListener(event,activity)}},[])
 // The URL fragment is client-only: read it after mount (no SSR mismatch) and follow back/forward.
 useEffect(()=>{const sync=()=>{const h=location.hash.slice(1);if(h)setView(h)};sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[])
 async function run(data:AdminCommand,onSuccess?:(receipt?:{draftVersionId?:string})=>void,options?:{silent?:boolean}){
  if(Date.now()<cooldown.current){toast.error('Serveur temporairement limité',{description:'Réessayez dans '+Math.ceil((cooldown.current-Date.now())/1000)+' secondes.'});return}
  if(operation.current){toast.error('Actualisation en cours',{description:'Réessayez après la fin de la vérification.'});return}
  operation.current=true;setBusy(true);seq.current++
  try{
   const result=await command(data)
   if(!result.ok){
    if(result.reason==='rate-limit'){const seconds=result.retryAfterSeconds??60;cooldown.current=Date.now()+seconds*1000;setConnectionWarning(true);toast.error('Serveur temporairement limité',{description:'Votre saisie est conservée. Réessayez dans '+seconds+' secondes.'});return}
    if(result.reason==='connection-pending'){toast.error('Connexion en cours',{description:'Votre saisie est conservée. Réessayez lorsque la connexion est établie.'});return}
    if(result.reason==='mfa-required'||result.reason==='unauthenticated'){setData(null);return}
    if(result.reason==='room-name-used'){toast.error('Ce nom de salle est déjà utilisé',{description:'Choisissez un nom différent.'});return}
    if(result.reason==='reviewer-unavailable'){toast.error('Relecteur indisponible',{description:'Actualisez les données et choisissez un autre relecteur ou la file commune.'});return}
    if(result.reason==='page-conflict'||result.reason==='page-locked'){toast.error('Version modifiée ou verrouillée',{description:'Votre saisie est conservée. Actualisez les données avant de réessayer.'});return}
    if(result.reason==='team-conflict'){toast.error('Droits modifiés entre-temps',{description:'Annulez la modification et actualisez l’équipe avant de recommencer.'});return}
    if(result.reason==='team-delegation'){toast.error('Droit non délégable',{description:'Un administrateur doit posséder le droit qu’il souhaite modifier.'});return}
    if(result.reason==='missing-function'){toast.error('Mise à jour du serveur nécessaire',{description:'L’action n’a pas été confirmée. Contactez ADC.'});return}
    throw Error('Denied')
   }
   if(result.roomCreatedId){location.assign('/admin?roomId='+encodeURIComponent(result.roomCreatedId)+'#settings');return}
   if(result.roomUpdated){const room=result.roomUpdated;setData(prev=>prev?{...prev,identity:{...prev.identity,rooms:prev.identity.rooms.map(r=>r.id===room.id?{...r,name:room.name,status:room.status}:r)},dashboard:{...prev.dashboard,room}}:null);onSuccess?.();lastVerified.current=Date.now();toast.success('Paramètres enregistrés');return}
   if(result.teamUpdated){const receipt=result.teamUpdated;setData(prev=>prev?{...prev,dashboard:{...prev.dashboard,team:prev.dashboard.team?{members:prev.dashboard.team.members.map(m=>m.id===receipt.member.id?{...m,capabilities:receipt.member.capabilities}:m),invites:prev.dashboard.team.invites.map(i=>receipt.revokedInviteIds.includes(i.id)?{...i,status:'revoked'}:i)}:null}}:null);onSuccess?.();toast.success('Permissions enregistrées',{description:'Les nouveaux droits sont appliqués à ce membre.'});return}
   if(result.invite){
    const receipt=result.invite
    setData(prev=>prev?{...prev,dashboard:{...prev.dashboard,team:prev.dashboard.team?{...prev.dashboard.team,invites:[receipt,...prev.dashboard.team.invites.filter(i=>i.id!==receipt.id).map(i=>i.email===receipt.email&&i.status==='pending'?{...i,status:'revoked'}:i)].slice(0,100)}:null}}:null)
    lastVerified.current=Date.now();setSessionWarning(false)
    onSuccess?.()
    toast.success('Invitation créée',{description:'Enregistrée. L’envoi de l’e-mail est suivi séparément.'})
    return
   }
   onSuccess?.({draftVersionId:result.draftVersionId})
   if(!options?.silent)toast.success(success[data.kind]??'Modification enregistrée')
   const token=++seq.current
   try{const next=await reload();if(token===seq.current){if(next){lastVerified.current=Date.now();setData(next);setConnectionWarning(false);setSessionWarning(false)}else setData(null)}}catch{cooldown.current=Date.now()+60000;setConnectionWarning(true)}
  }catch{toast.error('Action non confirmée',{description:'Vérifiez vos droits ou actualisez la liste avant de réessayer.'})}
  finally{operation.current=false;setBusy(false)}
 }
 async function retry(){
  if(operation.current||touching.current)return
  if(Date.now()<cooldown.current){toast.error('Actualisation limitée',{description:'Réessayez dans '+Math.ceil((cooldown.current-Date.now())/1000)+' secondes.'});return}
  operation.current=true;setRetrying(true);const token=++seq.current
  try{const next=await reload();if(token===seq.current){if(next){lastVerified.current=Date.now();setData(next);setConnectionWarning(false);setSessionWarning(false)}else setData(null)}}catch{cooldown.current=Date.now()+60000;setConnectionWarning(true)}finally{operation.current=false;setRetrying(false)}
 }

 // Single-flight refresh, no burst on focus, no automatic retries against a throttled backend.
 useEffect(()=>{if(!subscribeSession)return;return subscribeSession(result=>{if(result.kind==='denied'||(result.kind==='verified'&&!sameCapabilities(currentCaps.current,result.capabilities))){seq.current++;setData(null)}else if(result.kind==='temporary')setSessionWarning(true)})},[subscribeSession])
 const refreshRef=useRef(reload),busyRef=useRef(busy),verifyRef=useRef(verifySession),currentCaps=useRef(initial.dashboard.capabilities)
 useEffect(()=>{refreshRef.current=reload;busyRef.current=busy;verifyRef.current=verifySession;if(data)currentCaps.current=data.dashboard.capabilities},[reload,busy,verifySession,data])
 useEffect(()=>{
  let alive=true,inFlight=false,lastStart=Date.now(),nextAllowed=0
  async function refresh(){
   if(!alive||!canVerify(Date.now(),lastStart,document.visibilityState==='visible',inFlight||busyRef.current||operation.current||touching.current,Math.max(cooldown.current,nextAllowed)))return
   inFlight=true;lastStart=Date.now();const token=seq.current
   try{
    if(verifyRef.current){
     const result=await verifyRef.current()
     if(!alive||seq.current!==token)return
     if(result.kind==='temporary')throw Error('Temporary session verification failure')
     if(result.kind!=='verified'||!sameCapabilities(currentCaps.current,result.capabilities)){alive=false;seq.current++;setData(null);return}
     lastVerified.current=Date.now();setSessionWarning(false)
    }else{
     const next=await refreshRef.current();if(!alive||seq.current!==token)return
     if(next){lastVerified.current=Date.now();setConnectionWarning(false);setSessionWarning(false);setData(next)}else{alive=false;seq.current++;setData(null)}
    }
   }
   catch(error){nextAllowed=Date.now()+60000;cooldown.current=nextAllowed;if(alive&&seq.current===token)setSessionWarning(true);void error}
   finally{inFlight=false}
  }
  const checkAge=()=>{if(alive&&Date.now()-lastVerified.current>=MAX_UNVERIFIED_MS){alive=false;seq.current++;setData(null)}}
  const timer=window.setInterval(()=>{checkAge();if(alive)void refresh()},5000)
  const focus=()=>{checkAge();if(alive)void refresh()}
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus)
  return()=>{alive=false;seq.current++;window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus)}
 },[])

 if(!data)return <main className="adm-gone"><ShieldAlert size={28}/><h1>Vérification de session requise</h1><p>Votre accès d’administration doit être revérifié. Si votre session est encore valide, seul l’Authenticator sera demandé.</p><a className="dr-btn" href="/admin">Vérifier ma session</a></main>
 const {dashboard:d,identity}=data,roomId=d.room.id,has=(cap:string)=>d.capabilities.includes(cap)
 const review=d.sections.filter(s=>s.latest?.state==='review'),published=d.sections.filter(s=>s.published)
 const openQ=d.questions.filter(q=>q.status!=='closed'),activeLinks=(d.access?.links??[]).filter(l=>l.active)
 const now=Date.now(),activeGrants=d.applicants.reduce((n,a)=>n+a.grants.filter(g=>!g.revokedAt&&(!g.expiresAt||g.expiresAt>now)&&g.effect==='allow').length,0)
 const applicantCountsPartial=!!d.applicantsTruncated||d.applicants.some(a=>a.grantsUnavailable)
 const docsPending=d.documents.filter(x=>x.status==='draft')
 type View={key:string;label:string;icon:typeof LayoutDashboard;group:string;show:boolean;badge?:number;desc:string}
 const views:View[]=[
  {key:'settings',label:'Paramètres des salles',icon:FolderLock,group:'Pilotage',show:true,desc:'Créer, sélectionner et configurer chaque espace privé.'},
  {key:'dashboard',label:'Tableau de bord',icon:LayoutDashboard,group:'Pilotage',show:true,desc:'Vue d’ensemble de la salle et des actions à traiter.'},
  {key:'team',label:'Équipe ADC',icon:UsersRound,group:'Pilotage',show:has('access:manage'),badge:(d.team?.invites??[]).filter(i=>i.status==='pending').length,desc:'Administrateurs, rôles et invitations. Aucun auto-enrôlement.'},
  {key:'pages',label:'Pages',icon:PanelsTopLeft,group:'Contenu',show:has('content:edit')||has('content:review'),badge:review.length,desc:'Rédigez, relisez et publiez les pages de la salle, bloc par bloc.'},
  {key:'nda',label:'Accord de confidentialité',icon:FileSignature,group:'Contenu',show:has('access:manage'),desc:'NDA versionné : rédaction FR/EN, publication, suivi des acceptations.'},
  {key:'documents',label:'Documents',icon:FolderLock,group:'Contenu',show:has('content:edit')||has('content:review')||has('access:manage'),badge:d.documentsTruncated?undefined:docsPending.length,desc:'Bibliothèque privée des pièces PDF, contrôle et publication.'},
  {key:'access',label:'Accès & invitations',icon:KeyRound,group:'Investisseurs',show:has('investors:read')||has('access:manage'),badge:applicantCountsPartial?undefined:d.applicants.filter(a=>!a.grants.some(g=>!g.revokedAt)).length,desc:'Droits par investisseur, groupes et liens temporaires.'},
  {key:'crm',label:'CRM',icon:Contact2,group:'Investisseurs',show:has('crm:read')||has('crm:edit'),desc:'Pipeline, relances et notes internes (jamais visibles des investisseurs).'},
  {key:'qa',label:'Questions',icon:MessagesSquare,group:'Investisseurs',show:has('qa:read')||has('qa:reply'),badge:openQ.length,desc:'Questions privées des investisseurs et réponses d’ADC.'},
  {key:'emails',label:'Notifications e-mail',icon:Mails,group:'Pilotage',show:has('access:manage'),badge:renderEmails?0:(d.emails??[]).filter(e=>e.status==='failed').length,desc:'Journal des e-mails envoyés aux investisseurs et à l’équipe, avec statut réel.'},
  {key:'finance',label:'Finances',icon:Landmark,group:'Données',show:has('finance:edit')||has('finance:review'),desc:'Registre des indicateurs financiers, justificatifs et validation.'},
  {key:'analytics',label:'Statistiques',icon:BarChart3,group:'Données',show:has('analytics:read'),desc:'Engagement consenti par salle, rubrique et document.'},
  {key:'technical',label:'Rapports techniques',icon:GitBranch,group:'Données',show:has('technical:read'),desc:'Rapports GitHub en lecture seule, à publier via le CMS.'},
 ].filter(v=>v.show)
 const canPreview=has('content:edit')||has('content:review'),previewHref='/investor?adminPreview=true&roomId='+encodeURIComponent(roomId)
 const current=views.find(v=>v.key===view)??views[0],go=(k:string)=>{setView(k);setMenu(false);try{window.history.replaceState(null,'',location.pathname+location.search+'#'+k)}catch{/* ignore */};document.querySelector('.adm-main')?.scrollTo({top:0})}
 const groups=[...new Set(views.map(v=>v.group))]
 const todo=[
  ...review.map(s=>({icon:FileClock,text:'Page à relire : '+(s.latest?.titleFr??s.slug),hint:s.latest?.own?'Rédigée par vous : un autre administrateur doit valider':'En attente de votre validation',view:'pages',tone:'blue'})),
  ...(d.room.status!=='published'&&has('content:review')?[{icon:Globe2,text:'La salle n’est pas publiée',hint:'Aucun investisseur ne la voit pour l’instant',view:'access',tone:'amber'}]:[]),
  ...d.applicants.filter(a=>!a.grantsUnavailable&&!a.grants.some(g=>!g.revokedAt)).map(a=>({icon:UserPlus,text:'Demande d’accès : '+a.name,hint:a.organization||a.email,view:'access',tone:'amber'})),
  ...openQ.map(q=>({icon:MessagesSquare,text:'Question : '+q.subject,hint:'Réponse attendue',view:'qa',tone:'green'})),
  ...docsPending.map(x=>({icon:FileText,text:'Document en attente : '+x.titleFr,hint:({clean:'Vérifié, prêt à publier',pending:'Vérification en attente',rejected:'Rejeté'} as Record<string,string>)[x.version?.scanStatus??'pending']??'Vérification en attente',view:'documents',tone:'blue'})),
 ]
 return <div className={'adm'+(menu?' menu-open':'')}>
  <aside className="adm-side" id="adc-admin-navigation">
   <div className="adm-brand"><img src="/adc-logo-mark.png" alt="African Digit Consulting"/><span>Administration</span></div>
   <div className="adm-room"><span className={'adm-dot '+(d.room.status==='published'?'live':'')}/>{identity.rooms.length>1?<select aria-label="Salle" value={roomId} onChange={e=>location.assign('/admin?roomId='+encodeURIComponent(e.target.value))}>{identity.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>:<strong>{d.room.name}</strong>}<small>{d.room.status==='published'?'En ligne':d.room.status==='archived'?'Archivée':'Non publiée'}</small><button className="adm-room-settings" onClick={()=>go('settings')}>Gérer les salles <ChevronRight size={14}/></button></div>
   <nav aria-label="Administration">{groups.map(g=><div key={g} className="adm-group"><p>{g}</p>{views.filter(v=>v.group===g).map(v=><button key={v.key} className={'adm-nav'+(current.key===v.key?' is-active':'')} aria-current={current.key===v.key?'page':undefined} disabled={!hydrated} onClick={()=>go(v.key)}><v.icon size={18}/><span>{v.label}</span>{!!v.badge&&<em>{v.badge}</em>}</button>)}</div>)}</nav>
   <div className="adm-me"><span className="dr-avatar">{identity.name.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()}</span><div><strong>{identity.name}</strong><small><ShieldCheck size={12}/>Session sécurisée (MFA)</small></div><button className="dr-icon" aria-label="Se déconnecter" title="Se déconnecter" onClick={async()=>{if(!await confirm({title:'Se déconnecter ?',description:'Vous devrez recevoir un nouveau lien et saisir votre code MFA pour revenir.',cancelLabel:'Annuler',confirmLabel:'Se déconnecter'}))return;try{const r=await authClient.signOut();if(r.error)throw Error();seq.current++;location.replace('/connexion?next=/admin')}catch{toast.error('Déconnexion impossible')}}}><LogOut size={17}/></button></div>
  </aside>
  <button className="adm-scrim" aria-label="Fermer le menu" tabIndex={menu?0:-1} onClick={()=>setMenu(false)}/>
  <main className="adm-main">
    {(connectionWarning||sessionWarning)&&<div className="session-warning" role="status"><span>{sessionWarning?'Vérification de sécurité temporairement indisponible.':'Actualisation des données temporairement indisponible. Les données affichées peuvent dater de la dernière vérification.'}</span><button type="button" disabled={retrying||busy} onClick={()=>void retry()}>{retrying?'Vérification…':'Réessayer'}</button></div>}
   <header className="adm-top"><button className="dr-icon adm-burger" aria-label="Ouvrir le menu" aria-expanded={menu} aria-controls="adc-admin-navigation" disabled={!hydrated} onClick={()=>setMenu(true)}><Menu size={19}/></button>
    <div className="adm-title"><h1>{current.label}</h1><p>{current.desc}</p></div>
    <div className="adm-actions">
     <Dialog open={palette} onOpenChange={setPalette}><DialogTrigger shortcut="mod+k" className="adm-search"><Search size={16}/><span>Rechercher…</span><DialogShortcut className="adm-kbd"/></DialogTrigger><DialogBackdrop className="adm-backdrop"/><DialogContent className="adm-palette"><DialogTitle className="sr-only">Aller à…</DialogTitle>
      <Command onAction={(value)=>{setPalette(false);const [kind,id]=String(value).split(':');if(kind==='view')go(id);else if(kind==='page'){go('pages')}else if(kind==='open')window.open(id,'_blank','noopener,noreferrer')}}>
       <div className="adm-palette-input"><Search size={18}/><CommandInput aria-label="Rechercher" placeholder="Aller à une section, une page…"/></div><CommandEmpty className="adm-palette-empty">Aucun résultat.</CommandEmpty>
       <CommandList className="adm-palette-list"><CommandGroup><CommandGroupLabel>Sections</CommandGroupLabel>{views.map(v=><CommandItem key={v.key} value={'view:'+v.key}><CommandItemIcon><v.icon size={16}/></CommandItemIcon>{v.label}</CommandItem>)}</CommandGroup>
        {d.sections.length>0&&<CommandGroup><CommandGroupLabel>Pages</CommandGroupLabel>{d.sections.map(s=><CommandItem key={s.id} value={'page:'+s.id}><CommandItemIcon><FileText size={16}/></CommandItemIcon>{s.latest?.titleFr??s.slug}</CommandItem>)}</CommandGroup>}
        {canPreview&&!preview&&<CommandGroup><CommandGroupLabel>Raccourcis</CommandGroupLabel><CommandItem value={'open:'+previewHref}><CommandItemIcon><Eye size={16}/></CommandItemIcon>Voir la salle comme un investisseur</CommandItem></CommandGroup>}</CommandList></Command></DialogContent></Dialog>
     {canPreview&&!preview&&<a className="dr-btn ghost adm-preview" href={previewHref} target="_blank" rel="noopener noreferrer"><Eye size={16}/><span>Voir comme investisseur</span></a>}
    </div></header>
   <div className={'adm-body view-'+current.key} key={current.key}>
    <DeferredPanel key={current.key}>
    {d.documentsTruncated&&['dashboard','pages','access','finance'].includes(current.key)&&<p className="dr-alert" role="status">Les sélecteurs et compteurs utilisent les 100 documents les plus récents. La bibliothèque complète est disponible dans Documents.{(has('content:edit')||has('content:review')||has('access:manage'))&&<button className="dr-btn ghost" onClick={()=>go('documents')}>Ouvrir la bibliothèque</button>}</p>}
    {current.key==='dashboard'&&<div className="adm-dash">
     <section className={'adm-hero '+(d.room.status==='published'?'live':'')}><div className="dr-hero-glow" aria-hidden="true"/><div><p className="journey-kicker">{d.room.name}</p><h2>Bonjour {identity.name.split(' ')[0]}.</h2><p>{d.room.status==='published'?'La salle est en ligne. Les investisseurs autorisés voient les pages publiées.':'La salle n’est pas encore publiée : préparez les pages et les accès, puis mettez-la en ligne.'}</p></div>
      <div className="adm-hero-cta">{has('content:review')&&d.room.status!=='archived'&&<button className={'dr-btn'+(d.room.status==='published'?' ghost light':'')} disabled={busy} onClick={async()=>{if(await confirm({title:d.room.status==='published'?'Dépublier la salle ?':'Publier la salle ?',description:d.room.status==='published'?'Plus aucun investisseur ne pourra la consulter jusqu’à nouvelle publication.':'Les investisseurs disposant d’un accès verront immédiatement les pages publiées.',cancelLabel:'Annuler',confirmLabel:d.room.status==='published'?'Dépublier':'Publier'}))void run({kind:'roomStatus',roomId,status:d.room.status==='published'?'draft':'published'})}}><Globe2 size={16}/>{d.room.status==='published'?'Dépublier':'Publier la salle'}</button>}{canPreview&&!preview&&<a className="dr-btn ghost light" href={previewHref} target="_blank" rel="noopener noreferrer"><Eye size={16}/>Aperçu</a>}</div></section>
     <div className="adm-kpis">{[
      {label:'Pages publiées',value:published.length+' / '+d.sections.length,icon:PanelsTopLeft,view:'pages'},
      {label:'En relecture',value:review.length,icon:FileClock,view:'pages'},
      {label:'Investisseurs',value:d.applicantsTruncated?d.applicants.length+'+':d.applicants.length,icon:Users,view:'access'},
      {label:'Droits actifs',value:applicantCountsPartial?'Partiel':activeGrants,icon:ShieldCheck,view:'access'},
      {label:'Liens actifs',value:activeLinks.length,icon:Link2,view:'access'},
      {label:'Questions ouvertes',value:openQ.length,icon:MessagesSquare,view:'qa'},
     ].filter(k=>views.some(v=>v.key===k.view)).map(k=><button key={k.label} className="adm-kpi" onClick={()=>go(k.view)}><k.icon size={18}/><strong>{k.value}</strong><span>{k.label}</span></button>)}</div>
     <div className="adm-cols">
      <section className="adm-card"><h3>À traiter {todo.length>0&&<em className="adm-pill">{todo.length}</em>}</h3>{todo.length?<ul className="adm-todo">{todo.slice(0,12).map((t,i)=><li key={i}><button onClick={()=>go(t.view)}><span className={'adm-ico '+t.tone}><t.icon size={16}/></span><span><b>{t.text}</b><small>{t.hint}</small></span><ChevronRight size={16}/></button></li>)}</ul>:<div className="adm-zero"><CheckCircle2 size={26}/><p>{applicantCountsPartial?'Vérifiez aussi l’annuaire complet et les droits indisponibles.':'Tout est à jour.'}</p></div>}</section>
      <section className="adm-card"><h3>Actions rapides</h3><div className="adm-quick">
       {has('content:edit')&&<button onClick={()=>go('pages')}><PenLine size={18}/><span><b>Rédiger une page</b><small>Éditeur par blocs</small></span></button>}
       {has('access:manage')&&<button onClick={()=>go('access')}><Link2 size={18}/><span><b>Inviter un investisseur</b><small>Lien temporaire sécurisé</small></span></button>}
       {has('access:manage')&&<button onClick={()=>go('access')}><KeyRound size={18}/><span><b>Gérer les droits</b><small>Consulter, télécharger, périodes</small></span></button>}
       {(has('content:edit')||has('content:review'))&&<button onClick={()=>go('documents')}><FolderLock size={18}/><span><b>Documents</b><small>Bibliothèque privée</small></span></button>}
      </div></section>
     </div></div>}
    {current.key==='settings'&&<RoomSettings key={roomId} room={d.room} rooms={identity.rooms} canManage={has('access:manage')} canReview={has('content:review')} busy={busy||retrying} run={run} go={go} available={views.map(v=>v.key)}/>}
    {current.key==='team'&&(d.team?<TeamPanel roomId={roomId} members={d.team.members} invites={d.team.invites} myCaps={d.capabilities} busy={busy||retrying} run={run}/>:<section className="am-card" role="status"><h3>Liste de l’équipe indisponible</h3><p>Les invitations n’ont pas pu être chargées. Aucun résultat vide n’est confirmé.</p><button className="dr-btn" disabled={retrying||busy} onClick={()=>void retry()}>Actualiser l’équipe</button></section>)}
    {current.key==='emails'&&(renderEmails?renderEmails({roomId,busy,run}):d.emails?<EmailLog roomId={roomId} rows={d.emails} busy={busy} run={run}/>:<p role="status">Journal des e-mails indisponible.</p>)}
    {current.key==='nda'&&<NdaPanel roomId={roomId} nda={d.nda??null} canPublish={has('content:review')} busy={busy} run={run}/>}
    {current.key==='pages'&&<PageEditor key={roomId} loadDocumentPage={loadDocumentPage} autoSaveDefault={!preview} images={d.images} uploadImage={uploadImage} roomId={roomId} sections={d.sections} loadHistory={sectionHistory} recovery={recovery} notifications={notifications} refreshPages={async()=>{if(operation.current||touching.current||Date.now()<cooldown.current)throw Error('Unavailable');operation.current=true;setBusy(true);const token=++seq.current;try{const next=await reload();if(token!==seq.current)throw Error('Session changed');if(!next||!sameCapabilities(currentCaps.current,next.dashboard.capabilities)){seq.current++;setData(null);throw Error('Unavailable')}lastVerified.current=Date.now();setData(next);setConnectionWarning(false);setSessionWarning(false)}finally{operation.current=false;setBusy(false)}}} reviewers={d.reviewers} documents={d.documents} canEdit={has('content:edit')} canReview={has('content:review')} busy={busy} run={run} uploadEnabled={d.uploadEnabled} onDocumentUploaded={async()=>{const token=++seq.current;const next=await reload();if(token===seq.current&&next)setData(next);if(!next)throw Error('Refresh failed')}} goDocuments={()=>go('documents')}/>}
    {current.key==='access'&&has('access:manage')&&!d.access&&<section className="am-card" role="status"><h3>Liens et groupes indisponibles</h3><p>La liste n’a pas pu être vérifiée. Réessayez avant de créer un autre lien.</p><button className="dr-btn" disabled={retrying||busy} onClick={()=>void retry()}>Actualiser les accès</button></section>}
    {current.key==='access'&&(!has('access:manage')||d.access)&&<ApplicantDirectory initial={d.applicants} truncated={!!d.applicantsTruncated} loadPage={loadApplicantPage} busy={busy||retrying}>{(applicants,pageKey)=><AccessManager key={pageKey} loadDocumentPage={loadDocumentPage} documentRevision={d.documents} canManage={has('access:manage')} preview={preview} investorEmailInvitesEnabled={investorEmailInvitesEnabled} reload={async()=>{await retry()}} rooms={identity.rooms} roomId={roomId} roomStatus={d.room.status} canPublishRoom={has('content:review')&&d.room.status!=='archived'} applicants={applicants} sections={d.sections.map(s=>({id:s.id,title:s.latest?.titleFr??s.slug}))} documents={d.documents.map(x=>({id:x.id,title:x.titleFr,status:x.status}))} documentsTruncated={d.documentsTruncated} groups={d.access?.groups??[]} links={d.access?.links??[]} busy={busy||retrying} run={run} createLink={async input=>{
      if(operation.current||touching.current){toast.error('Actualisation en cours',{description:'Réessayez après la fin de la vérification.'});return null}
      operation.current=true;setBusy(true);seq.current++
      try{const r=await createLink(input);if(r?.link){const receipt=r.link;setData(prev=>prev?{...prev,dashboard:{...prev.dashboard,access:prev.dashboard.access?{...prev.dashboard.access,links:[receipt,...prev.dashboard.access.links.filter(l=>l.id!==receipt.id)].slice(0,200)}:null}}:null)}return r}finally{operation.current=false;setBusy(false)}
     }}/>}</ApplicantDirectory>}
    {current.key==='finance'&&<div className="ops-host"><FinanceEditor key={roomId} loadDocumentPage={loadDocumentPage} roomId={roomId} sections={d.sections} documents={d.documents} metrics={d.metrics} canEdit={has('finance:edit')} canReview={has('finance:review')} busy={busy} run={run}/></div>}
    {current.key==='crm'&&<div className="adm-legacy">{renderCrm?renderCrm({roomId,canEdit:has('crm:edit'),busy,run,history}):<CrmBoard roomId={roomId} contacts={d.contacts} canEdit={has('crm:edit')} busy={busy} run={run} history={history}/>}</div>}
    {current.key==='qa'&&<div className="ops-host"><Questions items={d.questions} admin canReply={has('qa:reply')} read={questionRead} send={async a=>{if(a.kind==='ask')return {ok:false};let confirmed=false;await run(a.kind==='reply'?{kind:'qaReply',roomId,questionId:a.questionId,body:a.body}:{kind:'qaClose',roomId,questionId:a.questionId},()=>{confirmed=true});return {ok:confirmed}}}/></div>}
    {current.key==='analytics'&&<div className="ops-host">{renderAnalytics?renderAnalytics(roomId):<AnalyticsPanel data={d.analytics}/>}</div>}
    {current.key==='technical'&&<div className="ops-host"><TechnicalPanel key={roomId} roomId={roomId} targets={d.technicalTargets} config={d.technicalConfig} canConfigure={has('access:manage')} canDraft={has('content:edit')} request={technical} openPages={async()=>{await retry();go('pages')}}/></div>}
    {current.key==='documents'&&<ApplicantDirectory initial={d.applicants} truncated={!!d.applicantsTruncated&&has('access:manage')} loadPage={has('access:manage')?loadApplicantPage:undefined} busy={busy||retrying}>{(applicants,pageKey)=><DocumentsPanel key={pageKey} roomId={roomId} documents={d.documents} loadPage={loadDocumentPage} applicants={has('access:manage')?applicants:undefined} roomStatus={d.room.status} canEdit={has('content:edit')} canReview={has('content:review')} uploadEnabled={d.uploadEnabled} manualScan={!!d.manualScan} reviewUrl={reviewUrl} busy={busy} run={run} goAccess={()=>go('access')} onUploaded={async()=>{const token=++seq.current;const next=await reload();if(token===seq.current)setData(next);if(!next)throw Error('Refresh failed')}}/>}</ApplicantDirectory>}
    </DeferredPanel>
   </div>
  </main>
  <ToastRegion className="adm-toasts">{()=><Toast className="adm-toast"><div><ToastTitle className="adm-toast-title"/><ToastDescription className="adm-toast-desc"/></div></Toast>}</ToastRegion>
  <OverlayHost/>
 </div>
}
