import { useEffect,useRef,useState,lazy } from 'react'
import { DeferredPanel } from '../../components/ui/DeferredPanel'
import { Building2,LockKeyhole,ArrowRight,ArrowLeft,LogOut,Globe2,FileText,RefreshCw,LayoutDashboard,Menu,ChevronRight,Hourglass,ShieldCheck,Inbox,Eye,Download,Boxes,TrendingUp,Landmark,Rocket,Users,Cpu,Scale,FolderLock } from 'lucide-react'
import { JourneyFrame } from '../onboarding/JourneyFrame'
import { OverlayHost } from '@ui-sdk/react/overlays'

import { parseBlocks } from '../blocks/schema'
import type { Block } from '../blocks/schema'
import { SearchField } from '../../components/ui/SearchField'

import type { Answer } from '../intelligence/retrieval'

import type { Question,Thread,QuestionAction } from '../qa/Questions'


import type { MetricView } from '../finance/FinanceView'
import { authClient } from '../../lib/auth-client'
import { brandFor } from '../brand/products'
import type { CSSProperties } from 'react'
const BlockView=lazy(()=>import('../blocks/BlockView').then(m=>({default:m.BlockView})))
const IntelligencePanel=lazy(()=>import('../intelligence/IntelligencePanel').then(m=>({default:m.IntelligencePanel})))
const Questions=lazy(()=>import('../qa/Questions').then(m=>({default:m.Questions})))
const PdfReader=lazy(()=>import('../documents/PdfReader').then(m=>({default:m.PdfReader})))
const FinanceView=lazy(()=>import('../finance/FinanceView').then(m=>({default:m.FinanceView})))
type Section={id:string;versionId:string;slug?:string;blocksFr?:string|null;blocksEn?:string|null;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;category:string;order:number;publishedAt:number}
type DocumentItem={id:string;titleFr:string;titleEn:string;category:string;version:number;sizeBytes:number;download:boolean}
type DocumentPage={items:DocumentItem[];cursor:string|null;done:boolean}
export type Overview={name:string;rooms:{id:string;name:string}[];room:{id:string;name:string}|null;nda:{version:string;textFr:string;textEn:string}|null;sections:Section[];images?:Record<string,{src:string;width:number;height:number}>;documents:DocumentItem[];documentPage?:Omit<DocumentPage,'items'>;metrics:MetricView[];qaEnabled:boolean;questions:Question[];analytics:{allowed:boolean}|null;aiEnabled:boolean;aiExternal:boolean}
const dictionary={fr:{private:'ESPACE INVESTISSEUR',welcome:'Bienvenue',overview:'Vue d’ensemble',search:'Rechercher dans les sections accessibles',empty:'Aucun contenu publié ne vous est encore accessible.',noRoom:'ADC n’a pas encore attribué de salle à votre compte.',nda:'Accord de confidentialité',agree:'J’ai lu et j’accepte cette version de l’accord.',continue:'Accepter et continuer',refresh:'Actualiser',expired:'Votre accès a changé ou la connexion est indisponible. Reconnectez-vous.',logout:'Déconnexion',profile:'Mon profil',published:'Publié le',error:'Impossible de terminer cette action.',none:'Aucun résultat.',room:'Salle de données',choose:'Choisir une salle',language:'EN'},en:{private:'INVESTOR ROOM',welcome:'Welcome',overview:'Overview',search:'Search accessible sections',empty:'No published content is currently available to you.',noRoom:'ADC has not assigned a room to your account yet.',nda:'Confidentiality agreement',agree:'I have read and accept this version of the agreement.',continue:'Accept and continue',refresh:'Refresh',expired:'Your access has changed or the connection is unavailable. Please sign in again.',logout:'Sign out',profile:'My profile',published:'Published on',error:'Unable to complete this action.',none:'No results.',room:'Data room',choose:'Select a room',language:'FR'}} as const
type Locale=keyof typeof dictionary
export function InvestorRoom({initial,refresh,acceptNda,questionRead,questionSend,engagement,intelligence,loadDocuments,resolveDocuments,adminPreview=false}:{adminPreview?:boolean;initial:Overview;loadDocuments?:(roomId:string,cursor:string)=>Promise<DocumentPage>;resolveDocuments?:(roomId:string,documentIds:string[])=>Promise<DocumentItem[]>;refresh:(roomId?:string)=>Promise<Overview|null>;acceptNda:(roomId:string,version:string)=>Promise<{ok:boolean}>;questionRead:(roomId:string,id:string)=>Promise<Thread|null>;questionSend:(roomId:string,a:QuestionAction)=>Promise<{ok:boolean}>;intelligence:(a:{roomId:string;question:string;lang:Locale;externalConsent:boolean})=>Promise<Answer>;engagement:(a:{kind:'consent';roomId:string;allowed:boolean}|{kind:'section';roomId:string;sectionId:string})=>Promise<{ok:boolean}>}){
 const [lang,setLang]=useState<Locale>('fr'),[data,setData]=useState<Overview|null>(initial),[search,setSearch]=useState(''),[active,setActive]=useState<string|null>(null),[activeDocument,setActiveDocument]=useState<string|null>(null),[agreedVersion,setAgreedVersion]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[menu,setMenu]=useState(false)
 const [hydrated,setHydrated]=useState(false)
 useEffect(()=>{setHydrated(true)},[])
 const t=dictionary[lang]
 const sequence=useRef(0)
 const agreed=!!data?.nda&&agreedVersion===data.nda.version
 const roomId=data?.room?.id
 // A hidden tab does not poll. Keep one request in flight and bound stale display.
 const refreshRef=useRef(refresh),busyRef=useRef(busy),verifiedAt=useRef(Date.now())
 useEffect(()=>{refreshRef.current=refresh;busyRef.current=busy},[refresh,busy])
 useEffect(()=>{
  let alive=true,inFlight=false,lastStart=Date.now(),blockedUntil=0
  async function load(){
   const now=Date.now()
   if(!alive||inFlight||busyRef.current||document.visibilityState!=='visible'||now<blockedUntil||now-lastStart<60000)return
   inFlight=true;lastStart=now;const token=++sequence.current
   try{const next=await refreshRef.current(roomId);if(!alive||token!==sequence.current)return;if(next){verifiedAt.current=Date.now();setData(next)}else setData(null)}
   catch{blockedUntil=Date.now()+60000}
   finally{inFlight=false}
  }
  const tick=()=>{if(document.visibilityState!=='visible')return;if(Date.now()-verifiedAt.current>=90000){alive=false;sequence.current++;setData(null);return}void load()}
  const timer=window.setInterval(tick,5000)
  window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick)
  return ()=>{alive=false;sequence.current++;window.clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick)}
 },[roomId])
 useEffect(()=>{document.documentElement.lang=lang},[lang])
 const title=(s:Section)=>lang==='fr'?s.titleFr:s.titleEn
 const body=(s:Section)=>lang==='fr'?s.bodyFr:s.bodyEn
 const visible=(data?.sections??[]).filter(s=>!search||[title(s),body(s)].some(v=>v.toLocaleLowerCase(lang).includes(search.toLocaleLowerCase(lang))))
 const selected=visible.find(s=>s.id===active)
 // Supplemental pages are valid only for the current verified overview, never for a later refresh.
 const [library,setLibrary]=useState<{base:Overview;page:DocumentPage}|null>(null)
 const [pagePending,setPagePending]=useState<Overview|null>(null),[pageError,setPageError]=useState<Overview|null>(null)
 const pageFlight=useRef<Overview|null>(null)
 const currentPage=data&&library?.base===data?library.page:null
 const documents=currentPage?.items??data?.documents??[]
 const cursor=currentPage?currentPage.cursor:data?.documentPage?.cursor??null
 const hasMore=!!loadDocuments&&!!cursor&&!(currentPage?.done??data?.documentPage?.done)
 async function moreDocuments(){
  if(!data||!roomId||data.nda||!cursor||!loadDocuments||pageFlight.current===data)return
  const base=data,token=sequence.current
  pageFlight.current=base;setPagePending(base);setPageError(null)
  try{
   const next=await loadDocuments(roomId,cursor)
   if(sequence.current!==token)return
   if(!next.done&&(!next.cursor||next.cursor===cursor))throw Error('Invalid continuation')
   const merged=new Map(documents.map(d=>[d.id,d]))
   for(const item of next.items)merged.set(item.id,item)
   setLibrary({base,page:{...next,items:[...merged.values()]}})
  }catch{if(sequence.current===token)setPageError(base)}
  finally{if(pageFlight.current===base){pageFlight.current=null;setPagePending(null)}}
 }
 const [embedded,setEmbedded]=useState<{base:Overview;section:string;locale:Locale;items:DocumentItem[];failed:boolean}|null>(null)
 const [resolveAttempt,retryResolve]=useState(0)
 const resolveRef=useRef(resolveDocuments)
 useEffect(()=>{resolveRef.current=resolveDocuments},[resolveDocuments])
 const canResolve=!!resolveDocuments
 useEffect(()=>{
  if(!data||!roomId||data.nda||!selected||!canResolve||!resolveRef.current)return
  const resolver=resolveRef.current,base=data,section=selected.id
  const refs=[...new Set((safeBlocks(lang==='fr'?selected.blocksFr:selected.blocksEn??selected.blocksFr)??[]).flatMap(b=>b.type==='document'&&b.documentId?[b.documentId]:[]))]
  let alive=true
  // The overview identity and effect cleanup invalidate obsolete resolutions. A failed refresh alone must not strand a section in its loading state.
  async function resolve(){
   try{
    const items:DocumentItem[]=[]
    for(let i=0;i<refs.length;i+=100){
     const batch=await resolver(roomId!,refs.slice(i,i+100))
     if(!alive)return
     items.push(...batch)
    }
    if(alive)setEmbedded({base,section,locale:lang,items,failed:false})
   }catch{if(alive)setEmbedded({base,section,locale:lang,items:[],failed:true})}
  }
  void resolve()
  return ()=>{alive=false}
 },[data,roomId,selected,lang,canResolve,resolveAttempt])
 const sectionResult=embedded?.base===data&&embedded.section===selected?.id&&embedded.locale===lang?embedded:null
 const sectionDocuments=canResolve?sectionResult?.items??[]:documents
 const checkingReferences=canResolve&&!sectionResult&&!!selected&&(safeBlocks(lang==='fr'?selected.blocksFr:selected.blocksEn??selected.blocksFr)??[]).some(b=>b.type==='document'&&!!b.documentId)
 const selectedDocument=(selected?sectionDocuments:documents).find(d=>d.id===activeDocument)
 async function reload(){setBusy(true);setError(false);const token=++sequence.current;try{const next=await refresh(roomId);if(token===sequence.current){if(next)verifiedAt.current=Date.now();setData(next)}}catch{if(token===sequence.current)setError(true)}finally{setBusy(false)}}
 async function approve(){if(!data?.nda||!roomId||!agreed)return;setBusy(true);setError(false);sequence.current++;try{const r=await acceptNda(roomId,data.nda.version);if(!r.ok)throw new Error('Denied');const token=++sequence.current;const next=await refresh(roomId);if(token===sequence.current){if(next)verifiedAt.current=Date.now();setData(next)};setAgreedVersion(null)}catch{setError(true)}finally{setBusy(false)}}
 function openSection(id:string){setActive(id);if(roomId&&data?.analytics?.allowed)void engagement({kind:'section',roomId,sectionId:id}).catch(()=>{})}
 async function consent(allowed:boolean){if(!roomId)return;setBusy(true);try{const result=await engagement({kind:'consent',roomId,allowed});if(!result.ok)throw Error('Unavailable');await reload()}catch{setError(true)}finally{setBusy(false)}}
 async function logout(){try{const r=await authClient.signOut();if(r.error)throw new Error('Sign out failed');sequence.current++;setData(null);location.replace('/')}catch{setError(true)}}
 const sections=data?.sections??[]
 const index=selected?sections.findIndex(s=>s.id===selected.id):-1
 const fr=lang==='fr'
 const date=(n:number)=>new Intl.DateTimeFormat(lang,{dateStyle:'long',timeZone:'UTC'}).format(n)
 function go(id:string|null){setSearch('');setActiveDocument(null);setMenu(false);if(id)openSection(id);else setActive(null);document.querySelector('.dr-main')?.scrollTo({top:0,behavior:'smooth'})}
 if(!data)return <JourneyFrame lang={lang} setLang={setLang} tone="alert"><div className="frame-emblem is-alert"><LockKeyhole size={30} aria-hidden="true"/></div><h1>{fr?'Session interrompue.':'Session ended.'}</h1><p role="alert" className="frame-lead">{t.expired}</p><a className="primary journey-primary" href={adminPreview?'/admin':'/'}>{adminPreview?(fr?'Retour à l’administration':'Back to administration'):(fr?'Se reconnecter':'Sign in again')}<ArrowRight size={19}/></a></JourneyFrame>
 const navItem=(s:Section)=>{const b=brandFor(s.slug),Icon=categoryIcon(s.category);return <button key={s.id} className={'dr-nav-item'+(active===s.id?' is-active':'')} aria-current={active===s.id?'page':undefined} disabled={!hydrated} onClick={()=>go(s.id)} {...brandStyle(s.slug)}>{b?<img src={b.logo} alt="" width={22} height={22}/>:<Icon size={18} aria-hidden="true"/>}<span>{title(s)}</span></button>}
 return <div className={'dr'+(menu?' menu-open':'')}>
  <aside className="dr-side" id="adc-investor-navigation" aria-label={t.room}>
   <a className="dr-brand" href={adminPreview?'/admin?roomId='+encodeURIComponent(roomId??''):'/investor'}><img src="/adc-logo-mark.png" alt="African Digit Consulting"/></a>
   <div className="dr-room"><span className="dr-label">{t.room}</span>{data.rooms.length>1?<select aria-label={t.choose} value={roomId??''} onChange={e=>location.assign('/investor?roomId='+encodeURIComponent(e.target.value))}><option value="" disabled>{t.choose}</option>{data.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>:<strong>{data.room?.name??'—'}</strong>}</div>
   <nav className="dr-nav">
    <button className={'dr-nav-item'+(!active?' is-active':'')} aria-current={!active?'page':undefined} disabled={!hydrated} onClick={()=>go(null)}><LayoutDashboard size={18} aria-hidden="true"/><span>{t.overview}</span></button>
    {groupByCategory(sections).map(([c,items])=><div key={c} className="dr-nav-group"><p className="dr-label dr-nav-title">{categoryLabel(c,lang)}</p>{items.map(navItem)}</div>)}
   </nav>
   <div className="dr-user"><span className="dr-avatar" aria-hidden="true">{initials(data.name)}</span><div><strong>{data.name}</strong>{adminPreview?<a href={'/admin?roomId='+encodeURIComponent(roomId??'')}>{fr?'Retour à l’administration':'Back to administration'}</a>:<a href="/access">{t.profile}</a>}</div>{!adminPreview&&<button className="dr-icon" onClick={()=>void logout()} aria-label={t.logout} title={t.logout}><LogOut size={17}/></button>}</div>
  </aside>
  <button className="dr-scrim" aria-label={fr?'Fermer le menu':'Close menu'} onClick={()=>setMenu(false)} tabIndex={menu?0:-1}/>
  <main className="dr-main">
   <header className="dr-top">
    <button className="dr-icon dr-menu" aria-label={fr?'Ouvrir le menu':'Open menu'} aria-expanded={menu} aria-controls="adc-investor-navigation" disabled={!hydrated} onClick={()=>setMenu(true)}><Menu size={20}/></button>
    <nav className="dr-crumbs" aria-label={fr?'Fil d’Ariane':'Breadcrumb'}><LockKeyhole size={14} aria-hidden="true"/><button onClick={()=>go(null)}>{data.room?.name??t.private}</button>{selected&&<><ChevronRight size={14} aria-hidden="true"/><span>{title(selected)}</span></>}</nav>
    <div className="dr-actions"><button className="dr-icon" onClick={()=>void reload()} disabled={busy} aria-label={t.refresh} title={t.refresh}><RefreshCw size={17} className={busy?'spin':''}/></button><button className="dr-pill" onClick={()=>setLang(l=>l==='fr'?'en':'fr')}><Globe2 size={16}/>{t.language}</button></div>
   </header>
   {adminPreview&&<p className="dr-alert" role="status">{fr?'Aperçu administratif · Pages et PDF publiés (métadonnées uniquement). Aucun accès investisseur simulé, aucune action ni statistique enregistrée.':'Administrative preview · Published pages and PDF metadata only. No investor permissions simulated, no actions or analytics recorded.'}</p>}
   {error&&<p role="alert" className="dr-alert">{t.error}</p>}
   {!data.room?<section className="dr-empty"><div className="frame-emblem"><Hourglass size={30} aria-hidden="true"/></div><h1>{fr?'Votre accès est en préparation.':'Your access is being prepared.'}</h1><p>{t.noRoom}</p><a className="dr-link" href="/access">{t.profile}<ArrowRight size={15}/></a></section>
   :data.nda?<section className="dr-nda"><div className="frame-emblem"><ShieldCheck size={30} aria-hidden="true"/></div><p className="journey-kicker">{t.nda} · {data.nda.version}</p><h1>{fr?'Avant d’entrer dans la salle.':'Before entering the room.'}</h1><p className="dr-muted">{fr?'Lisez et acceptez l’accord de confidentialité pour accéder aux contenus.':'Read and accept the confidentiality agreement to access the content.'}</p><div className="dr-nda-text" tabIndex={0}>{fr?data.nda.textFr:data.nda.textEn}</div><label className="dr-check"><input type="checkbox" checked={agreed} onChange={e=>setAgreedVersion(e.target.checked?data.nda?.version??null:null)}/><span>{t.agree}</span></label><button className="primary journey-primary" disabled={!agreed||busy} onClick={()=>void approve()}>{t.continue}<ArrowRight size={18}/></button></section>
   :selected?<article key={selected.id} className="dr-article" {...brandStyle(selected.slug)}>
     <button className="dr-back" onClick={()=>go(null)}><ArrowLeft size={15}/>{t.overview}</button>
     <header className="dr-article-head">{brandFor(selected.slug)?<img className="dr-article-logo" src={brandFor(selected.slug)!.logo} alt="" width={84} height={84}/>:<span className="dr-article-icon">{(()=>{const I=categoryIcon(selected.category);return <I size={30}/>})()}</span>}<div><p className="journey-kicker">{categoryLabel(selected.category,lang)}</p><h1>{title(selected)}</h1><p className="dr-muted">{t.published} {date(selected.publishedAt)}</p></div></header>
     {(()=>{const blocks=safeBlocks(lang==='fr'?selected.blocksFr:selected.blocksEn??selected.blocksFr);return blocks?<DeferredPanel lang={lang}><BlockView blocks={blocks} lang={lang} documents={sectionDocuments} images={data.images??{}} openDocument={adminPreview?undefined:id=>setActiveDocument(id)}/></DeferredPanel>:<div className="dr-prose">{body(selected)}</div>})()}
     {checkingReferences&&<p className="dr-muted" role="status">{fr?'Vérification des documents…':'Checking documents…'}</p>}
     {canResolve&&sectionResult?.failed&&<p className="dr-alert" role="alert">{fr?'Impossible de vérifier les PDF de cette rubrique.':'Unable to verify the PDFs in this section.'} <button className="dr-btn" onClick={()=>retryResolve(n=>n+1)}>{t.refresh}</button></p>}
     {selectedDocument&&data.room&&<DeferredPanel lang={lang}><PdfReader key={selectedDocument.id+'-'+selectedDocument.version} roomId={data.room.id} documentId={selectedDocument.id} sizeBytes={selectedDocument.sizeBytes} title={fr?selectedDocument.titleFr:selectedDocument.titleEn} viewer={data.name} lang={lang} onClose={()=>setActiveDocument(null)}/></DeferredPanel>}
     {data.metrics.some(m=>m.sectionId===selected.id)&&<DeferredPanel lang={lang}><FinanceView metrics={data.metrics.filter(m=>m.sectionId===selected.id)} lang={lang}/></DeferredPanel>}
     <nav className="dr-pager">{index>0?<button onClick={()=>go(sections[index-1].id)}><ArrowLeft size={16}/><span><small>{fr?'Précédent':'Previous'}</small>{title(sections[index-1])}</span></button>:<span/>}{index<sections.length-1&&<button className="next" onClick={()=>go(sections[index+1].id)}><span><small>{fr?'Suivant':'Next'}</small>{title(sections[index+1])}</span><ArrowRight size={16}/></button>}</nav>
    </article>
   :<div className="dr-overview">
     <section className="dr-hero"><div className="dr-hero-glow" aria-hidden="true"/><p className="journey-kicker">{t.private}</p><h1>{t.welcome}, {data.name.split(' ')[0]}.</h1><p>{fr?'Explorez African Digit Consulting, ses produits et les éléments mis à votre disposition dans cette salle.':'Explore African Digit Consulting, its products and the materials made available to you in this room.'}</p>
      <ul className="dr-stats"><li><strong>{sections.length}</strong>{fr?'rubriques':'sections'}</li><li><strong>{documents.length}{hasMore?'+':''}</strong>{hasMore?(fr?'documents chargés':'documents loaded'):'documents'}</li><li><ShieldCheck size={16}/>{fr?'Accès confidentiel':'Confidential access'}</li></ul></section>
     <SearchField label={t.search} clearLabel={fr?'Effacer la recherche':'Clear search'} value={search} onChange={v=>{setSearch(v);setActiveDocument(null);setActive(null)}}/>
     {visible.length?<section><h2 className="dr-h2">{search?(fr?'Résultats':'Results'):(fr?'Rubriques':'Sections')}</h2><div className="dr-grid">{visible.map((s,i)=>{const b=brandFor(s.slug),Icon=categoryIcon(s.category);return <button key={s.id} className={'dr-card'+(b?' is-product':'')} style={{...brandStyle(s.slug).style,animationDelay:Math.min(i,8)*70+'ms'}} data-product={brandStyle(s.slug)['data-product']} disabled={!hydrated} onClick={()=>go(s.id)}>
       <span className="dr-card-mark">{b?<img src={b.logo} alt="" width={b?56:24} height={56}/>:<Icon size={22} aria-hidden="true"/>}</span>
       <span className="dr-card-cat">{categoryLabel(s.category,lang)}</span><span className="dr-card-title">{title(s)}</span><span className="dr-card-text">{excerpt(s,lang)}</span><span className="dr-card-go">{fr?'Découvrir':'Explore'}<ArrowRight size={15}/></span></button>})}</div></section>
     :<section className="dr-empty small"><Inbox size={28} aria-hidden="true"/><p>{search?t.none:t.empty}</p></section>}
     {!search&&(documents.length>0||hasMore)&&<section><h2 className="dr-h2">{adminPreview?(fr?'Documents publiés':'Published documents'):(fr?'Documents autorisés':'Authorized documents')}</h2><ul className="dr-docs">{documents.map(doc=>{const href='/api/documents/file?roomId='+encodeURIComponent(data.room!.id)+'&documentId='+encodeURIComponent(doc.id);return <li key={doc.id}><span className="dr-doc-icon" aria-hidden="true"><FileText size={20}/><small>PDF</small></span><div><strong>{fr?doc.titleFr:doc.titleEn}</strong><span>{categoryLabel(doc.category,lang)} · v{doc.version} · {formatSize(doc.sizeBytes,lang)}</span></div><div className="dr-doc-actions">{adminPreview?<span>{fr?'Aperçu du titre':'Title preview'}</span>:<><button className="dr-btn" onClick={()=>setActiveDocument(doc.id)}><Eye size={16}/>{fr?'Consulter':'View'}</button>{doc.download&&<a className="dr-btn ghost" href={href+'&download=1'}><Download size={16}/>{fr?'Télécharger':'Download'}</a>}</>}</div></li>})}</ul>{hasMore&&<button className="dr-btn" disabled={!hydrated||pagePending===data||busy} onClick={()=>void moreDocuments()}>{pagePending===data?(fr?'Chargement…':'Loading…'):fr?'Charger plus de documents':'Load more documents'}</button>}{pageError===data&&<p className="dr-alert" role="alert">{fr?'Chargement impossible. Réessayez.':'Unable to load. Try again.'}</p>}</section>}
     {selectedDocument&&data.room&&!search&&<DeferredPanel lang={lang}><PdfReader key={selectedDocument.id+'-'+selectedDocument.version} roomId={data.room.id} documentId={selectedDocument.id} sizeBytes={selectedDocument.sizeBytes} title={fr?selectedDocument.titleFr:selectedDocument.titleEn} viewer={data.name} lang={lang} onClose={()=>setActiveDocument(null)}/></DeferredPanel>}
     {!search&&data.metrics.length>0&&<DeferredPanel lang={lang}><FinanceView metrics={data.metrics} lang={lang}/></DeferredPanel>}
     {data.aiEnabled&&data.room&&!search&&!selectedDocument&&<DeferredPanel lang={lang}><IntelligencePanel key={data.room.id+':'+lang+':'+JSON.stringify([data.sections.map(s=>[s.id,s.versionId]),data.metrics.map(m=>m.id)])} lang={lang} external={data.aiExternal} ask={(question,externalConsent)=>intelligence({roomId:data.room!.id,question,lang,externalConsent})} open={id=>go(id)}/></DeferredPanel>}
     {data.qaEnabled&&data.room&&!search&&!selectedDocument&&<DeferredPanel lang={lang}><Questions items={data.questions} lang={lang} read={id=>questionRead(data.room!.id,id)} send={async a=>{const result=await questionSend(data.room!.id,a);if(result.ok)await reload();return result}}/></DeferredPanel>}
     {data.analytics&&<section className="dr-consent"><label className="dr-switch"><input type="checkbox" role="switch" checked={data.analytics.allowed} disabled={busy} onChange={e=>void consent(e.target.checked)}/><span aria-hidden="true"/>{fr?'Autoriser les statistiques facultatives de consultation':'Allow optional engagement analytics'}</label><p>{fr?'Facultatif, sans impact sur vos accès. Mesure par jour, sans durée ni adresse IP. Retrait possible à tout moment ; historique conservé au maximum 90 jours.':'Optional, does not affect access. Daily counts, no duration or IP. Withdraw anytime; history retained up to 90 days.'}</p></section>}
    </div>}
   <footer className="dr-foot"><span><LockKeyhole size={13}/>{fr?'Contenu confidentiel — ne pas diffuser':'Confidential — do not distribute'}</span><span>African Digit Consulting © 2026</span></footer>
  </main>
  <OverlayHost/>
 </div>
}
const icons:Record<string,typeof FileText>={company:Building2,products:Boxes,investment:TrendingUp,finance:Landmark,traction:Rocket,team:Users,technology:Cpu,legal:Scale,compliance:ShieldCheck,documents:FolderLock}
function categoryIcon(c:string){return icons[c]??FileText}
const labels:Record<string,[string,string]>={company:['Entreprise','Company'],products:['Produit','Product'],investment:['Investissement','Investment'],finance:['Finances','Finance'],traction:['Traction','Traction'],team:['Équipe','Team'],technology:['Technologie','Technology'],legal:['Juridique','Legal'],compliance:['Conformité','Compliance'],documents:['Documents','Documents'],other:['Autre','Other']}
function categoryLabel(c:string,lang:Locale){const l=labels[c];return l?(lang==='fr'?l[0]:l[1]):c}
function initials(name:string){return name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]!.toUpperCase()).join('')||'·'}
function formatSize(n:number,lang:Locale){return n>=1048576?(n/1048576).toLocaleString(lang,{maximumFractionDigits:1})+(lang==='fr'?' Mo':' MB'):Math.ceil(n/1024)+(lang==='fr'?' Ko':' KB')}
function brandStyle(slug?:string){const b=brandFor(slug);return b?{style:{'--product':b.accent,'--product-tint':b.tint} as CSSProperties,'data-product':b.name}:{style:undefined,'data-product':undefined}}

function safeBlocks(json?:string|null):Block[]|null{try{return parseBlocks(json)}catch{return null}}

function groupByCategory<T extends {category:string}>(items:T[]):[string,T[]][]{const m=new Map<string,T[]>();for(const i of items){m.set(i.category,[...(m.get(i.category)??[]),i])}return [...m.entries()]}
function excerpt(s:Section,lang:Locale){
 const blocks=safeBlocks(lang==='fr'?s.blocksFr:s.blocksEn??s.blocksFr)
 const text=(blocks?.map(b=>b.type==='paragraph'?b.text:b.type==='quote'?b.text:b.type==='callout'?[b.title,b.text].filter(Boolean).join(' — '):'').find(Boolean))??(lang==='fr'?s.bodyFr:s.bodyEn)
 const t=text.replace(/\s+/g,' ').trim();return t.length>140?t.slice(0,140).replace(/\s+\S*$/,'')+'…':t
}
