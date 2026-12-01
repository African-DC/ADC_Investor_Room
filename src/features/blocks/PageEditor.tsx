import { useEffect,useMemo,useRef,useState } from 'react'
import { confirm } from '@ui-sdk/react/alert-dialog'
const ask=(title:string)=>confirm({title,description:'Cette action est journalisée.',cancelLabel:'Annuler',confirmLabel:'Confirmer'})
import { Eye,PenLine,Save,Send,CheckCircle2,Archive,Plus,FileText,Undo2,Redo2,ImagePlus,Lock,Search,ChevronDown,PanelLeft } from 'lucide-react'
import { BlockEditor,emptyBlock } from './BlockEditor'
import {EditorialNotifications,type NoticeTransport} from './EditorialNotifications'
import {ConflictComparison,type ConflictSnapshot} from './ConflictComparison'
import {VersionHistory,type HistoryLoader} from './VersionHistory'
import { BlockView } from './BlockView'
import type { ImageMap } from './BlockView'
import { parseBlocks,textToBlocks,blocksToText,newId } from './schema'
import type { Block } from './schema'
import {startHistory,recordContent,stepContent,insertCopies,type ContentSnapshot} from './contentHistory'
import { brandFor } from '../brand/products'
import type { AdminCommand } from '../admin/contracts'
import { templates } from '../admin/contentTemplates'
import { DocumentPicker } from '../admin/DocumentPicker'
import type {DocumentPageLoader} from '../admin/DocumentsPanel'
import { DocumentUpload } from '../admin/DocumentUpload'
import type { UploadedDocument } from '../admin/DocumentUpload'
import './pages-workspace.css'
type Latest={id:string;number:number;state:string;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;blocksFr?:string|null;blocksEn?:string|null;source:string;own:boolean;reviewNote?:string|null;assignedReviewerMembershipId?:string|null;scheduledAt?:number|null;scheduleStatus?:'pending'|'cancelled'|'blocked'|'published'|null}
export type EditorSection={id:string;slug:string;category:string;order:number;published:boolean;publishedNumber?:number|null;latest:Latest|null}
export type RecoveryTransport={read:(sectionId:string)=>Promise<{payload:string;updatedAt:number;baseVersionId:string}|null>;write:(sectionId:string,baseVersionId:string,payload:string,expectedUpdatedAt:number|null)=>Promise<{updatedAt:number}>;discard:(sectionId:string,updatedAt:number)=>Promise<boolean>}
type Doc={id:string;titleFr:string;titleEn:string;status?:string}
const categories:[string,string][]=[['company','Entreprise'],['products','Produit'],['investment','Investissement'],['finance','Finances'],['traction','Traction'],['team','Équipe'],['technology','Technologie'],['legal','Juridique'],['compliance','Conformité'],['documents','Documents'],['updates','Actualités']]
const stateLabel:Record<string,string>={draft:'Brouillon',review:'En relecture',changes:'À corriger',approved:'Approuvée',published:'Publiée',archived:'Archivée'}
function load(json:string|null|undefined,fallback:string){try{return parseBlocks(json)??textToBlocks(fallback)}catch{return textToBlocks(fallback)}}
export function PageEditor({roomId,sections,documents:serverDocuments,canEdit,canReview,busy,run,reviewers=[],images:serverImages={},uploadImage,uploadEnabled=false,onDocumentUploaded,goDocuments,loadHistory,recovery,notifications,refreshPages,loadDocumentPage,autoSaveDefault=false}:{loadDocumentPage?:DocumentPageLoader;notifications?:NoticeTransport;refreshPages?:()=>Promise<void>;recovery?:RecoveryTransport;autoSaveDefault?:boolean;loadHistory?:HistoryLoader;roomId:string;sections:EditorSection[];documents:Doc[];canEdit:boolean;canReview:boolean;reviewers?:{id:string;name:string;self:boolean}[];busy:boolean;run:(c:AdminCommand,onSuccess?:(receipt?:{draftVersionId?:string})=>void,options?:{silent?:boolean})=>Promise<void>;images?:ImageMap;uploadEnabled?:boolean;onDocumentUploaded?:()=>Promise<void>;goDocuments?:()=>void;uploadImage:(f:{dataUrl:string;width:number;height:number})=>Promise<string|null>}){
 const [localImages,setLocalImages]=useState<ImageMap>({}),[uploading,setUploading]=useState(false),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(false),images={...serverImages,...localImages}
 const upload=async(f:{dataUrl:string;width:number;height:number})=>{setUploading(true);try{const id=await uploadImage(f);if(id)setLocalImages(m=>({...m,[id]:{src:f.dataUrl,width:f.width,height:f.height}}));return id}finally{setUploading(false)}}
 const [docBusy,setDocBusy]=useState(false),[noticeBlock,setNoticeBlock]=useState<string|null>(null),[docNotice,setDocNotice]=useState(''),[docTarget,setDocTarget]=useState<{id:string;lang:'fr'|'en'}|null>(null),[localDocs,setLocalDocs]=useState<Doc[]>([])
 const docCancel=useRef(false),[docStop,setDocStop]=useState(false)
 const importProgress=useRef<{target:string;last:string}|null>(null)
 const [hydrated,setHydrated]=useState(false)
 useEffect(()=>{setHydrated(true)},[])
 const sorted=useMemo(()=>[...sections].sort((a,b)=>a.order-b.order),[sections])
 const [current,setCurrent]=useState<string|'new'|null>(sorted[0]?.id??null)
 const section=sorted.find(s=>s.id===current)
 const [scheduleInput,setScheduleInput]=useState<{version:string;value:string}|null>(null)
 const [historyOpen,setHistoryOpen]=useState(false)
 const [queue,setQueue]=useState(false),[noteOpen,setNoteOpen]=useState(false),[note,setNote]=useState(''),[mine,setMine]=useState(false),[selection,setSelection]=useState<{version:string;id:string}|null>(null)
 const frozen=section?.latest?.state==='review'||section?.latest?.state==='approved'
 const editable=canEdit&&!frozen
 const [clipboard,setClipboard]=useState<{room:string;lang:'fr'|'en';blocks:Block[]}|null>(null),[clipboardNotice,setClipboardNotice]=useState('')
 useEffect(()=>{setClipboard(null);setClipboardNotice('')},[roomId,canEdit])
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[listOpen,setListOpen]=useState(true)
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const visible=sorted.filter(s=>(filter==='all'||(filter==='online'?s.published:s.latest?.state===filter))&&normalize([s.latest?.titleFr,s.slug,categories.find(c=>c[0]===s.category)?.[1]].join(' ')).includes(normalize(search.trim())))
 const [meta,setMeta]=useState({slug:'',category:'company',order:10,titleFr:'',titleEn:'',source:''})
 const [fr,setFr]=useState<Block[]>([]),[en,setEn]=useState<Block[]>([]),[lang,setLang]=useState<'fr'|'en'>('fr'),[mode,setMode]=useState<'edit'|'preview'>('edit'),[dirty,setDirty]=useState(false)
 // Resolve referenced documents independently of the 100-row dashboard snapshot.
 const missingKey=JSON.stringify([...new Set([...fr,...en].flatMap(b=>b.type==='document'&&b.documentId&&!serverDocuments.some(d=>d.id===b.documentId)&&!localDocs.some(d=>d.id===b.documentId)?[b.documentId]:[]))].sort())
 const docLoader=useRef(loadDocumentPage)
 useEffect(()=>{docLoader.current=loadDocumentPage},[loadDocumentPage])
 const [lookupAttempt,setLookupAttempt]=useState(0)
 const [lookup,setLookup]=useState<{base:Doc[];key:string;attempt:number;items:Doc[];failed:boolean}|null>(null)
 const lookupEnabled=!!loadDocumentPage
 useEffect(()=>{
  if(!lookupEnabled||missingKey==='[]'||!docLoader.current)return
  let live=true
  const ids=JSON.parse(missingKey) as string[],loader=docLoader.current
  const key={base:serverDocuments,key:missingKey,attempt:lookupAttempt}
  void (async()=>{const items:Doc[]=[];for(let i=0;i<ids.length&&live;i+=50){const result=await loader({cursor:null,ids:ids.slice(i,i+50)});items.push(...result.items)}if(live)setLookup({...key,items,failed:false})})().catch(()=>{if(live)setLookup({...key,items:[],failed:true})})
  return()=>{live=false}
 },[lookupEnabled,missingKey,serverDocuments,lookupAttempt])
 const currentLookup=lookup?.base===serverDocuments&&lookup.key===missingKey&&lookup.attempt===lookupAttempt?lookup:null
 const documents=[...serverDocuments,...localDocs.filter(d=>!serverDocuments.some(s=>s.id===d.id)),...(lookupEnabled?currentLookup?.items??[]:[])]
 const missingCount=lookupEnabled&&currentLookup&&!currentLookup.failed?(JSON.parse(missingKey) as string[]).filter(id=>!currentLookup.items.some(d=>d.id===id)).length:0
 const [contentHistory,setContentHistory]=useState(()=>startHistory({fr:[],en:[]}))
 const historyRef=useRef(contentHistory)
 function applyHistory(next:typeof contentHistory){historyRef.current=next;setContentHistory(next);setFr(next.present.fr);setEn(next.present.en)}
 function resetContent(next:ContentSnapshot){applyHistory(startHistory(next))}
 function changeContent(next:ContentSnapshot){const prior=historyRef.current,updated=recordContent(prior,next);if(updated===prior)return;applyHistory(updated);setDirty(true)}
 function historyStep(direction:'undo'|'redo'){if(!editable||blocked||remoteChanged)return;const next=stepContent(historyRef.current,direction);if(next===historyRef.current)return;applyHistory(next);setDirty(true);setDocTarget(null);setNoticeBlock(null);setDocNotice('')}
 const [autoSave,setAutoSave]=useState(autoSaveDefault),[savedAt,setSavedAt]=useState<number|null>(null),[awaitingVersion,setAwaitingVersion]=useState<string|null>(null)
 const pendingNewSlug=useRef<string|null>(null)
 const loaded=useRef<{current:string|null;version:string|undefined}>({current:null,version:undefined})
 const remoteChanged=!!section&&dirty&&loaded.current.current===current&&(loaded.current.version!==section.latest?.id||frozen)
 useEffect(()=>{
  if(!current&&sorted.length){setCurrent(sorted[0].id);return}
  if(awaitingVersion&&current!=='new'&&loaded.current.current===current){
   if(section?.latest?.id===awaitingVersion){loaded.current={current,version:awaitingVersion};setAwaitingVersion(null);return}
   if(section?.latest?.id===loaded.current.version)return
   setAwaitingVersion(null)
  }
  if(loaded.current.current===current&&(loaded.current.version===section?.latest?.id||dirty))return
  loaded.current={current,version:section?.latest?.id}
  if(current==='new'){setMeta({slug:'',category:'company',order:(sorted.at(-1)?.order??0)+10,titleFr:'',titleEn:'',source:''});resetContent({fr:[{id:newId(),type:'paragraph',text:''}],en:[]});setDirty(false);return}
  if(!section)return
  const l=section.latest;setMeta({slug:section.slug,category:section.category,order:section.order,titleFr:l?.titleFr??'',titleEn:l?.titleEn??'',source:l?.source??''})
  resetContent({fr:load(l?.blocksFr,l?.bodyFr??''),en:load(l?.blocksEn,l?.bodyEn??'')});setDirty(false)
 },[current,section?.latest?.id,dirty,sorted,awaitingVersion])
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 useEffect(()=>{if(current==='new'&&!dirty&&!saving&&pendingNewSlug.current){const created=sorted.find(s=>s.slug===pendingNewSlug.current);if(created){pendingNewSlug.current=null;setCurrent(created.id)}}},[current,dirty,saving,sorted])
 const blocks=lang==='fr'?fr:en,setBlocks=(b:Block[])=>{if(docTarget?.lang===lang&&!b.some(x=>x.id===docTarget.id&&x.type==='document')){setDocTarget(null);importProgress.current=null}if(noticeBlock&&!b.some(x=>x.id===noticeBlock)){setNoticeBlock(null);setDocNotice('')}changeContent({...historyRef.current.present,[lang]:b})}
 const copied=canEdit&&clipboard?.room===roomId?clipboard:null
 function copyBlocks(items:Block[]){if(!editable||blocked||remoteChanged||!items.length)return;setClipboard({room:roomId,lang,blocks:structuredClone(items)});setClipboardNotice(items.length+' bloc(s) copié(s) dans cette salle.')}
 function pasteBlocks(at:number){if(!editable||blocked||remoteChanged||!copied)return;const next=insertCopies(historyRef.current.present[lang],at,copied.blocks);if(!next){setClipboardNotice('Insertion impossible : limite de taille ou de nombre de blocs atteinte.');return}setBlocks(next);setClipboardNotice(copied.blocks.length+' bloc(s) collé(s) en '+(lang==='fr'?'français':'anglais')+'.');setDocTarget(null)}
 const duplicate=current==='new'&&sorted.some(s=>s.slug===meta.slug)
 const invalidBlocks=useMemo(()=>{try{parseBlocks(JSON.stringify(fr));parseBlocks(JSON.stringify(en));return [...fr,...en].some(b=>b.type==='document'&&!b.documentId)}catch{return true}},[fr,en])
 const bodyFor=(items:Block[],language:'fr'|'en')=>blocksToText(items).trim()||(items.some(b=>b.type==='document'&&b.documentId)?(language==='fr'?'Documents joints':'Attached documents'):'')
 const englishIncomplete=en.length>0&&!bodyFor(en,'en')
 const valid=!englishIncomplete&&!!meta.slug.match(/^[a-z0-9-]{1,80}$/)&&!duplicate&&!!meta.titleFr.trim()&&meta.titleFr.trim().length<=180&&meta.titleEn.trim().length<=180&&!!bodyFor(fr,'fr')&&!!meta.source.trim()&&meta.source.trim().length<=2000&&Number.isSafeInteger(meta.order)&&meta.order>=0&&meta.order<=10000&&!invalidBlocks&&!remoteChanged
 const blocked=!hydrated||busy||saving||uploading||docBusy||!!awaitingVersion||(current!==null&&loaded.current.current!==current)
 const missing=[!meta.slug.match(/^[a-z0-9-]{1,80}$/)?'identifiant (80 caractères maximum)':null,duplicate?'identifiant déjà utilisé':null,englishIncomplete?'contenu anglais (ou supprimer les blocs anglais pour conserver le français)':null,!meta.titleFr.trim()?'titre français':null,meta.titleFr.trim().length>180||meta.titleEn.trim().length>180?'titre trop long':null,!bodyFor(fr,'fr')?'contenu français':null,!meta.source.trim()?'source':null,meta.source.trim().length>2000?'source trop longue':null,invalidBlocks?'blocs incomplets ou hors limites (vérifier les liens HTTPS et la longueur des champs)':null,(!Number.isSafeInteger(meta.order)||meta.order<0||meta.order>10000)?'ordre (entier de 0 à 10 000)':null,remoteChanged?'version modifiée par un autre administrateur':null].filter(Boolean)
 async function choose(id:string|'new'){if(blocked||id===current)return;if(dirty&&!await ask('Abandonner les modifications non enregistrées ?'))return;pendingNewSlug.current=null;setHistoryOpen(false);setQueue(false);setNoteOpen(false);setNote('');setSelection(null);setSaveError(false);setSavedAt(null);setAwaitingVersion(null);setDocTarget(null);setNoticeBlock(null);setDocNotice('');setDirty(false);setCurrent(id);setLang('fr');if(typeof window!=='undefined'&&window.matchMedia('(max-width: 800px)').matches)setListOpen(false)}
 function openDocumentTarget(id:string,language:'fr'|'en'){importProgress.current=null;setDocTarget({id,lang:language})}
 async function attachDocument(d:UploadedDocument){
  if(!docTarget)throw Error('Missing document target')
  const target=docTarget,prior=importProgress.current?.target===target.id?importProgress.current.last:null
  const snapshot=historyRef.current.present
  const original=snapshot[target.lang].find(b=>b.id===target.id&&b.type==='document')
  const oldId=original?.type==='document'?original.documentId:''
  const attach=(old:Block[],language:'fr'|'en'):Block[]=>{
   if(old.some(b=>b.type==='document'&&b.documentId===d.id))return old
   const at=old.findIndex(b=>b.type==='document'&&(prior?b.documentId===prior:language===target.lang?b.id===target.id:!!oldId&&b.documentId===oldId))
   if(!prior&&at>=0)return old.map((b,i)=>i===at?{...b,documentId:d.id}:b) as Block[]
   const next:Block={id:newId(),type:'document',documentId:d.id,caption:''}
   return at>=0?[...old.slice(0,at+1),next,...old.slice(at+1)]:[...old,next]
  }
  const next={fr:attach(snapshot.fr,'fr'),en:snapshot.en.length?attach(snapshot.en,'en'):[]}
  if(next.fr.length>300||next.en.length>300)throw Error('Block limit')
  importProgress.current={target:target.id,last:d.id}
  setNoticeBlock(target.id);setLocalDocs(old=>[...old.filter(x=>x.id!==d.id),d]);changeContent(next);setMode('edit')
  setDocNotice('PDF importé et ajouté au brouillon. Faites vérifier et publier les documents dans la bibliothèque, puis attribuez les droits nécessaires. Enregistrez aussi cette page.')
 }
 async function refreshImportedDocuments(){try{await onDocumentUploaded?.()}catch{setDocNotice('PDF importé dans la bibliothèque. La liste n’a pas pu être actualisée ; ne réimportez pas le fichier. Enregistrez la page puis actualisez la bibliothèque.');throw Error('Refresh failed')}}
 const importCapacity=Math.max(0,Math.min(10,300-fr.length+(docTarget?.lang==='fr'&&!importProgress.current?1:0),en.length?300-en.length+(docTarget?.lang==='en'&&!importProgress.current?1:0):10))
 const recoveryRef=useRef(recovery)
 useEffect(()=>{recoveryRef.current=recovery},[recovery])
 const recoveryKey=editable&&section?.latest&&current!=='new'?section.id+':'+section.latest.id:null
 const [recovered,setRecovered]=useState<{key:string;record:Awaited<ReturnType<RecoveryTransport['read']>>;error:boolean}|null>(null)
 const recoveryStamp=useRef<{key:string;value:number|null}>({key:'',value:null}),recoveryFlight=useRef(false)
 const candidate=recovered?.key===recoveryKey?recovered?.record:null
 const staleCandidate=!!candidate&&candidate.baseVersionId!==section?.latest?.id
 const [compareOpen,setCompareOpen]=useState(false),[manualResolution,setManualResolution]=useState(false)
 useEffect(()=>{setManualResolution(false)},[current])
 const comparison=remoteChanged||staleCandidate
 useEffect(()=>{setCompareOpen(false)},[current,section?.latest?.id])
 const recoveryReady=!recovery||!recoveryKey||recovered?.key===recoveryKey
 useEffect(()=>{
  const transport=recoveryRef.current,id=section?.id,key=recoveryKey
  if(!transport||!id||!key||saving||recovered?.key===key)return
  let alive=true;recoveryStamp.current={key,value:null}
  void transport.read(id).then(record=>{if(alive){recoveryStamp.current={key,value:record?.updatedAt??null};setRecovered({key,record,error:false})}}).catch(()=>{if(alive)setRecovered({key,record:null,error:true})})
  return()=>{alive=false}
 },[recoveryKey,section?.id,saving,recovered?.key])
 const [checkpoint,setCheckpoint]=useState<{key:string;status:'saved'|'error';payload?:string}|null>(null)
 const recoveryPayload=JSON.stringify({titleFr:meta.titleFr,titleEn:meta.titleEn,source:meta.source,blocksFr:JSON.stringify(fr),blocksEn:JSON.stringify(en)})
 useEffect(()=>{
  const transport=recoveryRef.current,key=recoveryKey,id=section?.id,base=section?.latest?.id
  if(!transport||!key||!id||!base||!recoveryReady||candidate||!dirty||blocked||remoteChanged||recovered?.error||docTarget||!autoSave)return
  let alive=true
  const timer=setTimeout(()=>{if(recoveryFlight.current||document.visibilityState!=='visible'||!navigator.onLine||recoveryStamp.current.key!==key)return;recoveryFlight.current=true;void transport.write(id,base,recoveryPayload,recoveryStamp.current.value).then(r=>{if(recoveryStamp.current.key===key)recoveryStamp.current.value=r.updatedAt;if(alive)setCheckpoint({key,status:'saved',payload:recoveryPayload})}).catch(()=>{if(alive)setCheckpoint({key,status:'error'})}).finally(()=>{recoveryFlight.current=false})},3000)
  return()=>{alive=false;clearTimeout(timer)}
 },[recoveryKey,section?.id,section?.latest?.id,recoveryReady,candidate,dirty,blocked,remoteChanged,recovered?.error,docTarget,autoSave,recoveryPayload])
 async function resolveRecovery(restore:boolean){
  const transport=recoveryRef.current,key=recoveryKey,id=section?.id,record=candidate
  if(!transport||!key||!id||!record||blocked||(restore&&(dirty||staleCandidate)))return
  if(!restore){if(!await ask('Supprimer cette copie privée de récupération ?'))return;try{if(!await transport.discard(id,record.updatedAt))throw Error('Conflict');recoveryStamp.current={key,value:null};setRecovered({key,record:null,error:false})}catch{setCheckpoint({key,status:'error'})}return}
  try{const payload=JSON.parse(record.payload) as {titleFr:string;titleEn:string;source:string;blocksFr:string;blocksEn:string};const a=parseBlocks(payload.blocksFr),b=parseBlocks(payload.blocksEn);if(!a||!b)throw Error('Invalid recovery');setMeta(m=>({...m,titleFr:payload.titleFr,titleEn:payload.titleEn,source:payload.source}));changeContent({fr:a,en:b});setDirty(true);setRecovered({key,record:null,error:false})}catch{setCheckpoint({key,status:'error'})}
 }
 const remoteSnapshot=section?.latest?{titleFr:section.latest.titleFr,titleEn:section.latest.titleEn,source:section.latest.source,fr:load(section.latest.blocksFr,section.latest.bodyFr),en:load(section.latest.blocksEn,section.latest.bodyEn)}:null
 function localSnapshot():ConflictSnapshot|null{
  if(remoteChanged)return {titleFr:meta.titleFr,titleEn:meta.titleEn,source:meta.source,fr,en}
  if(!candidate)return null
  try{const p=JSON.parse(candidate.payload),a=parseBlocks(p.blocksFr),b=parseBlocks(p.blocksEn);return a&&b?{titleFr:p.titleFr,titleEn:p.titleEn,source:p.source,fr:a,en:b}:null}catch{return null}
 }
 function adoptComparison(next:ConflictSnapshot,version:string){
  if(!editable||blocked||!section||section.latest?.id!==version)return
  // This is a fresh local draft based on the CURRENT revision, never a forced server write.
  loaded.current={current,version};setMeta(m=>({...m,titleFr:next.titleFr,titleEn:next.titleEn,source:next.source}));resetContent({fr:next.fr,en:next.en});setDirty(true);setManualResolution(true);setSaveError(false);setCompareOpen(false);setRecovered({key:recoveryKey!,record:null,error:false})
 }
 const saveFlight=useRef(false)
 async function save(automatic=false){
  if(!editable||!valid||blocked||!dirty||!recoveryReady||candidate||compareOpen||saveFlight.current)return
  saveFlight.current=true
  setSaving(true);setSaveError(false);let confirmed=false
  const checkpointReceipt=recoveryStamp.current.key===recoveryKey?recoveryStamp.current.value:null
  const enBlocks=en.length?en:fr,textFr=bodyFor(fr,'fr'),textEn=bodyFor(enBlocks,'en')
  try{await run({kind:'draft',roomId,slug:meta.slug,category:meta.category as never,order:meta.order,titleFr:meta.titleFr.trim(),titleEn:meta.titleEn.trim()||meta.titleFr.trim(),bodyFr:textFr,bodyEn:textEn,blocksFr:JSON.stringify(fr),blocksEn:JSON.stringify(enBlocks),source:meta.source.trim(),expectedVersionId:loaded.current.version??null},receipt=>{confirmed=true;setManualResolution(false);if(current==='new')pendingNewSlug.current=meta.slug;else if(receipt?.draftVersionId)setAwaitingVersion(receipt.draftVersionId);setSavedAt(Date.now());setDirty(false)},{silent:automatic});if(confirmed&&section&&checkpointReceipt!==null){try{await recoveryRef.current?.discard(section.id,checkpointReceipt)}catch{/* keep recoverable copy on failure */}}}catch{/* no confirmed write */}finally{saveFlight.current=false;setSaving(false);if(!confirmed)setSaveError(true)}
 }
 const saveRef=useRef(save)
 useEffect(()=>{saveRef.current=save})
 useEffect(()=>{
  if(!autoSave||!editable||!dirty||!valid||blocked||!recoveryReady||candidate||compareOpen||current==='new'||!section||saveError||manualResolution||docTarget||historyOpen||queue)return
  let timer:ReturnType<typeof setTimeout>|undefined
  const schedule=()=>{clearTimeout(timer);if(document.visibilityState==='visible'&&navigator.onLine)timer=setTimeout(()=>{if(document.visibilityState==='visible'&&navigator.onLine)void saveRef.current(true)},10000)}
  schedule();document.addEventListener('visibilitychange',schedule);window.addEventListener('online',schedule);window.addEventListener('offline',schedule)
  return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);window.removeEventListener('online',schedule);window.removeEventListener('offline',schedule)}
 },[autoSave,editable,dirty,valid,blocked,recoveryReady,candidate,compareOpen,current,section?.id,saveError,manualResolution,docTarget,historyOpen,queue,meta,fr,en])
 const l=section?.latest,b=brandFor(meta.slug)
 const assigned=l?.assignedReviewerMembershipId??null,assignedMember=reviewers.find(r=>r.id===assigned),myReviewer=reviewers.find(r=>r.self),chosen=selection&&selection.version===l?.id?selection.id:(assignedMember?assignedMember.id:'')
 const tasks=visible.filter(s=>s.latest&&['review','changes','approved','draft'].includes(s.latest.state)&&(!mine||(s.latest.state==='review'&&!s.latest.own&&!!myReviewer&&s.latest.assignedReviewerMembershipId===myReviewer.id)||(s.latest.state==='changes'&&s.latest.own)))
 const assignedLabel=(id:string|null|undefined)=>id?(reviewers.find(r=>r.id===id)?.name??'Relecteur indisponible'):'File commune'
 function insertAsset(type:'image'|'document'){
  if(blocked||!editable)return
  const block=emptyBlock(type)
  if(blocks.length>=300||(lang==='en'&&!en.length&&fr.length>=300))return
  if(lang==='en'&&!en.length)changeContent({...historyRef.current.present,en:[...structuredClone(fr).map(x=>({...x,id:newId()})),block]});else setBlocks([...blocks,block])
  setMode('edit');if(type==='document'){openDocumentTarget(block.id,lang)}
  requestAnimationFrame(()=>document.getElementById('edit-block-'+block.id)?.scrollIntoView({block:'nearest'}))
 }
 const displayTitle=(lang==='en'&&meta.titleEn)||meta.titleFr||'Sans titre'
 return <div className="pages-workspace pw-canvas"><header className="pw-intro"><h2>Espace éditorial</h2><button type="button" className="dr-btn ghost" aria-expanded={queue} disabled={blocked||dirty} onClick={()=>{if(!queue){setFilter('review');setSearch('');setMine(false)}setQueue(v=>!v)}}>Centre de relecture</button>{canEdit&&<button type="button" className="dr-btn" disabled={blocked} onClick={()=>void choose('new')}><Plus size={16}/>Nouvelle page</button>}</header>{notifications&&(canEdit||canReview)&&<EditorialNotifications transport={notifications} disabled={blocked||dirty} refreshKey={sections} openPage={async id=>{if(blocked||dirty)throw Error('Unavailable');await refreshPages?.();setFilter('all');setSearch('');await choose(id)}}/>}{queue&&<section className="pw-review-queue" aria-label="Centre de relecture"><div className="pw-review-filters">{['review','changes','approved','draft'].map(s=><button type="button" className="be-add" aria-pressed={filter===s} key={s} onClick={()=>setFilter(s)}>{stateLabel[s]} · {sorted.filter(p=>p.latest?.state===s).length}</button>)}<label className="pw-review-mine"><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/>Mes tâches</label></div><div className="pw-review-list">{!tasks.length&&<p role="status">Aucune page dans ce statut.</p>}{tasks.map(s=><button key={s.id} type="button" onClick={()=>{if(s.id===current)setQueue(false);else void choose(s.id)}}><strong>{s.latest?.titleFr}</strong><small>{stateLabel[s.latest!.state]} · v{s.latest?.number}{s.latest?.own?' · Votre version':''}{s.latest?.state==='review'?' · '+assignedLabel(s.latest.assignedReviewerMembershipId):''}</small></button>)}</div></section>}<div className={'pe'+(!listOpen?' pe-list-collapsed':'')}>
  <aside className="pe-list"><div className="pe-list-head"><strong><PanelLeft size={16}/> Bibliothèque</strong><button type="button" className="pw-list-toggle" aria-label={listOpen?'Masquer la bibliothèque':'Afficher la bibliothèque'} aria-expanded={listOpen} disabled={!hydrated} onClick={()=>setListOpen(v=>!v)}><ChevronDown size={17}/></button></div>
   {listOpen&&<><label className="pw-search"><Search size={16}/><input type="search" disabled={!hydrated} aria-label="Rechercher une page" placeholder="Rechercher…" value={search} onChange={e=>setSearch(e.target.value)}/></label><select className="pw-filter" aria-label="Filtrer les pages" disabled={!hydrated} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Toutes les pages</option><option value="online">En ligne</option><option value="draft">Brouillons</option><option value="review">En relecture</option><option value="changes">À corriger</option><option value="approved">Approuvées</option><option value="archived">Archivées</option></select><small className="pw-count">{visible.length} / {sorted.length} pages</small><nav aria-label="Pages de la salle">{visible.map(s=>{const bb=brandFor(s.slug);return <button key={s.id} type="button" className={'pe-item'+(current===s.id?' is-active':'')} aria-current={current===s.id?'page':undefined} disabled={blocked} title={s.latest?.titleFr??s.slug} onClick={()=>void choose(s.id)}>{bb?<img src={bb.logo} alt="" width={20} height={20}/>:<FileText size={16}/>}<span className="pe-item-copy"><b className="pe-item-title">{s.latest?.titleFr??s.slug}</b><small className={'pe-state st-'+(s.latest?.state??'none')}>{s.latest?stateLabel[s.latest.state]+' · v'+s.latest.number:'Sans version'}{s.published&&s.latest?.state!=='published'?' · en ligne':''}</small></span></button>})}{current==='new'&&<div className="pe-item is-active" aria-current="page"><Plus size={16}/><span className="pe-item-copy"><b className="pe-item-title">Nouvelle page</b><small className="pe-state">Non enregistrée</small></span></div>}</nav>{!visible.length&&<div className="pw-empty">Aucune page trouvée.<button type="button" className="be-add" onClick={()=>{setSearch('');setFilter('all')}}>Effacer les filtres</button></div>}</>}</aside>
  {current?<section className="pe-main">
   <header className="pe-head">
    <div className="pe-titles">{l&&<p className="pe-meta"><span className={'pe-state st-'+l.state}>{stateLabel[l.state]}</span> Version {l.number}{section?.published&&l.state!=='published'&&<span className="pe-live"> · En ligne : {section.publishedNumber?'v'+section.publishedNumber:'version précédente'}</span>}{dirty&&<em> · modifications non enregistrées</em>}</p>}{!l&&<p className="pe-meta">Nouvelle page · non publiée</p>}</div>
    <div className="pe-actions">{loadHistory&&section?.latest&&<button type="button" className="dr-btn ghost" disabled={blocked||dirty} aria-expanded={historyOpen} onClick={()=>setHistoryOpen(v=>!v)}>Historique des versions</button>}
     <div className="pe-seg" role="group" aria-label="Langue"><button type="button" aria-pressed={lang==='fr'} disabled={blocked} onClick={()=>{setDocTarget(null);setLang('fr')}}>FR</button><button type="button" aria-pressed={lang==='en'} disabled={blocked} onClick={()=>{setDocTarget(null);setLang('en')}}>EN</button></div>
     {editable&&<div className="pe-seg" role="group" aria-label="Affichage"><button type="button" disabled={blocked} aria-pressed={mode==='edit'} onClick={()=>setMode('edit')} title="Édition"><PenLine size={15}/> Édition</button><button type="button" disabled={blocked} aria-pressed={mode==='preview'} onClick={()=>setMode('preview')} title="Aperçu investisseur"><Eye size={15}/> Aperçu</button></div>}
     {editable&&current!=='new'&&<label className="pw-review-mine"><input type="checkbox" checked={autoSave} disabled={saving||busy} onChange={e=>{setAutoSave(e.target.checked);if(e.target.checked)setSaveError(false)}}/>Sauvegarde automatique</label>}
     {editable&&<button type="button" className="dr-btn pe-save" disabled={blocked||!recoveryReady||!!candidate||compareOpen||!valid||!dirty} onClick={()=>void save()}><Save size={16}/>Enregistrer le brouillon</button>}
     {canEdit&&l?.state==='draft'&&l.own&&!dirty&&<><label className="pw-review-select"><span>Relecteur (facultatif)</span><select aria-label="Relecteur" disabled={blocked} value={chosen} onChange={e=>setSelection({version:l.id,id:e.target.value})}><option value="">File commune</option>{reviewers.filter(r=>!r.self).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'submit',assignedReviewerMembershipId:chosen||null},()=>setSelection(null))}><Send size={16}/>Soumettre en relecture</button></>}
     {canReview&&l?.state==='review'&&!l.own&&!dirty&&<><button type="button" className="dr-btn pe-publish" disabled={blocked} onClick={async()=>{if(await ask('Approuver cette version ?'))void run({kind:'transition',roomId,versionId:l.id,action:'approve'})}}><CheckCircle2 size={16}/>Approuver</button><button type="button" className="dr-btn ghost" disabled={blocked} onClick={()=>setNoteOpen(v=>!v)}>Demander des corrections</button></>}
     {canReview&&l?.state==='approved'&&!l.own&&!dirty&&<button type="button" className="dr-btn pe-publish" disabled={blocked} onClick={async()=>{if(await ask('Publier cette version approuvée ?'))void run({kind:'transition',roomId,versionId:l.id,action:'publish'})}}>Publier</button>}
     {canEdit&&frozen&&l?.own&&!dirty&&<button type="button" className="dr-btn ghost" disabled={blocked} onClick={async()=>{if(await ask('Reprendre la rédaction ?'))void run({kind:'transition',roomId,versionId:l.id,action:'withdraw'})}}>Reprendre la rédaction</button>}
     {canReview&&l?.state==='review'&&l.own&&<span className="pe-hint">Un autre administrateur doit valider.</span>}
     {canReview&&section?.published&&<button type="button" className="dr-btn ghost danger" disabled={blocked||dirty} onClick={async()=>{if(await ask('Retirer cette page de la salle ?'))void run({kind:'archive',roomId,sectionId:section.id})}}><Archive size={16}/>Retirer</button>}
    </div>
   </header>
   {l?.state==='approved'&&<div className="pw-review-owner">
     {l.scheduleStatus==='pending'&&l.scheduledAt!=null?<><span role="status"><strong>Publication programmée :</strong> {new Date(l.scheduledAt).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC · sous réserve des autorisations au moment de la publication.</span>{canReview&&!l.own&&<button type="button" className="be-add" disabled={blocked||dirty} onClick={async()=>{if(await ask('Annuler la publication programmée ?'))void run({kind:'transition',roomId,versionId:l.id,action:'cancelSchedule',scheduledAt:l.scheduledAt??undefined})}}>Annuler la programmation</button>}</>:<>
     {l.scheduleStatus==='blocked'&&<span role="status">Publication programmée bloquée. Vérifiez les permissions et la salle avant de reprogrammer.</span>}
     {canReview&&!l.own&&!dirty&&<><label className="pw-review-select"><span>Date et heure de publication (UTC)</span><input type="datetime-local" aria-label="Date et heure de publication (UTC)" disabled={blocked} value={scheduleInput?.version===l.id?scheduleInput.value:''} onChange={e=>setScheduleInput({version:l.id,value:e.target.value})}/></label><button type="button" className="be-add" disabled={blocked||scheduleInput?.version!==l.id||!scheduleInput.value||!Number.isFinite(Date.parse(scheduleInput.value+'Z'))} onClick={async()=>{if(scheduleInput?.version!==l.id)return;const at=Date.parse(scheduleInput.value+'Z');if(await ask('Programmer la publication le '+new Date(at).toLocaleString('fr-FR',{timeZone:'UTC'})+' UTC ?'))void run({kind:'transition',roomId,versionId:l.id,action:'schedule',scheduledAt:at},()=>setScheduleInput(null))}}>Programmer la publication</button><small>Dans une salle publiée, entre 1 minute et 90 jours à l’avance.</small></>}
     </>}
   </div>}
   {l?.state==='review'&&<div className="pw-review-owner"><span><strong>Responsable :</strong> {assignedLabel(assigned)}{assignedMember?.self?' (vous)':''}. Tout relecteur habilité peut traiter la demande.</span>{canEdit&&l.own&&!dirty&&<><label className="pw-review-select"><span>Changer le responsable</span><select aria-label="Changer le responsable" value={chosen} disabled={blocked} onChange={e=>setSelection({version:l.id,id:e.target.value})}><option value="">File commune</option>{reviewers.filter(r=>!r.self).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><button type="button" className="be-add" disabled={blocked||chosen===(assigned??'')} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'assign',assignedReviewerMembershipId:chosen||null},()=>setSelection(null))}>Enregistrer le responsable</button></>}</div>}
   {l?.state==='changes'&&l.reviewNote&&<div className="pe-notice" role="status"><strong>Corrections demandées :</strong> {l.reviewNote}</div>}
   {noteOpen&&l?.state==='review'&&!l.own&&canReview&&<div className="pw-review-note"><label>Corrections à effectuer<textarea value={note} maxLength={2000} onChange={e=>setNote(e.target.value)}/></label><button type="button" className="dr-btn" disabled={blocked||!note.trim()} onClick={()=>void run({kind:'transition',roomId,versionId:l.id,action:'changes',note:note.trim()},()=>{setNoteOpen(false);setNote('')})}>Renvoyer à l’auteur</button></div>}
   {frozen&&<p className="pe-notice">Version verrouillée {l?.state==='approved'?'après approbation':'pendant la relecture'}. {section?.published?'La version en ligne reste inchangée.':'Cette version n’est pas visible aux investisseurs.'}</p>}
   {historyOpen&&loadHistory&&section&&l&&!dirty&&<VersionHistory key={section.id+'-'+l.id} sectionId={section.id} latest={l} load={loadHistory} canRestore={editable&&!blocked&&!remoteChanged} restore={async versionId=>{if(await ask('Restaurer cette version dans un nouveau brouillon ?'))await run({kind:'restoreVersion',roomId,sectionId:section.id,versionId,expectedVersionId:l.id},()=>setHistoryOpen(false))}}/>}
   {remoteChanged&&<div className="pe-notice pe-error" role="alert">Une nouvelle version existe sur le serveur. Votre saisie est conservée. {editable&&<button type="button" className="be-add" onClick={()=>setCompareOpen(v=>!v)} aria-expanded={compareOpen}>Comparer les modifications</button>} <button className="be-add" type="button" onClick={async()=>{if(await ask('Abandonner votre saisie et charger la nouvelle version ?')){loaded.current={current:null,version:undefined};setDirty(false)}}}>Charger la dernière version</button></div>}
   {!canEdit&&<div className="pe-notice" role="status"><Lock size={18}/><span><b>Accès en lecture / relecture.</b> Pour modifier le texte ou ajouter des photos, demandez le droit « Rédiger les pages » à un administrateur habilité.</span></div>}

   {editable&&<p className="pe-save-status" role="status" aria-live="polite">{saving?'Enregistrement en cours…':awaitingVersion?'Enregistré sur le serveur · actualisation de la version requise.':remoteChanged?'Conflit de version · sauvegarde automatique suspendue.':saveError?'Sauvegarde automatique suspendue après un échec.':manualResolution?'Comparaison appliquée à un brouillon local. Enregistrement manuel requis.':dirty?(autoSave&&current!=='new'&&valid&&!docTarget?'Sauvegarde automatique après 10 secondes sans modification.':'Modifications non enregistrées.'):savedAt?'Brouillon enregistré sur le serveur.':autoSave&&current!=='new'?'Sauvegarde automatique activée.':''}</p>}
   {candidate&&editable&&<div className="pe-notice" role="status"><span>{staleCandidate?'Une copie privée existe, mais la page a changé depuis sa création.':'Une copie privée de récupération est disponible pour cette page.'}</span>{staleCandidate?<button type="button" className="be-add" disabled={blocked||dirty} aria-expanded={compareOpen} onClick={()=>setCompareOpen(v=>!v)}>Comparer la copie privée</button>:<button type="button" className="be-add" disabled={blocked||dirty} onClick={()=>void resolveRecovery(true)}>Restaurer ma saisie</button>}<button type="button" className="be-add" disabled={blocked} onClick={()=>void resolveRecovery(false)}>Supprimer la copie</button></div>}
   {compareOpen&&comparison&&editable&&remoteSnapshot&&section?.latest&&localSnapshot()&&<ConflictComparison key={section.latest.id+':'+(remoteChanged?'local':candidate?.updatedAt)} version={section.latest.id} number={section.latest.number} local={localSnapshot()!} remote={remoteSnapshot} disabled={blocked} apply={adoptComparison}/>}
   {(dirty||checkpoint?.status==='error')&&checkpoint?.key===recoveryKey&&<p className="pe-save-status" role="status">{checkpoint.status==='saved'?(checkpoint.payload===recoveryPayload?'Une copie privée de récupération a été confirmée.':'Les dernières modifications ne sont pas encore dans la copie privée.'):'Copie de récupération non confirmée.'}</p>}
   {saveError&&<p role="alert" className="pe-notice pe-error">Enregistrement non confirmé. Vos modifications sont conservées ici. Vérifiez votre connexion et vos droits avant de réessayer.</p>}
   {canEdit&&dirty&&!valid&&<p role="status" className="pe-notice">À renseigner avant l’enregistrement : {missing.join(', ')}.</p>}
   {editable&&<details key={current} className="pe-settings" open={current==='new'}><summary>Réglages de la page</summary><div className="pe-settings-grid">
    <label className="field"><span>Identifiant (URL)</span><input value={meta.slug} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'-')}));setDirty(true)}} placeholder="ex. klassci"/></label>
    <label className="field"><span>Catégorie</span><select value={meta.category} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,category:e.target.value}));setDirty(true)}}>{categories.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="field"><span>Ordre</span><input type="number" min={0} max={10000} step={1} value={meta.order} disabled={current!=='new'||blocked} onChange={e=>{setMeta(m=>({...m,order:Number(e.target.value)||0}));setDirty(true)}}/></label>
    <label className="field pe-wide"><span>Source (obligatoire, traçabilité)</span><input disabled={blocked} value={meta.source} onChange={e=>{setMeta(m=>({...m,source:e.target.value}));setDirty(true)}} placeholder="ex. Document ADC du 19/11/2026, validé par…"/></label>
    {current==='new'&&<label className="field pe-wide"><span>Partir d’un modèle ADC</span><select disabled={blocked} defaultValue="" onChange={e=>{const t=templates.find(x=>x.slug===e.target.value);if(!t)return;setMeta(m=>({...m,slug:t.slug,category:t.category,order:t.order,titleFr:t.titleFr,titleEn:t.titleEn}));changeContent({...historyRef.current.present,fr:[{id:newId(),type:'callout',tone:'info',title:'Guide de rédaction (à supprimer avant publication)',text:t.guide},{id:newId(),type:'paragraph',text:''}]});setDirty(true)}}><option value="">Page vierge</option>{templates.map(t=><option key={t.slug} value={t.slug} disabled={sorted.some(x=>x.slug===t.slug)}>{t.titleFr}</option>)}</select></label>}
    {lang==='en'&&en.length===0&&<button type="button" className="be-add" disabled={blocked} onClick={()=>{changeContent({...historyRef.current.present,en:structuredClone(fr).map(x=>({...x,id:newId()}))})}}><Undo2 size={14}/>Copier la version française pour traduire</button>}
   </div></details>}
   <div className={'pe-canvas mode-'+(canEdit?mode:'preview')}><article className="pw-paper" {...(b?{style:{'--product':b.accent,'--product-tint':b.tint} as React.CSSProperties}:{})}>
    <header className="pw-paper-title">{b&&<img src={b.logo} alt="" width={46} height={46}/>}<div>{mode==='edit'||!editable?<input aria-label={lang==='fr'?'Titre français':'Titre anglais'} className="pe-title" value={lang==='fr'?meta.titleFr:meta.titleEn} placeholder={lang==='fr'?'Titre de la page':'Page title (English)'} onChange={e=>{setMeta(m=>lang==='fr'?{...m,titleFr:e.target.value}:{...m,titleEn:e.target.value});setDirty(true)}} disabled={!editable||blocked||!recoveryReady||!!candidate||compareOpen}/>:<h1>{displayTitle}</h1>}</div></header>
    {editable&&mode==='edit'&&<div className="pw-paper-tools"><button type="button" className="be-add" disabled={blocked||remoteChanged||!contentHistory.past.length} onClick={()=>historyStep('undo')}><Undo2 size={16}/>Annuler une modification</button><button type="button" className="be-add" disabled={blocked||remoteChanged||!contentHistory.future.length} onClick={()=>historyStep('redo')}><Redo2 size={16}/>Rétablir une modification</button><button type="button" className="be-add" disabled={blocked||blocks.length>=300||(lang==='en'&&!en.length&&fr.length>=300)} onClick={()=>insertAsset('image')}><ImagePlus size={16}/>Ajouter une photo</button><button type="button" className="be-add" disabled={blocked||!uploadEnabled||blocks.length>=300||(lang==='en'&&!en.length&&fr.length>=300)} onClick={()=>insertAsset('document')}><FileText size={16}/>Importer un document</button><span>+ ou / pour ajouter un bloc</span></div>}
    {editable&&mode==='edit'&&copied&&<div className="pw-clipboard" role="group" aria-label="Presse-papiers de la salle"><span>{copied.blocks.length} bloc(s) copié(s) · {copied.lang.toUpperCase()}</span><button type="button" className="be-add" disabled={blocked||remoteChanged||blocks.length+copied.blocks.length>300} onClick={()=>pasteBlocks(blocks.length)}>Coller à la fin</button><button type="button" className="be-add" onClick={()=>{setClipboard(null);setClipboardNotice('')}}>Vider</button></div>}
    {editable&&mode==='edit'&&clipboardNotice&&<p className="pw-clipboard-notice" role="status">{clipboardNotice}</p>}
    {docBusy&&<div className="pw-clipboard" role="group" aria-label="Import en cours"><span role="status">{docStop?'Arrêt demandé : le fichier en cours sera terminé.':'Import de PDF en cours…'}</span><button type="button" className="be-add" disabled={docStop} onClick={()=>{docCancel.current=true;setDocStop(true)}}>Arrêter après le fichier</button></div>}
    {mode!=='preview'&&editable&&<div className="pe-edit">{lang==='en'&&en.length===0?<div className="be-empty">Pas encore de version anglaise : la version française sera utilisée.<div className="pw-translate"><button type="button" className="be-add" disabled={blocked} onClick={()=>{changeContent({...historyRef.current.present,en:structuredClone(fr).map(x=>({...x,id:newId()}))})}}>Copier le français</button><button type="button" className="be-add" disabled={blocked} onClick={()=>{changeContent({...historyRef.current.present,en:[emptyBlock('paragraph')]})}}>Traduire depuis une page vierge</button></div></div>:<fieldset className="pe-fieldset" disabled={blocked||!recoveryReady||!!candidate||compareOpen}><BlockEditor renderDocumentPicker={loadDocumentPage?(id,choose)=><DocumentPicker key={id} loadPage={loadDocumentPage} revision={serverDocuments} lang={lang} onPick={d=>choose(d.id)}/>:undefined} lang={lang} onCopyBlocks={remoteChanged?undefined:copyBlocks} pasteCount={copied?.blocks.length??0} onPasteBlocks={remoteChanged?undefined:pasteBlocks} onUploadDocument={uploadEnabled&&!blocked?id=>openDocumentTarget(id,lang):undefined} renderDocumentUpload={id=><>{docTarget?.id===id&&docTarget.lang===lang&&uploadEnabled?<div className="pw-inline-upload"><div className="pw-upload-head"><span>Importer dans ce bloc</span><button className="be-add" type="button" disabled={docBusy} onClick={()=>setDocTarget(null)}>Fermer</button></div><DocumentUpload roomId={roomId} compact initialCategory={meta.category} initialLanguage={lang} onBusyChange={value=>{setDocBusy(value);setDocStop(false)}} cancelRef={docCancel} maxFiles={importCapacity} onUploaded={attachDocument} onSettled={refreshImportedDocuments} onBatchComplete={()=>{setDocTarget(null);importProgress.current=null}}/></div>:null}{docNotice&&noticeBlock===id&&<div role="status" className="pe-notice"><span>{docNotice}</span>{goDocuments&&<button type="button" className="be-add" disabled={blocked} onClick={async()=>{if(!dirty||await ask('Quitter sans enregistrer le brouillon ?'))goDocuments()}}>Bibliothèque</button>}</div>}</>} key={current+'-'+lang+'-'+(loaded.current.current===current?loaded.current.version??'new':'loading')} value={blocks} onChange={setBlocks} documents={documents} images={images} upload={upload}/></fieldset>}</div>}
    {lookupEnabled&&missingKey!=='[]'&&(!currentLookup?<p className="pe-notice" role="status">Résolution des documents liés…</p>:currentLookup.failed?<p className="pe-notice" role="alert">Impossible de résoudre les documents liés. <button type="button" className="be-add" onClick={()=>setLookupAttempt(n=>n+1)}>Réessayer</button></p>:missingCount>0?<p className="pe-notice" role="status">{missingCount} référence(s) documentaire(s) indisponible(s). Vérifiez les liens avant publication.</p>:null)}
    {(mode==='preview'||!editable)&&<div className="pe-preview"><p className="pe-preview-label"><Eye size={13}/>{remoteChanged?'Saisie locale non enregistrée':frozen?'Version à relire (non publiée)':'Aperçu investisseur'}</p><BlockView blocks={lang==='en'&&en.length?en:fr} lang={lang} documents={documents} images={images}/></div>}
    </article>
   </div>
  </section>:<section className="pe-main"><p className="be-empty">Sélectionnez une page ou créez-en une.</p></section>}
 </div></div>
}
