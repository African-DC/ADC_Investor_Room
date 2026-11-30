import { useEffect,useMemo,useRef,useState } from 'react'
import { confirm } from '@ui-sdk/react/alert-dialog'
const ask=(title:string)=>confirm({title,description:'Cette action est journalisée.',cancelLabel:'Annuler',confirmLabel:'Confirmer'})
import { Eye,PenLine,Save,Send,CheckCircle2,Archive,Plus,FileText,Undo2,ImagePlus,Lock,Search,ChevronDown,PanelLeft } from 'lucide-react'
import { BlockEditor,emptyBlock } from './BlockEditor'
import { BlockView } from './BlockView'
import type { ImageMap } from './BlockView'
import { parseBlocks,textToBlocks,blocksToText,newId } from './schema'
import type { Block } from './schema'
import { brandFor } from '../brand/products'
import type { AdminCommand } from '../admin/contracts'
import { templates } from '../admin/contentTemplates'
import { DocumentUpload } from '../admin/DocumentUpload'
import type { UploadedDocument } from '../admin/DocumentUpload'
import './pages-workspace.css'
type Latest={id:string;number:number;state:string;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;blocksFr?:string|null;blocksEn?:string|null;source:string;own:boolean;reviewNote?:string|null}
export type EditorSection={id:string;slug:string;category:string;order:number;published:boolean;publishedNumber?:number|null;latest:Latest|null}
type Doc={id:string;titleFr:string;titleEn:string;status?:string}
const categories:[string,string][]=[['company','Entreprise'],['products','Produit'],['investment','Investissement'],['finance','Finances'],['traction','Traction'],['team','Équipe'],['technology','Technologie'],['legal','Juridique'],['compliance','Conformité'],['documents','Documents'],['updates','Actualités']]
const stateLabel:Record<string,string>={draft:'Brouillon',review:'En relecture',changes:'À corriger',approved:'Approuvée',published:'Publiée',archived:'Archivée'}
function load(json:string|null|undefined,fallback:string){try{return parseBlocks(json)??textToBlocks(fallback)}catch{return textToBlocks(fallback)}}
export function PageEditor({roomId,sections,documents:serverDocuments,canEdit,canReview,busy,run,images:serverImages={},uploadImage,uploadEnabled=false,onDocumentUploaded,goDocuments}:{roomId:string;sections:EditorSection[];documents:Doc[];canEdit:boolean;canReview:boolean;busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>;images?:ImageMap;uploadEnabled?:boolean;onDocumentUploaded?:()=>Promise<void>;goDocuments?:()=>void;uploadImage:(f:{dataUrl:string;width:number;height:number})=>Promise<string|null>}){
 const [localImages,setLocalImages]=useState<ImageMap>({}),[uploading,setUploading]=useState(false),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(false),images={...serverImages,...localImages}
 const upload=async(f:{dataUrl:string;width:number;height:number})=>{setUploading(true);try{const id=await uploadImage(f);if(id)setLocalImages(m=>({...m,[id]:{src:f.dataUrl,width:f.width,height:f.height}}));return id}finally{setUploading(false)}}
 const [docBusy,setDocBusy]=useState(false),[noticeBlock,setNoticeBlock]=useState<string|null>(null),[docNotice,setDocNotice]=useState(''),[docTarget,setDocTarget]=useState<{id:string;lang:'fr'|'en'}|null>(null),[localDocs,setLocalDocs]=useState<Doc[]>([])
 const documents=[...serverDocuments,...localDocs.filter(d=>!serverDocuments.some(s=>s.id===d.id))]
 const [hydrated,setHydrated]=useState(false)
 useEffect(()=>{setHydrated(true)},[])
 const sorted=useMemo(()=>[...sections].sort((a,b)=>a.order-b.order),[sections])
 const [current,setCurrent]=useState<string|'new'|null>(sorted[0]?.id??null)
 const section=sorted.find(s=>s.id===current)
 const [queue,setQueue]=useState(false),[noteOpen,setNoteOpen]=useState(false),[note,setNote]=useState('')
 const frozen=section?.latest?.state==='review'||section?.latest?.state==='approved'
 const editable=canEdit&&!frozen
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[listOpen,setListOpen]=useState(true)
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const visible=sorted.filter(s=>(filter==='all'||(filter==='online'?s.published:s.latest?.state===filter))&&normalize([s.latest?.titleFr,s.slug,categories.find(c=>c[0]===s.category)?.[1]].join(' ')).includes(normalize(search.trim())))
 const [meta,setMeta]=useState({slug:'',category:'company',order:10,titleFr:'',titleEn:'',source:''})
 const [fr,setFr]=useState<Block[]>([]),[en,setEn]=useState<Block[]>([]),[lang,setLang]=useState<'fr'|'en'>('fr'),[mode,setMode]=useState<'edit'|'preview'>('edit'),[dirty,setDirty]=useState(false)
 const loaded=useRef<{current:string|null;version:string|undefined}>({current:null,version:undefined})
 const remoteChanged=!!section&&dirty&&loaded.current.current===current&&loaded.current.version!==section.latest?.id
 useEffect(()=>{
  if(!current&&sorted.length){setCurrent(sorted[0].id);return}
  if(loaded.current.current===current&&(loaded.current.version===section?.latest?.id||dirty))return
  loaded.current={current,version:section?.latest?.id}
  if(current==='new'){setMeta({slug:'',category:'company',order:(sorted.at(-1)?.order??0)+10,titleFr:'',titleEn:'',source:''});setFr([{id:newId(),type:'paragraph',text:''}]);setEn([]);setDirty(false);return}
  if(!section)return
  const l=section.latest;setMeta({slug:section.slug,category:section.category,order:section.order,titleFr:l?.titleFr??'',titleEn:l?.titleEn??'',source:l?.source??''})
  setFr(load(l?.blocksFr,l?.bodyFr??''));setEn(load(l?.blocksEn,l?.bodyEn??''));setDirty(false)
 },[current,section?.latest?.id,dirty,sorted])
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 useEffect(()=>{if(current==='new'&&!dirty&&!saving){const created=sorted.find(s=>s.slug===meta.slug);if(created)setCurrent(created.id)}},[current,dirty,saving,sorted,meta.slug])
 const blocks=lang==='fr'?fr:en,setBlocks=(b:Block[])=>{(lang==='fr'?setFr:setEn)(b);setDirty(true)}
 const duplicate=current==='new'&&sorted.some(s=>s.slug===meta.slug)
 const invalidBlocks=useMemo(()=>{try{parseBlocks(JSON.stringify(fr));parseBlocks(JSON.stringify(en));return [...fr,...en].some(b=>b.type==='document'&&!b.documentId)}catch{return true}},[fr,en])
 const bodyFor=(items:Block[],language:'fr'|'en')=>blocksToText(items).trim()||(items.some(b=>b.type==='document'&&b.documentId)?(language==='fr'?'Documents joints':'Attached documents'):'')
 const englishIncomplete=en.length>0&&!bodyFor(en,'en')
 const valid=!englishIncomplete&&!!meta.slug.match(/^[a-z0-9-]{1,80}$/)&&!duplicate&&!!meta.titleFr.trim()&&meta.titleFr.trim().length<=180&&meta.titleEn.trim().length<=180&&!!bodyFor(fr,'fr')&&!!meta.source.trim()&&meta.source.trim().length<=2000&&Number.isSafeInteger(meta.order)&&meta.order>=0&&meta.order<=10000&&!invalidBlocks&&!remoteChanged
 const blocked=!hydrated||busy||saving||uploading||docBusy||(current!==null&&loaded.current.current!==current)
 const missing=[!meta.slug.match(/^[a-z0-9-]{1,80}$/)?'identifiant (80 caractères maximum)':null,duplicate?'identifiant déjà utilisé':null,englishIncomplete?'contenu anglais (ou supprimer les blocs anglais pour conserver le français)':null,!meta.titleFr.trim()?'titre français':null,meta.titleFr.trim().length>180||meta.titleEn.trim().length>180?'titre trop long':null,!bodyFor(fr,'fr')?'contenu français':null,!meta.source.trim()?'source':null,meta.source.trim().length>2000?'source trop longue':null,invalidBlocks?'blocs incomplets ou hors limites (vérifier les liens HTTPS et la longueur des champs)':null,(!Number.isSafeInteger(meta.order)||meta.order<0||meta.order>10000)?'ordre (entier de 0 à 10 000)':null,remoteChanged?'version modifiée par un autre administrateur':null].filter(Boolean)
 async function choose(id:string|'new'){if(blocked||id===current)return;if(dirty&&!await ask('Abandonner les modifications non enregistrées ?'))return;setQueue(false);setNoteOpen(false);setNote('');setSaveError(false);setDocTarget(null);setNoticeBlock(null);setDocNotice('');setDirty(false);setCurrent(id);setLang('fr');if(typeof window!=='undefined'&&window.matchMedia('(max-width: 800px)').matches)setListOpen(false)}
 async function attachDocument(d:UploadedDocument){
  setNoticeBlock(docTarget?.id??null);const oldDocumentId=blocks.find(b=>b.id===docTarget?.id&&b.type==='document');setLocalDocs(old=>[...old.filter(x=>x.id!==d.id),d]);const attach=(old:Block[],language:'fr'|'en'):Block[]=>{if(docTarget?.lang===language&&old.some(b=>b.id===docTarget.id&&b.type==='document'))return old.map(b=>b.id===docTarget.id&&b.type==='document'?{...b,documentId:d.id}:b);if(oldDocumentId?.type==='document'&&oldDocumentId.documentId&&old.some(b=>b.type==='document'&&b.documentId===oldDocumentId.documentId))return old.map(b=>b.type==='document'&&b.documentId===oldDocumentId.documentId?{...b,documentId:d.id}:b);return old.some(b=>b.type==='document'&&b.documentId===d.id)?old:[...old,{id:newId(),type:'document',documentId:d.id,caption:''}]};setFr(old=>attach(old,'fr'));setEn(old=>old.length?attach(old,'en'):old);setDirty(true);setMode('edit');setDocNotice('PDF importé et ajouté au brouillon. Faites vérifier et publier le document dans la bibliothèque, puis attribuez les droits nécessaires. Enregistrez aussi cette page.');setDocTarget(null)
  try{await onDocumentUploaded?.()}catch{setDocNotice('PDF importé et joint au brouillon. La bibliothèque n’a pas pu être actualisée ; ne réimportez pas le fichier. Enregistrez la page puis actualisez la bibliothèque.')}
 }
 async function save(){
  if(!editable||!valid||blocked)return
  setSaving(true);setSaveError(false);let confirmed=false
  const enBlocks=en.length?en:fr,textFr=bodyFor(fr,'fr'),textEn=bodyFor(enBlocks,'en')
  try{await run({kind:'draft',roomId,slug:meta.slug,category:meta.category as never,order:meta.order,titleFr:meta.titleFr.trim(),titleEn:meta.titleEn.trim()||meta.titleFr.trim(),bodyFr:textFr,bodyEn:textEn,blocksFr:JSON.stringify(fr),blocksEn:JSON.stringify(enBlocks),source:meta.source.trim(),expectedVersionId:loaded.current.version??null},()=>{confirmed=true;setDirty(false)})}catch{/* no confirmed write */}finally{setSaving(false);if(!confirmed)setSaveError(true)}
 }
 const l=section?.latest,b=brandFor(meta.slug)
 function insertAsset(type:'image'|'document'){
  if(blocked||!editable)return
  const block=emptyBlock(type)
  if(lang==='en'&&!en.length)setEn([...structuredClone(fr).map(x=>({...x,id:newId()})),block]);else setBlocks([...blocks,block])
  setMode('edit');if(type==='document'){setDocTarget({id:block.id,lang})}
  requestAnimationFrame(()=>document.getElementById('edit-block-'+block.id)?.scrollIntoView({block:'nearest'}))
 }
 const displayTitle=(lang==='en'&&meta.titleEn)||meta.titleFr||'Sans titre'
 return <div className="pages-workspace pw-canvas"><header className="pw-intro"><h2>Espace éditorial</h2><button type="button" className="dr-btn ghost" aria-expanded={queue} disabled={blocked||dirty} onClick={()=>setQueue(v=>!v)}>Centre de relecture</button>{canEdit&&<button type="button" className="dr-btn" disabled={blocked} onClick={()=>void choose('new')}><Plus size={16}/>Nouvelle page</button>}</header>{queue&&<section className="pw-review-queue" aria-label="Centre de relecture"><div className="pw-review-filters">{['review','changes','approved','draft'].map(s=><button type="button" className="be-add" aria-pressed={filter===s} key={s} onClick={()=>setFilter(s)}>{stateLabel[s]} · {sorted.filter(p=>p.latest?.state===s).length}</button>)}</div><div className="pw-review-list">{visible.filter(s=>s.latest&&['review','changes','approved','draft'].includes(s.latest.state)).map(s=><button key={s.id} type="button" onClick={()=>{if(s.id===current)setQueue(false);else void choose(s.id)}}><strong>{s.latest?.titleFr}</strong><small>{stateLabel[s.latest!.state]} · v{s.latest?.number}{s.latest?.own?' · Votre version':''}</small></button>)}</div></section>}<div className={'pe'+(!listOpen?' pe-list-collapsed':'')}>
  <aside className="pe-list"><div className="pe-list-head"><strong><PanelLeft size={16}/> Bibliothèque</strong><button type="button" className="pw-list-toggle" aria-label={listOpen?'Masquer la bibliothèque':'Afficher la bibliothèque'} aria-expanded={listOpen} disabled={!hydrated} onClick={()=>setListOpen(v=>!v)}><ChevronDown size={17}/></button></div>
   {listOpen&&<><label className="pw-search"><Search size={16}/><input type="search" disabled={!hydrated} aria-label="Rechercher une page" placeholder="Rechercher…" value={search} onChange={e=>setSearch(e.target.value)}/></label><select className="pw-filter" aria-label="Filtrer les pages" disabled={!hydrated} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Toutes les pages</option><option value="online">En ligne</option><option value="draft">Brouillons</option><option value="review">En relecture</option><option value="changes">À corriger</option><option value="approved">Approuvées</option><option value="archived">Archivées</option></select><small className="pw-count">{visible.length} / {sorted.length} pages</small><nav aria-label="Pages de la salle">{visible.map(s=>{const bb=brandFor(s.slug);return <button key={s.id} type="button" className={'pe-item'+(current===s.id?' is-active':'')} aria-current={current===s.id?'page':undefined} disabled={blocked} title={s.latest?.titleFr??s.slug} onClick={()=>void choose(s.id)}>{bb?<img src={bb.logo} alt="" width={20} height={20}/>:<FileText size={16}/>}<span className="pe-item-copy"><b className="pe-item-title">{s.latest?.titleFr??s.slug}</b><small className={'pe-state st-'+(s.latest?.state??'none')}>{s.latest?stateLabel[s.latest.state]+' · v'+s.latest.number:'Sans version'}{s.published&&s.latest?.state!=='published'?' · en ligne':''}</small></span></button>})}{current==='new'&&<div className="pe-item is-active" aria-current="page"><Plus size={16}/><span className="pe-item-copy"><b className="pe-item-title">Nouvelle page</b><small className="pe-state">Non enregistrée</small></span></div>}</nav>{!visible.length&&<div className="pw-empty">Aucune page trouvée.<button type="button" className="be-add" onClick={()=>{setSearch('');setFilter('all')}}>Effacer les filtres</button></div>}</>}</aside>
  {current?<section className="pe-main">
   <header className="pe-head">
    <div className="pe-titles">{l&&<p className="pe-meta"><span className={'pe-state st-'+l.state}>{stateLabel[l.state]}</span> Version {l.number}{section?.published&&l.state!=='published'&&<span className="pe-live"> · En ligne : {section.publishedNumber?'v'+section.publishedNumber:'version précédente'}</span>}{dirty&&<em> · modifications non enregistrées</em>}</p>}{!l&&<p className="pe-meta">Nouvelle page · non publiée</p>}</div>
    <div className="pe-actions">
     <div className="pe-seg" role="group" aria-label="Langue"><button type="button" aria-pressed={lang==='fr'} disabled={blocked} onClick={()=>{setDocTarget(null);setLang('fr')}}>FR</button><button type="button" aria-pressed={lang==='en'} disabled={blocked} onClick={()=>{setDocTarget(null);setLang('en')}}>EN</button></div>
     {canEdit&&<div className="pe-seg" role="group" aria-label="Affichage"><button type="button" disabled={blocked} aria-pressed={mode==='edit'} onClick={()=>setMode('edit')} title="Édition"><PenLine size={15}/> Édition</button><button type="button" disabled={blocked} aria-pressed={mode==='preview'} onClick={()=>setMode('preview')} title="Aperçu investisseur"><Eye size={15}/> Aperçu</button></div>}
     {editable&&<button type="button" className="dr-btn pe-save" disabled={blocked||!valid||!dirty} onClick={()=>void save()}><Save size={16}/>Enregistrer le brouillon</button>}
     {canEdit&&l?.state==='draft'&&l.own&&!dirty&&<button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'submit'})}><Send size={16}/>Soumettre en relecture</button>}
     {canReview&&l?.state==='review'&&!l.own&&!dirty&&<><button type="button" className="dr-btn pe-publish" disabled={blocked} onClick={async()=>{if(await ask('Approuver cette version ?'))void run({kind:'transition',roomId,versionId:l.id,action:'approve'})}}><CheckCircle2 size={16}/>Approuver</button><button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>setNoteOpen(v=>!v)}>Demander des corrections</button></>}
     {canReview&&l?.state==='approved'&&!l.own&&!dirty&&<button type="button" className="dr-btn pe-publish" disabled={blocked} onClick={async()=>{if(await ask('Publier cette version approuvée ?'))void run({kind:'transition',roomId,versionId:l.id,action:'publish'})}}>Publier</button>}
     {canEdit&&frozen&&l?.own&&!dirty&&<button type="button" className="dr-btn ghost" disabled={blocked} onClick={async()=>{if(await ask('Reprendre la rédaction ?'))void run({kind:'transition',roomId,versionId:l.id,action:'withdraw'})}}>Reprendre la rédaction</button>}
     {canReview&&l?.state==='review'&&l.own&&<span className="pe-hint">Un autre administrateur doit valider.</span>}
     {canReview&&section?.published&&<button type="button" className="dr-btn ghost danger" disabled={blocked||dirty} onClick={async()=>{if(await ask('Retirer cette page de la salle ?'))void run({kind:'archive',roomId,sectionId:section.id})}}><Archive size={16}/>Retirer</button>}
    </div>
   </header>
   {l?.state==='changes'&&l.reviewNote&&<div className="pe-notice" role="status"><strong>Corrections demandées :</strong> {l.reviewNote}</div>}
   {noteOpen&&l?.state==='review'&&!l.own&&canReview&&<div className="pw-review-note"><label>Corrections à effectuer<textarea value={note} maxLength={2000} onChange={e=>setNote(e.target.value)}/></label><button type="button" className="dr-btn" disabled={blocked||!note.trim()} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'changes',note:note.trim()},()=>{setNoteOpen(false);setNote('')})}>Renvoyer à l’auteur</button></div>}
   {frozen&&<p className="pe-notice">Version verrouillée pendant la relecture ou après approbation. La version en ligne reste inchangée.</p>}
   {remoteChanged&&<div className="pe-notice pe-error" role="alert">Une nouvelle version existe sur le serveur. Votre saisie est conservée. <button className="be-add" type="button" onClick={async()=>{if(await ask('Abandonner votre saisie et charger la nouvelle version ?'))setDirty(false)}}>Charger la dernière version</button></div>}
   {!canEdit&&<div className="pe-notice" role="status"><Lock size={18}/><span><b>Accès en lecture / relecture.</b> Pour modifier le texte ou ajouter des photos, demandez le droit « Rédiger les pages » à un administrateur habilité.</span></div>}

   {saveError&&<p role="alert" className="pe-notice pe-error">Enregistrement non confirmé. Vos modifications sont conservées ici. Vérifiez votre connexion et vos droits avant de réessayer.</p>}
   {canEdit&&dirty&&!valid&&<p role="status" className="pe-notice">À renseigner avant l’enregistrement : {missing.join(', ')}.</p>}
   {editable&&<details key={current} className="pe-settings" open={current==='new'}><summary>Réglages de la page</summary><div className="pe-settings-grid">
    <label className="field"><span>Identifiant (URL)</span><input value={meta.slug} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'-')}));setDirty(true)}} placeholder="ex. klassci"/></label>
    <label className="field"><span>Catégorie</span><select value={meta.category} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,category:e.target.value}));setDirty(true)}}>{categories.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="field"><span>Ordre</span><input type="number" min={0} max={10000} step={1} value={meta.order} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,order:Number(e.target.value)||0}));setDirty(true)}}/></label>
    <label className="field pe-wide"><span>Source (obligatoire, traçabilité)</span><input disabled={blocked} value={meta.source} onChange={e=>{setMeta(m=>({...m,source:e.target.value}));setDirty(true)}} placeholder="ex. Document ADC du 19/11/2026, validé par…"/></label>
    {current==='new'&&<label className="field pe-wide"><span>Partir d’un modèle ADC</span><select disabled={blocked} defaultValue="" onChange={e=>{const t=templates.find(x=>x.slug===e.target.value);if(!t)return;setMeta(m=>({...m,slug:t.slug,category:t.category,order:t.order,titleFr:t.titleFr,titleEn:t.titleEn}));setFr([{id:newId(),type:'callout',tone:'info',title:'Guide de rédaction (à supprimer avant publication)',text:t.guide},{id:newId(),type:'paragraph',text:''}]);setDirty(true)}}><option value="">Page vierge</option>{templates.map(t=><option key={t.slug} value={t.slug} disabled={sorted.some(x=>x.slug===t.slug)}>{t.titleFr}</option>)}</select></label>}
    {lang==='en'&&en.length===0&&<button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn(structuredClone(fr).map(x=>({...x,id:newId()})));setDirty(true)}}><Undo2 size={14}/>Copier la version française pour traduire</button>}
   </div></details>}
   <div className={'pe-canvas mode-'+(canEdit?mode:'preview')}><article className="pw-paper" {...(b?{style:{'--product':b.accent,'--product-tint':b.tint} as React.CSSProperties}:{})}>
    <header className="pw-paper-title">{b&&<img src={b.logo} alt="" width={46} height={46}/>}<div>{mode==='edit'||!canEdit?<input aria-label={lang==='fr'?'Titre français':'Titre anglais'} className="pe-title" value={lang==='fr'?meta.titleFr:meta.titleEn} placeholder={lang==='fr'?'Titre de la page':'Page title (English)'} onChange={e=>{setMeta(m=>lang==='fr'?{...m,titleFr:e.target.value}:{...m,titleEn:e.target.value});setDirty(true)}} disabled={!editable||blocked}/>:<h1>{displayTitle}</h1>}</div></header>
    {editable&&mode==='edit'&&<div className="pw-paper-tools"><button type="button" className="be-add" disabled={blocked} onClick={()=>insertAsset('image')}><ImagePlus size={16}/>Ajouter une photo</button><button type="button" className="be-add" disabled={blocked||!uploadEnabled} onClick={()=>insertAsset('document')}><FileText size={16}/>Importer un document</button><span>+ ou / pour ajouter un bloc</span></div>}
    {mode!=='preview'&&editable&&<div className="pe-edit">{lang==='en'&&en.length===0?<div className="be-empty">Pas encore de version anglaise : la version française sera utilisée.<div className="pw-translate"><button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn(structuredClone(fr).map(x=>({...x,id:newId()})));setDirty(true)}}>Copier le français</button><button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn([emptyBlock('paragraph')]);setDirty(true)}}>Traduire depuis une page vierge</button></div></div>:<fieldset className="pe-fieldset" disabled={blocked}><BlockEditor lang={lang} onUploadDocument={uploadEnabled&&!blocked?id=>setDocTarget({id,lang}):undefined} renderDocumentUpload={id=><>{docTarget?.id===id&&docTarget.lang===lang&&uploadEnabled?<div className="pw-inline-upload"><div className="pw-upload-head"><span>Importer dans ce bloc</span><button className="be-add" type="button" disabled={docBusy} onClick={()=>setDocTarget(null)}>Fermer</button></div><DocumentUpload roomId={roomId} compact initialCategory={meta.category} initialLanguage={lang} onBusyChange={setDocBusy} onUploaded={attachDocument}/></div>:null}{docNotice&&noticeBlock===id&&<div role="status" className="pe-notice"><span>{docNotice}</span>{goDocuments&&<button type="button" className="be-add" disabled={blocked} onClick={async()=>{if(!dirty||await ask('Quitter sans enregistrer le brouillon ?'))goDocuments()}}>Bibliothèque</button>}</div>}</>} key={current+'-'+lang+'-'+(loaded.current.current===current?loaded.current.version??'new':'loading')} value={blocks} onChange={setBlocks} documents={documents} images={images} upload={upload}/></fieldset>}</div>}
    {(mode==='preview'||!editable)&&<div className="pe-preview"><p className="pe-preview-label"><Eye size={13}/>Aperçu investisseur</p><BlockView blocks={lang==='en'&&en.length?en:fr} lang={lang} documents={documents} images={images}/></div>}
    </article>
   </div>
  </section>:<section className="pe-main"><p className="be-empty">Sélectionnez une page ou créez-en une.</p></section>}
 </div></div>
}
