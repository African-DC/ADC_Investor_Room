import {useEffect,useRef,useState} from 'react'
import {DocumentPicker} from './DocumentPicker'
import type {DocumentPageLoader} from './DocumentsPanel'
import {Eye,Download,Lock,ShieldCheck,Search,FileText} from 'lucide-react'
import {confirm} from '@ui-sdk/react/alert-dialog'
import type {AdminCommand} from './contracts'
import './document-access.css'
type Grant={id:string;capability:string;resourceId:string|null;effect:string;startsAt?:number|null;expiresAt:number|null;revokedAt:number|null}
export type AccessApplicant={id:string;name:string;email:string;organization:string;grants:Grant[];grantsUnavailable?:boolean}
type Mode='none'|'view'|'download'
type Item={id:string;title:string;status?:string}
const labels:Record<Mode,string>={none:'Aucun accès',view:'Consultation seule',download:'Consultation + téléchargement'}
function active(g:Grant,now:number){return g.revokedAt==null&&(g.startsAt==null||g.startsAt<=now)&&(g.expiresAt==null||g.expiresAt>now)}
function allows(grants:Grant[],cap:string,id:string|undefined,now:number){const matches=grants.filter(g=>g.capability===cap&&(!g.resourceId||g.resourceId===id)&&active(g,now));return matches.some(g=>g.effect==='allow')&&!matches.some(g=>g.effect==='deny')}
export function DocumentAccess({roomId,roomStatus,documents,loadPage,revision,applicants,busy,run}:{loadPage?:DocumentPageLoader;revision?:unknown;roomId:string;roomStatus?:string;documents:Item[];applicants:AccessApplicant[];busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>}){
 const [docId,setDocId]=useState(documents[0]?.id??''),[personId,setPersonId]=useState(''),[query,setQuery]=useState(''),[mode,setMode]=useState<Mode>('none'),[days,setDays]=useState('30'),[notice,setNotice]=useState(''),[working,setWorking]=useState(false),[ready,setReady]=useState(false)
 useEffect(()=>setReady(true),[])
 const recent=documents.find(d=>d.id===docId)
 const [resolved,setResolved]=useState<{revision:unknown;id:string;item:Item|null;failed:boolean}|null>(null),[attempt,setAttempt]=useState(0)
 const loader=useRef(loadPage)
 useEffect(()=>{loader.current=loadPage},[loadPage])
 const remote=!!loadPage&&!recent&&!!docId
 useEffect(()=>{
  if(!remote||!loader.current)return
  let alive=true
  const key={revision,id:docId}
  void loader.current({cursor:null,ids:[docId]}).then(page=>{if(!alive)return;const d=page.items.find(x=>x.id===docId);setResolved({...key,item:d?{id:d.id,title:d.titleFr,status:d.status}:null,failed:false})}).catch(()=>{if(alive)setResolved({...key,item:null,failed:true})})
  return()=>{alive=false}
 },[remote,revision,docId,attempt])
 const current=resolved&&resolved.revision===revision&&resolved.id===docId?resolved:null
 const doc=recent??(remote?current?.item??undefined:undefined),person=applicants.find(a=>a.id===personId),now=Date.now()
 const selectDocument=(id:string)=>{setDocId(id);setPersonId('');setNotice('')}
 function level(a:AccessApplicant):Mode{if(!allows(a.grants,'document:read',docId,now))return 'none';return allows(a.grants,'document:download',docId,now)?'download':'view'}
 const normalized=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const filtered=applicants.filter(a=>normalized(a.name+' '+a.email+' '+a.organization).includes(normalized(query.trim())))
 const exact=(person?.grants??[]).filter(g=>g.resourceId===docId&&g.revokedAt==null&&(g.expiresAt==null||g.expiresAt>now)&&['document:read','document:download'].includes(g.capability))
 const broad=(person?.grants??[]).some(g=>!g.resourceId&&g.revokedAt==null&&(g.expiresAt==null||g.expiresAt>now)&&['document:read','document:download'].includes(g.capability))
 const blocked=!ready||busy||working
 function choose(a:AccessApplicant){setPersonId(a.id);setMode(level(a));setDays('30');setNotice('')}
 async function save(){
  if(blocked||!doc||!person||person.grantsUnavailable||broad)return
  const selectedMode=mode,expiresAt=mode==='none'||days==='unlimited'?undefined:Date.now()+Number(days)*86400000
  if(!await confirm({title:'Appliquer « '+labels[mode]+' » ?',description:'Les droits directs actuels ou programmés pour ce document et cette personne seront remplacés, y compris ceux issus d’une invitation. Les autres documents et l’entrée dans la salle restent inchangés. Les refus restent en vigueur jusqu’à modification.',cancelLabel:'Annuler',confirmLabel:'Appliquer les droits'}))return
  setWorking(true);setNotice('');let ok=false
  try{await run({kind:'setDocumentAccess',roomId,profileId:person.id,documentId:doc.id,mode:selectedMode,expiresAt,expectedGrantIds:exact.map(g=>g.id)},()=>{ok=true;setNotice('Droits enregistrés. Ils s’appliquent aux prochaines consultations et demandes de téléchargement.')})}finally{setWorking(false);if(!ok)setNotice('Modification non confirmée. Actualisez les droits avant de réessayer.')}
 }
 return <section className="dac" aria-label="Permissions documentaires"><header><div><h3><ShieldCheck size={18}/> Permissions du document</h3><p>Choisissez le PDF, puis une personne et son niveau d’accès.</p></div></header>
 {documents.length>1||loadPage?<label className="dac-field">Document<select value={docId} disabled={blocked} onChange={e=>selectDocument(e.target.value)}><option value="">Choisir un document…</option>{remote&&<option value={docId}>{doc?.title??'Document sélectionné (titre indisponible)'}</option>}{documents.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>:<div className="dac-file"><FileText size={17}/><strong>{doc?.title??'Aucun document'}</strong></div>}
 {loadPage&&<DocumentPicker loadPage={loadPage} revision={revision} disabled={blocked} onPick={d=>{setResolved({revision,id:d.id,item:{id:d.id,title:d.titleFr,status:d.status},failed:false});selectDocument(d.id)}}/>}
 {remote&&!current&&<p role="status">Actualisation du document sélectionné…</p>}{remote&&current&&!current.item&&<p role="alert">Document indisponible. <button type="button" className="be-add" onClick={()=>{setResolved(null);setAttempt(n=>n+1)}}>Réessayer</button></p>}
 <div className="dac-layout"><div className="dac-people"><label className="dac-search"><Search size={16}/><input type="search" aria-label="Rechercher une personne" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom, e-mail ou organisation"/></label><p>{filtered.length} investisseur(s)</p><div className="dac-list">{filtered.map(a=><button type="button" key={a.id} disabled={blocked||!doc||!!a.grantsUnavailable} aria-pressed={personId===a.id} onClick={()=>choose(a)}><span><strong>{a.name}</strong><small>{a.organization||a.email}</small></span><span className="dac-level">{a.grantsUnavailable?'Droits non évalués':doc?labels[level(a)]:'—'}</span></button>)}</div>{!filtered.length&&<p>Aucune personne trouvée.</p>}</div>
 <div className="dac-editor">{person?.grantsUnavailable?<p role="alert">Droits indisponibles. Une vérification complète est nécessaire.</p>:!person?<div className="dac-empty"><Lock size={25}/><strong>Sélectionnez un investisseur</strong><p>Les droits ne changent qu’après confirmation.</p></div>:<><div><strong>{person.name}</strong><p>Droits documentaires actuels : {labels[level(person)]}</p></div>
 <div role="group" aria-label="Niveau d’accès" className="dac-modes">{([{id:'none',icon:Lock,text:'Ni visible ni téléchargeable'},{id:'view',icon:Eye,text:'Lecteur sécurisé, sans téléchargement officiel'},{id:'download',icon:Download,text:'Lecture et téléchargement autorisés'}] as const).map(m=><button type="button" aria-pressed={mode===m.id} disabled={blocked} onClick={()=>{setMode(m.id);setNotice('')}} key={m.id}><m.icon size={20}/><span><strong>{labels[m.id]}</strong><small>{m.text}</small></span></button>)}</div>
 {mode!=='none'&&<label className="dac-field">Durée de l’autorisation<select value={days} disabled={blocked} onChange={e=>setDays(e.target.value)}><option value="7">7 jours</option><option value="14">14 jours</option><option value="30">30 jours</option><option value="90">90 jours</option><option value="unlimited">Sans expiration</option></select></label>}
 {roomStatus!=='published'||(doc?.status&&doc.status!=='published')?<p className="dac-warning">Le document ou la salle doit être publié avant de devenir visible.</p>:null}
 {!allows(person.grants,'room:read',undefined,now)&&<p className="dac-warning">Cette personne n’a pas encore de droit d’entrée actif dans la salle. Le réglage ne lui donne pas automatiquement ce droit.</p>}
 {broad&&<p role="alert">Des droits globaux hérités existent. Utilisez la gestion avancée avant de modifier ce document.</p>}
 <button className="dr-btn" disabled={blocked||broad||!doc} onClick={()=>void save()}>{working?'Enregistrement…':'Enregistrer les droits'}</button>{notice&&<p role="status">{notice}</p>}</>}</div></div>
 <details><summary>Confidentialité et limites</summary><p>Le serveur vérifie les droits, la publication et le NDA à chaque nouvelle demande. Le refus prime. La consultation transmet actuellement le PDF au navigateur : un filigrane dissuade la copie mais ne bloque pas les captures ou l’extraction technique. Les fichiers déjà récupérés ne peuvent pas être rappelés.</p></details>
 </section>
}
