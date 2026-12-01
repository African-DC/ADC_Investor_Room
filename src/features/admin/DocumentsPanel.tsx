import { Eye,FileText,ShieldCheck,ShieldQuestion,ShieldX,UploadCloud,KeyRound,Globe2,Archive } from 'lucide-react'
import { useState,useEffect,useRef } from 'react'
import { confirm } from '@ui-sdk/react/alert-dialog'
import { toast } from '@ui-sdk/react/toast'
import { DocumentAccess } from './DocumentAccess'
import {ApplicantDirectory,type ApplicantPageLoader} from './ApplicantDirectory'
import type { AccessApplicant } from './DocumentAccess'
import './document-library.css'
import { DocumentUpload } from './DocumentUpload'
import type { AdminCommand } from './contracts'
export type LibraryDocument={id:string;titleFr:string;titleEn:string;category:string;status:string;version:{id:string;number:number;scanStatus:string;scanMethod?:string|null;sha256?:string;sizeBytes:number;own:boolean}|null}
type Doc=LibraryDocument
type DocStatus='draft'|'published'|'archived'
type PageInput={cursor:string|null;status?:DocStatus;category?:string;search?:string;ids?:string[];purpose?:'finance'}
type DocumentPage={items:Doc[];cursor:string|null;done:boolean}
export type DocumentPageLoader=(input:PageInput)=>Promise<DocumentPage>
const cat:Record<string,string>={company:'Entreprise',products:'Produits',investment:'Investissement',finance:'Finances',traction:'Traction',team:'Équipe',technology:'Technologie',legal:'Juridique',compliance:'Conformité',other:'Autre'}
const status:Record<string,[string,string]>={draft:['Brouillon','b-scheduled'],published:['Publié','b-active'],archived:['Archivé','b-expired']}
const scan:Record<string,[string,string,typeof ShieldCheck]>={manual:['Vérifié manuellement (sans antivirus)','manual',ShieldCheck],manualPending:['Vérification manuelle en attente','wait',ShieldQuestion],clean:['Analyse antivirus : sain','ok',ShieldCheck],pending:['Analyse antivirus en attente','wait',ShieldQuestion],rejected:['Rejeté par l’analyse','bad',ShieldX]}
const size=(n:number)=>n>=1048576?(n/1048576).toLocaleString('fr',{maximumFractionDigits:1})+' Mo':Math.ceil(n/1024)+' Ko'
export function DocumentsPanel({roomId,documents,loadPage,applicants,applicantsTruncated=false,loadApplicantPage,roomStatus,canEdit,canReview,uploadEnabled,manualScan,reviewUrl,busy,run,onUploaded,goAccess}:{roomId:string;documents:Doc[];loadPage?:DocumentPageLoader;applicants?:AccessApplicant[];applicantsTruncated?:boolean;loadApplicantPage?:ApplicantPageLoader;roomStatus?:string;canEdit:boolean;canReview:boolean;uploadEnabled:boolean;manualScan:boolean;reviewUrl:(id:string)=>Promise<string|null>;busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>;onUploaded:()=>Promise<void>;goAccess:()=>void}){
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[filterStatus,setFilterStatus]=useState<DocStatus|''>('')
 const [filters,setFilters]=useState<Omit<PageInput,'cursor'>>({})
 const [navigation,setNavigation]=useState<{base:Doc[];filters:Omit<PageInput,'cursor'>;trail:(string|null)[]}>({base:documents,filters,trail:[null]})
 const trail=navigation.base===documents&&navigation.filters===filters?navigation.trail:[null]
 const cursor=trail[trail.length-1]
 const [attempt,setAttempt]=useState(0)
 const [result,setResult]=useState<{base:Doc[];filters:Omit<PageInput,'cursor'>;cursor:string|null;attempt:number;page:DocumentPage|null}|null>(null)
 const loader=useRef(loadPage)
 useEffect(()=>{loader.current=loadPage},[loadPage])
 const remote=!!loadPage
 useEffect(()=>{
  if(!remote||!loader.current)return
  let alive=true
  const key={base:documents,filters,cursor,attempt}
  void loader.current({...filters,cursor}).then(page=>{
   if(!alive)return
   if(!page.done&&(!page.cursor||page.cursor===cursor))throw Error('Invalid continuation')
   setResult({...key,page})
  }).catch(()=>{if(alive)setResult({...key,page:null})})
  return()=>{alive=false}
 },[remote,documents,filters,cursor,attempt])
 const current=result?.base===documents&&result.filters===filters&&result.cursor===cursor&&result.attempt===attempt?result:null
 const loading=remote&&!current
 const page=remote?current?.page:null
 const visible=remote?page?.items??[]:documents
 const [accessDoc,setAccessDoc]=useState<string|null>(null)
 const [opened,setOpened]=useState<Record<string,boolean>>({})
 useEffect(()=>{setOpened({});setAccessDoc(null)},[documents])
 async function open(doc:Doc){const w=window.open('about:blank','_blank','noopener=no');const url=await reviewUrl(doc.id);if(url&&w){w.location.href=url;setOpened(o=>({...o,[doc.id]:true}))}else{w?.close();toast.error('Aperçu indisponible')}}
 async function attest(doc:Doc,verdict:'clean'|'rejected'){if(!doc.version?.sha256)return;if(await confirm({title:verdict==='clean'?'Attester ce PDF comme sain ?':'Rejeter ce PDF ?',description:verdict==='clean'?'Vous confirmez avoir ouvert ce fichier précis (empreinte '+doc.version.sha256.slice(0,12)+'…) et n’y avoir rien constaté d’anormal. Aucun antivirus n’a été exécuté ; votre attestation est journalisée.':'Le document ne pourra pas être publié.',cancelLabel:'Annuler',confirmLabel:verdict==='clean'?'J’atteste':'Rejeter'}))await run({kind:'manualReview',roomId,documentId:doc.id,sha256:doc.version.sha256,verdict})}
 const act=async(doc:Doc,action:'publish'|'archive')=>{if(await confirm({title:action==='publish'?'Publier « '+doc.titleFr+' » ?':'Archiver « '+doc.titleFr+' » ?',description:action==='publish'?'Le document devient consultable par les investisseurs qui en ont le droit.':'Le document et les indicateurs qui en dépendent ne seront plus visibles.',cancelLabel:'Annuler',confirmLabel:action==='publish'?'Publier':'Archiver'}))await run({kind:'documentTransition',roomId,documentId:doc.id,action})}
 return <div className="dp">
  <section className="adm-card"><div className="dp-head"><h3><FileText size={18}/>Bibliothèque{!loading&&(!remote||page)?' ('+visible.length+(remote?' affichés':'')+')':''}</h3><button className="dr-btn ghost" onClick={goAccess}><KeyRound size={15}/>Gérer les droits</button></div>
   {remote&&<form className="dp-filters" onSubmit={e=>{e.preventDefault();setFilters({search:search.trim()||undefined,category:category||undefined,status:filterStatus||undefined});setAccessDoc(null);setOpened({})}}>
    <label>Rechercher un titre<input className="dr-input" type="search" maxLength={180} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Titre français ou anglais"/></label>
    <label>Catégorie<select className="dr-input" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Toutes</option>{Object.entries(cat).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>Statut<select className="dr-input" value={filterStatus} onChange={e=>setFilterStatus(e.target.value as DocStatus|'')}><option value="">Tous</option>{Object.entries(status).map(([key,label])=><option key={key} value={key}>{label[0]}</option>)}</select></label>
    <button className="dr-btn" type="submit" disabled={busy}>Rechercher</button>
    <button className="dr-btn ghost" type="button" disabled={busy} onClick={()=>{setSearch('');setCategory('');setFilterStatus('');setFilters({});setAccessDoc(null);setOpened({})}}>Réinitialiser</button>
   </form>}
   {loading?<p role="status">Chargement de la bibliothèque…</p>:remote&&!page?<p role="alert">Bibliothèque indisponible. <button className="dr-btn ghost" onClick={()=>setAttempt(n=>n+1)}>Réessayer</button></p>:visible.length?<ul className="dp-list">{visible.map(doc=>{const st=status[doc.status]??[doc.status,''],sc=(doc.version?.scanStatus==='clean'&&doc.version.scanMethod==='manual'?scan.manual:manualScan&&(doc.version?.scanStatus??'pending')==='pending'?scan.manualPending:scan[doc.version?.scanStatus??'pending'])??scan.pending;return <li key={doc.id}>
    <span className="dr-doc-icon" aria-hidden="true"><FileText size={20}/><small>PDF</small></span>
    <div className="dp-main"><strong>{doc.titleFr}</strong><span>{cat[doc.category]??doc.category}{doc.version&&<> · version {doc.version.number} · {size(doc.version.sizeBytes)}</>}</span><span className={'dp-scan '+sc[1]}><ScanIcon Icon={sc[2]}/>{sc[0]}</span></div>
    <span className={'am-badge '+st[1]}>{st[0]}</span>
    <div className="dp-actions">{applicants&&<button className="dr-btn ghost" aria-expanded={accessDoc===doc.id} onClick={()=>setAccessDoc(v=>v===doc.id?null:doc.id)}><KeyRound size={15}/>Droits du document</button>}{canReview&&doc.status==='draft'&&<button className="dr-btn ghost" onClick={()=>void open(doc)}><Eye size={15}/>Ouvrir</button>}{manualScan&&canReview&&doc.status==='draft'&&doc.version?.scanStatus==='pending'&&!doc.version.own&&<><button className="dr-btn" disabled={busy||!opened[doc.id]} title={opened[doc.id]?undefined:'Ouvrez d’abord le PDF'} onClick={()=>void attest(doc,'clean')}><ShieldCheck size={15}/>Attester sain</button><button className="dr-btn ghost danger" disabled={busy||!opened[doc.id]} onClick={()=>void attest(doc,'rejected')}><ShieldX size={15}/>Rejeter</button></>}{manualScan&&canReview&&doc.version?.scanStatus==='pending'&&doc.version.own&&<small className="dp-hint">Un autre administrateur doit vérifier ce PDF</small>}{canReview&&doc.status==='draft'&&doc.version?.scanStatus==='clean'&&!doc.version.own&&<button className="dr-btn" disabled={busy} onClick={()=>void act(doc,'publish')}><Globe2 size={15}/>Publier</button>}
     {canReview&&doc.status==='draft'&&doc.version?.own&&<small className="dp-hint">Un autre administrateur doit publier</small>}
     {canReview&&doc.status==='published'&&<button className="dr-btn ghost danger" disabled={busy} onClick={()=>void act(doc,'archive')}><Archive size={15}/>Archiver</button>}</div>
   {applicants&&accessDoc===doc.id&&<div className="dp-access-inline"><ApplicantDirectory initial={applicants} truncated={applicantsTruncated} loadPage={loadApplicantPage} busy={busy}>{(items,pageKey,pending)=><DocumentAccess key={doc.id+pageKey} roomId={roomId} roomStatus={roomStatus} documents={[{id:doc.id,title:doc.titleFr,status:doc.status}]} applicants={items} busy={busy||pending} run={run}/>}</ApplicantDirectory></div>}</li>})}</ul>:<div className="adm-zero"><FileText size={26}/><p>{remote&&!page?.done?'Aucun résultat dans ce lot. Continuez la recherche.':remote&&(filters.search||filters.category||filters.status)?'Aucun document correspondant dans ce lot.':'Aucun document pour l’instant.'}</p></div>}
   {remote&&page&&<div className="dp-pagination"><span role="status">Lot {trail.length} · {visible.length} document(s) affiché(s)</span><button className="dr-btn ghost" disabled={busy||trail.length===1} onClick={()=>{setNavigation({base:documents,filters,trail:trail.slice(0,-1)});setAccessDoc(null);setOpened({})}}>Précédent</button><button className="dr-btn" disabled={busy||page.done||!page.cursor} onClick={()=>{setNavigation({base:documents,filters,trail:[...trail,page.cursor]});setAccessDoc(null);setOpened({})}}>Suivant</button></div>}
   <p className="am-help">Chaque PDF est vérifié (format, taille, empreinte SHA-256) puis doit être vérifié avant publication :  {manualScan?'en recette, par l’attestation manuelle d’un administrateur qui n’est pas l’auteur (aucun antivirus n’est exécuté).':'par une analyse antivirus.'} La publication exige un second administrateur. Les investisseurs ne reçoivent jamais d’URL de stockage : chaque consultation passe par un ticket à usage unique.</p></section>
  {canEdit&&<section className="adm-card"><h3><UploadCloud size={18}/>Ajouter un document</h3>{uploadEnabled?<DocumentUpload roomId={roomId} maxFiles={20} onUploaded={async()=>{}} onSettled={onUploaded}/>:<p className="am-help">Le téléversement est désactivé sur cet environnement.</p>}</section>}
 </div>
}
function ScanIcon({Icon}:{Icon:typeof ShieldCheck}){return <Icon size={13}/>}
