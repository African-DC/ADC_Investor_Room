import { useEffect,useMemo,useRef,useState } from 'react'
import { confirm } from '@ui-sdk/react/alert-dialog'
const ask=(title:string)=>confirm({title,description:'Cette action est journalisée.',cancelLabel:'Annuler',confirmLabel:'Confirmer'})
import { Eye,PenLine,Save,Send,CheckCircle2,Archive,Plus,Languages,FileText,Undo2,ImagePlus,Lock,Search,ChevronDown,PanelLeft,FileClock,Globe2 } from 'lucide-react'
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
type Latest={id:string;number:number;state:string;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;blocksFr?:string|null;blocksEn?:string|null;source:string;own:boolean}
export type EditorSection={id:string;slug:string;category:string;order:number;published:boolean;latest:Latest|null}
type Doc={id:string;titleFr:string;titleEn:string;status?:string}
const categories:[string,string][]=[['company','Entreprise'],['products','Produit'],['investment','Investissement'],['finance','Finances'],['traction','Traction'],['team','Équipe'],['technology','Technologie'],['legal','Juridique'],['compliance','Conformité'],['documents','Documents'],['updates','Actualités']]
const stateLabel:Record<string,string>={draft:'Brouillon',review:'En relecture',published:'Publiée',archived:'Archivée'}
function load(json:string|null|undefined,fallback:string){try{return parseBlocks(json)??textToBlocks(fallback)}catch{return textToBlocks(fallback)}}
export function PageEditor({roomId,sections,documents:serverDocuments,canEdit,canReview,busy,run,images:serverImages={},uploadImage,uploadEnabled=false,onDocumentUploaded,goDocuments}:{roomId:string;sections:EditorSection[];documents:Doc[];canEdit:boolean;canReview:boolean;busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>;images?:ImageMap;uploadEnabled?:boolean;onDocumentUploaded?:()=>Promise<void>;goDocuments?:()=>void;uploadImage:(f:{dataUrl:string;width:number;height:number})=>Promise<string|null>}){
 const [localImages,setLocalImages]=useState<ImageMap>({}),[uploading,setUploading]=useState(false),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(false),images={...serverImages,...localImages}
 const upload=async(f:{dataUrl:string;width:number;height:number})=>{setUploading(true);try{const id=await uploadImage(f);if(id)setLocalImages(m=>({...m,[id]:{src:f.dataUrl,width:f.width,height:f.height}}));return id}finally{setUploading(false)}}
 const [docOpen,setDocOpen]=useState(false),[docBusy,setDocBusy]=useState(false),[docNotice,setDocNotice]=useState(''),[docTarget,setDocTarget]=useState<{id:string;lang:'fr'|'en'}|null>(null),[localDocs,setLocalDocs]=useState<Doc[]>([])
 const documents=[...serverDocuments,...localDocs.filter(d=>!serverDocuments.some(s=>s.id===d.id))]
 const [hydrated,setHydrated]=useState(false)
 useEffect(()=>{setHydrated(true)},[])
 const sorted=useMemo(()=>[...sections].sort((a,b)=>a.order-b.order),[sections])
 const [current,setCurrent]=useState<string|'new'|null>(sorted[0]?.id??null)
 const section=sorted.find(s=>s.id===current)
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[listOpen,setListOpen]=useState(true)
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const visible=sorted.filter(s=>(filter==='all'||(filter==='online'?s.published:s.latest?.state===filter))&&normalize([s.latest?.titleFr,s.slug,categories.find(c=>c[0]===s.category)?.[1]].join(' ')).includes(normalize(search.trim())))
 const [meta,setMeta]=useState({slug:'',category:'company',order:10,titleFr:'',titleEn:'',source:''})
 const [fr,setFr]=useState<Block[]>([]),[en,setEn]=useState<Block[]>([]),[lang,setLang]=useState<'fr'|'en'>('fr'),[mode,setMode]=useState<'edit'|'split'|'preview'>('split'),[dirty,setDirty]=useState(false)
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
 const invalidBlocks=useMemo(()=>{try{parseBlocks(JSON.stringify(fr));parseBlocks(JSON.stringify(en));return false}catch{return true}},[fr,en])
 const bodyFor=(items:Block[],language:'fr'|'en')=>blocksToText(items).trim()||(items.some(b=>b.type==='document'&&b.documentId)?(language==='fr'?'Documents joints':'Attached documents'):'')
 const englishIncomplete=en.length>0&&!bodyFor(en,'en')
 const valid=!englishIncomplete&&!!meta.slug.match(/^[a-z0-9-]{1,80}$/)&&!duplicate&&!!meta.titleFr.trim()&&meta.titleFr.trim().length<=180&&meta.titleEn.trim().length<=180&&!!bodyFor(fr,'fr')&&!!meta.source.trim()&&meta.source.trim().length<=2000&&Number.isSafeInteger(meta.order)&&meta.order>=0&&meta.order<=10000&&!invalidBlocks&&!remoteChanged
 const blocked=!hydrated||busy||saving||uploading||docBusy||(current!==null&&loaded.current.current!==current)
 const missing=[!meta.slug.match(/^[a-z0-9-]{1,80}$/)?'identifiant (80 caractères maximum)':null,duplicate?'identifiant déjà utilisé':null,englishIncomplete?'contenu anglais (ou supprimer les blocs anglais pour conserver le français)':null,!meta.titleFr.trim()?'titre français':null,meta.titleFr.trim().length>180||meta.titleEn.trim().length>180?'titre trop long':null,!bodyFor(fr,'fr')?'contenu français':null,!meta.source.trim()?'source':null,meta.source.trim().length>2000?'source trop longue':null,invalidBlocks?'blocs incomplets ou hors limites (vérifier les liens HTTPS et la longueur des champs)':null,(!Number.isSafeInteger(meta.order)||meta.order<0||meta.order>10000)?'ordre (entier de 0 à 10 000)':null,remoteChanged?'version modifiée par un autre administrateur':null].filter(Boolean)
 async function choose(id:string|'new'){if(blocked||id===current)return;if(dirty&&!await ask('Abandonner les modifications non enregistrées ?'))return;setSaveError(false);setDocOpen(false);setDocTarget(null);setDocNotice('');setDirty(false);setCurrent(id);setLang('fr');if(typeof window!=='undefined'&&window.matchMedia('(max-width: 800px)').matches)setListOpen(false)}
 async function attachDocument(d:UploadedDocument){
  setLocalDocs(old=>[...old.filter(x=>x.id!==d.id),d]);const attach=(old:Block[],language:'fr'|'en'):Block[]=>{if(docTarget?.lang===language&&old.some(b=>b.id===docTarget.id&&b.type==='document'))return old.map(b=>b.id===docTarget.id&&b.type==='document'?{...b,documentId:d.id}:b);return old.some(b=>b.type==='document'&&b.documentId===d.id)?old:[...old,{id:newId(),type:'document',documentId:d.id,caption:''}]};setFr(old=>attach(old,'fr'));setEn(old=>old.length?attach(old,'en'):old);setDirty(true);setMode('edit');setDocNotice('PDF importé et ajouté au brouillon. Faites vérifier et publier le document dans la bibliothèque, puis attribuez les droits nécessaires. Enregistrez aussi cette page.');setDocOpen(false);setDocTarget(null)
  try{await onDocumentUploaded?.()}catch{setDocNotice('PDF importé et joint au brouillon. La bibliothèque n’a pas pu être actualisée ; ne réimportez pas le fichier. Enregistrez la page puis actualisez la bibliothèque.')}
 }
 async function save(){
  if(!canEdit||!valid||blocked)return
  setSaving(true);setSaveError(false);let confirmed=false
  const enBlocks=en.length?en:fr,textFr=bodyFor(fr,'fr'),textEn=bodyFor(enBlocks,'en')
  try{await run({kind:'draft',roomId,slug:meta.slug,category:meta.category as never,order:meta.order,titleFr:meta.titleFr.trim(),titleEn:meta.titleEn.trim()||meta.titleFr.trim(),bodyFr:textFr,bodyEn:textEn,blocksFr:JSON.stringify(fr),blocksEn:JSON.stringify(enBlocks),source:meta.source.trim()},()=>{confirmed=true;setDirty(false)})}catch{/* no confirmed write */}finally{setSaving(false);if(!confirmed)setSaveError(true)}
 }
 const l=section?.latest,b=brandFor(meta.slug)
 const counts=[{label:'Pages',value:sorted.length,icon:FileText,key:'all'},{label:'En ligne',value:sorted.filter(s=>s.published).length,icon:Globe2,key:'online'},{label:'À relire',value:sorted.filter(s=>s.latest?.state==='review').length,icon:FileClock,key:'review'},{label:'Brouillons',value:sorted.filter(s=>s.latest?.state==='draft').length,icon:PenLine,key:'draft'}]
 return <div className="pages-workspace"><header className="pw-intro"><div><p>CONTENU DE LA SALLE</p><h2>Espace éditorial</h2><span>Organisez, rédigez et publiez les pages destinées aux investisseurs.</span></div>{canEdit&&<button type="button" className="dr-btn" disabled={blocked} onClick={()=>void choose('new')}><Plus size={18}/>Nouvelle page</button>}</header><div className="pw-metrics">{counts.map(c=><button key={c.key} type="button" aria-pressed={filter===c.key} disabled={!hydrated} onClick={()=>{setFilter(c.key);setListOpen(true)}}><c.icon size={18}/><strong>{c.value}</strong><span>{c.label}</span></button>)}</div><div className="pe">
  <aside className="pe-list"><div className="pe-list-head"><strong><PanelLeft size={16}/> Bibliothèque</strong><button type="button" className="pw-list-toggle" aria-label={listOpen?'Masquer la bibliothèque':'Afficher la bibliothèque'} aria-expanded={listOpen} disabled={!hydrated} onClick={()=>setListOpen(v=>!v)}><ChevronDown size={17}/></button></div>
   {listOpen&&<><label className="pw-search"><Search size={16}/><input type="search" disabled={!hydrated} aria-label="Rechercher une page" placeholder="Rechercher…" value={search} onChange={e=>setSearch(e.target.value)}/></label><select className="pw-filter" aria-label="Filtrer les pages" disabled={!hydrated} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Toutes les pages</option><option value="online">En ligne</option><option value="draft">Brouillons</option><option value="review">En relecture</option><option value="archived">Archivées</option></select><small className="pw-count">{visible.length} / {sorted.length} pages</small><nav aria-label="Pages de la salle">{visible.map(s=>{const bb=brandFor(s.slug);return <button key={s.id} type="button" className={'pe-item'+(current===s.id?' is-active':'')} aria-current={current===s.id?'page':undefined} disabled={blocked} onClick={()=>void choose(s.id)}>{bb?<img src={bb.logo} alt="" width={20} height={20}/>:<FileText size={16}/>}<span><b>{s.latest?.titleFr??s.slug}</b><small className={'pe-state st-'+(s.latest?.state??'none')}>{s.latest?stateLabel[s.latest.state]+' · v'+s.latest.number:'Sans version'}{s.published&&s.latest?.state!=='published'?' · en ligne':''}</small></span></button>})}{current==='new'&&<div className="pe-item is-active" aria-current="page"><Plus size={16}/><span><b>Nouvelle page</b><small>Non enregistrée</small></span></div>}</nav>{!visible.length&&<div className="pw-empty">Aucune page trouvée.<button type="button" className="be-add" onClick={()=>{setSearch('');setFilter('all')}}>Effacer les filtres</button></div>}</>}</aside>
  {current?<section className="pe-main">
   <header className="pe-head">
    <div className="pe-titles"><input aria-label={lang==='fr'?'Titre français':'Titre anglais'} className="pe-title" value={lang==='fr'?meta.titleFr:meta.titleEn} placeholder={lang==='fr'?'Titre de la page':'Page title (English)'} onChange={e=>{setMeta(m=>lang==='fr'?{...m,titleFr:e.target.value}:{...m,titleEn:e.target.value});setDirty(true)}} disabled={!canEdit||blocked}/>
     {l&&<p className="pe-meta"><span className={'pe-state st-'+l.state}>{stateLabel[l.state]}</span> Version {l.number}{dirty&&<em> · modifications non enregistrées</em>}</p>}{!l&&<p className="pe-meta">Nouvelle page · non publiée</p>}</div>
    <div className="pe-actions">
     <div className="pe-seg" role="group" aria-label="Langue"><button type="button" aria-pressed={lang==='fr'} disabled={blocked} onClick={()=>setLang('fr')}>FR</button><button type="button" aria-pressed={lang==='en'} disabled={blocked} onClick={()=>setLang('en')}>EN</button></div>
     {canEdit&&<div className="pe-seg" role="group" aria-label="Affichage"><button type="button" disabled={!hydrated} aria-pressed={mode==='edit'} onClick={()=>setMode('edit')} title="Édition"><PenLine size={15}/> Édition</button><button type="button" aria-pressed={mode==='split'} onClick={()=>setMode('split')} title="Côte à côte"><Languages size={15}/> Mixte</button><button type="button" aria-pressed={mode==='preview'} onClick={()=>setMode('preview')} title="Aperçu investisseur"><Eye size={15}/> Aperçu</button></div>}
     {canEdit&&<button type="button" className="dr-btn" disabled={blocked||!valid||!dirty} onClick={()=>void save()}><Save size={16}/>Enregistrer le brouillon</button>}
     {canEdit&&l?.state==='draft'&&l.own&&!dirty&&<button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'submit'})}><Send size={16}/>Soumettre en relecture</button>}
     {canReview&&l?.state==='review'&&!l.own&&!dirty&&<button type="button" className="dr-btn pe-publish" disabled={blocked} onClick={async()=>{if(await ask('Valider et publier cette version ?'))void run({kind:'transition',roomId,versionId:l.id,action:'publish'})}}><CheckCircle2 size={16}/>Valider et publier</button>}
     {canReview&&l?.state==='review'&&l.own&&<span className="pe-hint">Un autre administrateur doit valider.</span>}
     {canReview&&section?.published&&<button type="button" className="dr-btn ghost danger" disabled={blocked||dirty} onClick={async()=>{if(await ask('Retirer cette page de la salle ?'))void run({kind:'archive',roomId,sectionId:section.id})}}><Archive size={16}/>Retirer</button>}
    </div>
   </header>
   <div className="pw-workflow" aria-label="Circuit de publication"><span className={!l||l.state==='draft'?'active':''}>1. Brouillon</span><span className={l?.state==='review'?'active':''}>2. Relecture</span><span className={l?.state==='published'?'active':''}>3. Publication</span>{section?.published&&l?.state!=='published'&&<small>La version publiée reste en ligne.</small>}</div>
   {remoteChanged&&<div className="pe-notice pe-error" role="alert">Une nouvelle version existe sur le serveur. Votre saisie est conservée. <button className="be-add" type="button" onClick={async()=>{if(await ask('Abandonner votre saisie et charger la nouvelle version ?'))setDirty(false)}}>Charger la dernière version</button></div>}
   {!canEdit&&<div className="pe-notice" role="status"><Lock size={18}/><span><b>Accès en lecture / relecture.</b> Pour modifier le texte ou ajouter des photos, demandez le droit « Rédiger les pages » à un administrateur habilité.</span></div>}
   {canEdit&&<div className="pe-notice"><span><b>Modifier le contenu</b> · Cliquez dans le texte ou ajoutez un bloc. Enregistrez le brouillon, puis soumettez-le en relecture. Une autre personne valide la publication.</span><button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>{setMode('edit');setBlocks([...blocks,emptyBlock('image')])}}><ImagePlus size={16}/>Ajouter une photo</button><button type="button" className="dr-btn ghost" disabled={blocked||!uploadEnabled} aria-expanded={docOpen} onClick={()=>{setDocTarget(null);setDocOpen(v=>!v)}}><FileText size={16}/>{docOpen?'Fermer l’import':'Importer un document'}</button></div>}
   {canEdit&&docOpen&&uploadEnabled&&<DocumentUpload roomId={roomId} compact initialCategory={meta.category} initialLanguage={lang} onBusyChange={setDocBusy} onUploaded={attachDocument}/>}
   {docNotice&&<div role="status" className="pe-notice"><span>{docNotice}</span>{goDocuments&&<button type="button" className="be-add" disabled={blocked} onClick={async()=>{if(!dirty||await ask('Quitter sans enregistrer le brouillon ?'))goDocuments()}}>Bibliothèque</button>}</div>}
   {saveError&&<p role="alert" className="pe-notice pe-error">Enregistrement non confirmé. Vos modifications sont conservées ici. Vérifiez votre connexion et vos droits avant de réessayer.</p>}
   {canEdit&&dirty&&!valid&&<p role="status" className="pe-notice">À renseigner avant l’enregistrement : {missing.join(', ')}.</p>}
   {canEdit&&<details key={current} className="pe-settings" open={current==='new'}><summary>Réglages de la page</summary><div className="pe-settings-grid">
    <label className="field"><span>Identifiant (URL)</span><input value={meta.slug} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'-')}));setDirty(true)}} placeholder="ex. klassci"/></label>
    <label className="field"><span>Catégorie</span><select value={meta.category} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,category:e.target.value}));setDirty(true)}}>{categories.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="field"><span>Ordre</span><input type="number" min={0} max={10000} step={1} value={meta.order} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,order:Number(e.target.value)||0}));setDirty(true)}}/></label>
    <label className="field pe-wide"><span>Source (obligatoire, traçabilité)</span><input disabled={blocked} value={meta.source} onChange={e=>{setMeta(m=>({...m,source:e.target.value}));setDirty(true)}} placeholder="ex. Document ADC du 19/11/2026, validé par…"/></label>
    {current==='new'&&<label className="field pe-wide"><span>Partir d’un modèle ADC</span><select disabled={blocked} defaultValue="" onChange={e=>{const t=templates.find(x=>x.slug===e.target.value);if(!t)return;setMeta(m=>({...m,slug:t.slug,category:t.category,order:t.order,titleFr:t.titleFr,titleEn:t.titleEn}));setFr([{id:newId(),type:'callout',tone:'info',title:'Guide de rédaction (à supprimer avant publication)',text:t.guide},{id:newId(),type:'paragraph',text:''}]);setDirty(true)}}><option value="">Page vierge</option>{templates.map(t=><option key={t.slug} value={t.slug} disabled={sorted.some(x=>x.slug===t.slug)}>{t.titleFr}</option>)}</select></label>}
    {lang==='en'&&en.length===0&&<button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn(structuredClone(fr).map(x=>({...x,id:newId()})));setDirty(true)}}><Undo2 size={14}/>Copier la version française pour traduire</button>}
   </div></details>}
   <div className={'pe-canvas mode-'+(canEdit?mode:'preview')}>
    {mode!=='preview'&&canEdit&&<div className="pe-edit">{lang==='en'&&en.length===0?<div className="be-empty">Pas encore de version anglaise : la version française sera utilisée.<div className="pw-translate"><button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn(structuredClone(fr).map(x=>({...x,id:newId()})));setDirty(true)}}>Copier le français</button><button type="button" className="be-add" disabled={blocked} onClick={()=>{setEn([emptyBlock('paragraph')]);setDirty(true)}}>Traduire depuis une page vierge</button></div></div>:<fieldset className="pe-fieldset" disabled={blocked}><BlockEditor lang={lang} onUploadDocument={uploadEnabled&&!blocked?id=>{setDocTarget({id,lang});setDocOpen(true);requestAnimationFrame(()=>document.querySelector('.pages-workspace .du')?.scrollIntoView({block:'nearest'}))}:undefined} key={current+'-'+lang+'-'+(loaded.current.current===current?loaded.current.version??'new':'loading')} value={blocks} onChange={setBlocks} documents={documents} images={images} upload={upload}/></fieldset>}</div>}
    {(mode!=='edit'||!canEdit)&&<div className="pe-preview" {...(b?{style:{'--product':b.accent,'--product-tint':b.tint} as React.CSSProperties}:{})}><p className="pe-preview-label"><Eye size={13}/>Aperçu investisseur</p><header className="dr-article-head">{b?<img className="dr-article-logo" src={b.logo} alt="" width={84} height={84}/>:null}<div><p className="journey-kicker">{categories.find(c=>c[0]===meta.category)?.[1]}</p><h1>{(lang==='en'&&meta.titleEn)||meta.titleFr||'Sans titre'}</h1></div></header><BlockView blocks={lang==='en'&&en.length?en:fr} lang={lang} documents={documents} images={images}/></div>}
   </div>
  </section>:<section className="pe-main"><p className="be-empty">Sélectionnez une page ou créez-en une.</p></section>}
 </div></div>
}
