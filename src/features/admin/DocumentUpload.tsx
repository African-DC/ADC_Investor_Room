import {useEffect,useRef,useState} from 'react'
import {FileUp,Languages,FileText,CheckCircle2,AlertCircle,X} from 'lucide-react'
import {MAX_UPLOAD,MAX_UPLOAD_MIB,MAX_MULTIPART_UPLOAD,UPLOAD_PART_BYTES,pdfCategories,validUpload,pdfFileType} from '../documents/uploadRules'
import {glossaryTitle,titleFromFilename,translateTitle} from '../documents/titleTranslation'
import type {TitleLanguage} from '../documents/titleTranslation'
import './document-upload.css'
async function uploadLargeFile(endpoint:string,file:File,meta:{titleFr:string;titleEn:string;category:string;uploadKey:string},onStage:(stage:string)=>void){
 onStage('Vérification du PDF…')
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
 const payload={...meta,sha256,sizeBytes:file.size}
 const control=(stage:string,extra:object={})=>fetch(endpoint+'&stage='+stage,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,...extra}),signal:AbortSignal.timeout(30000)})
 async function reliableControl(stage:string,extra:object={}){let res:Response;try{res=await control(stage,extra)}catch{return control(stage,extra)}if([502,503,504].includes(res.status)){await res.body?.cancel().catch(()=>{});return control(stage,extra)}return res}
 const begun=await reliableControl('begin',{chunked:true})
 if(begun.status===201)return begun
 if(begun.status===409)throw Error('Un transfert est encore en cours. Réessayez dans quelques minutes.')
 if(!begun.ok)return begun
 const result=await begun.json() as {ticket?:string;target?:string;offset?:number}
 if(typeof result.ticket!=='string'||!/^[a-f0-9]{64}$/.test(result.ticket)||typeof result.target!=='string')throw Error('Ticket non confirmé.')
 const target=new URL(result.target)
 if(target.pathname!=='/adc/storage/upload'||target.search||target.hash||target.username||target.password||target.protocol!=='https:'&&!(target.protocol==='http:'&&['localhost','127.0.0.1'].includes(target.hostname)))throw Error('Destination indisponible.')
 if(result.offset!==undefined){
  let offset=result.offset
  if(!Number.isSafeInteger(offset)||offset<0||offset>file.size||offset!==file.size&&offset%UPLOAD_PART_BYTES!==0)throw Error('Position de reprise non confirmée.')
  const sendPart=(position:number,body:Blob)=>fetch(target,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/octet-stream','x-adc-upload-ticket':result.ticket!,'x-adc-upload-offset':String(position)},body,signal:AbortSignal.timeout(180000)})
  try{
   while(offset<file.size){
    onStage('Fragments confirmés : '+Math.floor(offset/file.size*100)+' %')
    const end=Math.min(file.size,offset+UPLOAD_PART_BYTES)
    const part=await sendPart(offset,file.slice(offset,end))
    if([502,503,504].includes(part.status))throw Error('Storage unavailable')
    if(part.status!==201)return part
    offset=end
   }
   onStage('Assemblage et vérification du PDF…')
   const assembled=await sendPart(file.size,new Blob([]))
   if(assembled.status===422)throw Error('Integrity mismatch')
   if(assembled.status!==201)return assembled
  }catch(error){throw Error(error instanceof Error&&error.message==='Integrity mismatch'?'Le contrôle d’intégrité a échoué. Réessayez : le transfert reprendra depuis le début.':'Transfert interrompu. Réessayez : les fragments confirmés seront conservés pendant une heure.')}
  onStage('Enregistrement du brouillon…')
  return reliableControl('finish',{ticket:result.ticket})
 }
 // Backward-compatible raw transfer while previous backend versions are rolling out.
 onStage('Transfert sécurisé…')
 let transferred:Response
 try{transferred=await fetch(target,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/pdf','x-adc-upload-ticket':result.ticket},body:file,signal:AbortSignal.timeout(180000)})}catch{throw Error('Transfert interrompu. Réessayez : si le PDF a été reçu, il sera récupéré sans renvoi.')}
 if(transferred.status!==201)return transferred
 onStage('Enregistrement du brouillon…')
 return reliableControl('finish',{ticket:result.ticket})
}
export type UploadedDocument={id:string;titleFr:string;titleEn:string;status:'draft'}
type Row={id:number;uploadKey:string;file:File;titleFr:string;titleEn:string;manualFr:boolean;manualEn:boolean;translatedFrom?:string;document?:UploadedDocument;state:'ready'|'uploading'|'success'|'failed'|'unattached';translation:'idle'|'working'|'suggested'|'unavailable';error?:string;stage?:string}
const cats:Record<string,string>={company:'Entreprise',products:'Produits',investment:'Investissement',finance:'Finances',traction:'Traction',team:'Équipe',technology:'Technologie',legal:'Juridique',compliance:'Conformité',other:'Autre'}
export function DocumentUpload({roomId,onUploaded,onSettled,compact=false,initialCategory='finance',initialLanguage='fr',onBusyChange,maxFiles=10,onBatchComplete,cancelRef}:{roomId:string;onUploaded:(document:UploadedDocument)=>Promise<void>;onSettled?:()=>Promise<void>;compact?:boolean;initialCategory?:string;initialLanguage?:TitleLanguage;onBusyChange?:(busy:boolean)=>void;maxFiles?:number;onBatchComplete?:()=>void;cancelRef?:{current:boolean}}){
 const [rows,setRows]=useState<Row[]>([]),[active,setActive]=useState(0),[category,setCategory]=useState((pdfCategories as readonly string[]).includes(initialCategory)?initialCategory:'other'),[source,setSource]=useState<TitleLanguage>(initialLanguage),[external,setExternal]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[refreshError,setRefreshError]=useState(false),[hydrated,setHydrated]=useState(false)
 const sequence=useRef(0),uploadFlight=useRef(false),localCancel=useRef(false),cancel=cancelRef??localCancel,input=useRef<HTMLInputElement>(null),translationSeq=useRef(0)
 useEffect(()=>{setHydrated(true)},[])
 const row=rows.find(r=>r.id===active),fromKey=source==='fr'?'titleFr':'titleEn',toKey=source==='fr'?'titleEn':'titleFr',manualKey=source==='fr'?'manualEn':'manualFr'
 function pick(files:File[]){if(busy||rows.some(r=>r.state==='unattached'||r.state==='failed'))return;const selected=files.slice(0,Math.max(0,Math.min(20,maxFiles)));const next=selected.map(file=>{const title=titleFromFilename(file.name),suggestion=glossaryTitle(title,source);return {id:++sequence.current,uploadKey:crypto.randomUUID(),file,titleFr:source==='fr'?title:suggestion??'',titleEn:source==='en'?title:suggestion??'',manualFr:false,manualEn:false,translatedFrom:suggestion?title:undefined,state:'ready' as const,translation:suggestion?'suggested' as const:'idle' as const}});translationSeq.current++;setRows(next);setActive(next[0]?.id??0);setNotice(files.length>selected.length?'Limite de sélection atteinte.':'');setRefreshError(false)}
 function edit(id:number,lang:TitleLanguage,value:string){translationSeq.current++;setRows(old=>old.map(r=>r.id!==id?r:{...r,[lang==='fr'?'titleFr':'titleEn']:value,[lang==='fr'?'manualFr':'manualEn']:true,...(lang===source&&!r[manualKey]?{[toKey]:'',translatedFrom:undefined,translation:'idle' as const}:{translation:'idle' as const})}))}
 async function suggest(force=false){if(!row||busy||!!row.document||row.state==='success'||row.state==='failed'||!row[fromKey].trim()||(!force&&(row[manualKey]||row.translatedFrom===row[fromKey]||!!row[toKey])))return;const id=row.id,title=row[fromKey],target=toKey,manual=manualKey,original=row[target],token=++translationSeq.current;setRows(old=>old.map(r=>r.id===id?{...r,translation:'working'}:r));const result=await translateTitle(title,source,roomId,external);if(token!==translationSeq.current)return;setRows(old=>old.map(r=>r.id!==id||r[fromKey]!==title||r[target]!==original?r:{...r,...(result?{[target]:result,[manual]:false,translatedFrom:title,translation:'suggested' as const}:{translation:'unavailable' as const})}))}
 useEffect(()=>{if(!hydrated||busy||!row||!!row.document||row.state==='success'||row.state==='failed'||row[manualKey]||row[toKey]||!row[fromKey].trim()||row.translation==='unavailable'||row.translation==='working')return;const t=setTimeout(()=>void suggest(),450);return()=>clearTimeout(t)},[hydrated,busy,active,row?.[fromKey],row?.[toKey],row?.[manualKey],row?.translation,source,external])
 function changeSource(next:TitleLanguage){if(next===source)return;translationSeq.current++;const nextFrom=next==='fr'?'titleFr':'titleEn',nextTo=next==='fr'?'titleEn':'titleFr';setSource(next);setRows(old=>old.map(r=>{if(r.state==='success'||r.state==='failed'||r.document)return r;const filename=titleFromFilename(r.file.name);if(!r.manualFr&&!r.manualEn&&r[fromKey]===filename){const translated=glossaryTitle(filename,next);return {...r,[nextFrom]:filename,[nextTo]:translated??'',translatedFrom:translated?filename:undefined,translation:translated?'suggested':'idle'}}return {...r,translation:'idle'}}))}
 const pending=rows.filter(r=>r.state!=='success'),valid=(r:Row)=>!!r.document||pdfFileType(r.file)&&validUpload({titleFr:r.titleFr,titleEn:r.titleEn,category,sizeBytes:r.file.size})
 const missing=pending.filter(r=>!r.document&&r.state==='ready'&&(!r.titleFr.trim()||!r.titleEn.trim())&&(r.titleFr.trim()||r.titleEn.trim()))
 const ready=pending.filter(valid),batch=compact?pending:ready
 const confirmed=rows.filter(r=>!!r.document||r.state==='success')
 const confirmedBytes=confirmed.reduce((sum,r)=>sum+r.file.size,0),totalBytes=rows.reduce((sum,r)=>sum+r.file.size,0)
 const confirmedPercent=totalBytes>0?Math.floor(confirmedBytes/totalBytes*100):0
 function useOriginalTitles(){translationSeq.current++;setRows(old=>old.map(r=>{if(!missing.some(m=>m.id===r.id))return r;return {...r,titleFr:r.titleFr.trim()?r.titleFr:r.titleEn,titleEn:r.titleEn.trim()?r.titleEn:r.titleFr,manualFr:true,manualEn:true,translation:'idle'}}))}
 async function upload(){if(uploadFlight.current||busy||!batch.length||batch.some(r=>!valid(r)))return;uploadFlight.current=true;translationSeq.current++;setBusy(true);onBusyChange?.(true);cancel.current=false;setNotice('');setRefreshError(false);setRows(old=>old.map(r=>r.translation==='working'?{...r,translation:'idle'}:r));let count=0,attachmentFailed=false,uploadFailed=false,confirmedAny=false
 try{for(const r of batch){
  if(cancel.current)break
  setRows(old=>old.map(x=>x.id===r.id?{...x,state:'uploading',error:undefined,stage:undefined}:x))
  let document=r.document
  if(!document){
   try{const data=new FormData();data.append('file',r.file.type==='application/pdf'?r.file:new File([r.file],r.file.name,{type:'application/pdf'}));data.append('titleFr',r.titleFr.trim());data.append('titleEn',r.titleEn.trim());data.append('category',category);data.append('uploadKey',r.uploadKey);const endpoint='/api/documents/upload?roomId='+encodeURIComponent(roomId);const response=r.file.size>MAX_MULTIPART_UPLOAD?await uploadLargeFile(endpoint,r.file,{titleFr:r.titleFr.trim(),titleEn:r.titleEn.trim(),category,uploadKey:r.uploadKey},stage=>setRows(old=>old.map(x=>x.id===r.id?{...x,stage}:x))):await fetch(endpoint,{method:'POST',body:data,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(60000)});if(response.status!==201)throw Error(response.status===413?'Fichier trop volumineux pour le serveur.':response.status===502||response.status===503?'Stockage temporairement indisponible.':'Import non confirmé. Vérifiez votre session puis réessayez.');const result=await response.json() as {ok?:boolean;documentId?:string};if(!result.ok||typeof result.documentId!=='string'||!result.documentId)throw Error('Réponse serveur non confirmée. Réessayez le même fichier.');document={id:result.documentId,titleFr:r.titleFr.trim(),titleEn:r.titleEn.trim(),status:'draft'}}catch(error){setRows(old=>old.map(x=>x.id===r.id?{...x,state:'failed',error:error instanceof Error?error.message:'Import non confirmé.'}:x));if(compact){uploadFailed=true;break}continue}
  }
  const confirmed=document;confirmedAny=true
  // A confirmed draft is distinct from a successfully attached page block.
  setRows(old=>old.map(x=>x.id===r.id?{...x,document:confirmed,stage:'Rattachement…'}:x))
  try{await onUploaded(confirmed)}catch{
   if(compact){setRows(old=>old.map(x=>x.id===r.id?{...x,document:confirmed,state:'unattached'}:x));attachmentFailed=true;break}
   setRefreshError(true)
  }
  setRows(old=>old.map(x=>x.id===r.id?{...x,document:confirmed,state:'success'}:x));count++
 }
 if(confirmedAny&&onSettled)try{await onSettled()}catch{setRefreshError(true)}
 setNotice(attachmentFailed?'PDF enregistré en brouillon mais non joint à la page. Réessayez le rattachement, sans renvoyer le fichier.':uploadFailed&&pending.length>1?'Import interrompu sur un PDF en échec. Réessayez ce fichier pour reprendre le lot dans son ordre.':cancel.current?'Import interrompu après le fichier en cours. '+count+' PDF terminé(s). Reprenez les fichiers restants.':count?count+' PDF enregistré(s) en brouillon. Vérification requise avant publication.':'Aucun import confirmé. Réessayez les fichiers en échec.')
 }finally{uploadFlight.current=false;setBusy(false);onBusyChange?.(false)}
 if(count===pending.length&&!attachmentFailed)onBatchComplete?.()
 }
 return <section className="du" aria-label="Importation PDF"><header><div><h3>{compact?'Importer et joindre des PDF':'Importer des PDF'}</h3><p>PDF · {MAX_UPLOAD_MIB} Mio maximum par fichier · jusqu’à {Math.min(20,maxFiles)} fichier(s) · brouillon privé</p></div></header>
 <label className="du-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(Array.from(e.dataTransfer.files))}}><FileUp size={22}/><strong>Choisir un ou plusieurs PDF</strong><span>ou glisser-déposer</span><input ref={input} aria-label="Choisir des fichiers PDF" type="file" accept="application/pdf,.pdf" multiple disabled={busy||!hydrated||rows.some(r=>r.state==='unattached'||r.state==='failed')} onChange={e=>{pick(Array.from(e.target.files??[]));e.currentTarget.value=''}}/></label>
 <div className="du-grid"><label className="field">Langue du titre source<select value={source} disabled={busy||!hydrated} onChange={e=>changeSource(e.target.value as TitleLanguage)}><option value="fr">Français → Anglais</option><option value="en">Anglais → Français</option></select></label><label className="field">Catégorie<select value={category} disabled={busy||!hydrated||rows.some(r=>r.state==='failed')} onChange={e=>setCategory(e.target.value)}>{pdfCategories.map(c=><option key={c} value={c}>{cats[c]}</option>)}</select></label></div>
 {rows.length>0&&<><div className="du-files" aria-label="Fichiers sélectionnés">{rows.map(r=><div key={r.id} className={'du-file'+(r.id===active?' selected':'')}><button type="button" aria-pressed={r.id===active} disabled={busy} onClick={()=>{translationSeq.current++;setActive(r.id);setRows(old=>old.map(x=>x.translation==='working'?{...x,translation:'idle'}:x))}}><FileText size={16}/><span>{r.file.name}<small>{Math.ceil(r.file.size/1024)} Kio · {r.state==='success'?'Importé':r.state==='unattached'?'Enregistré, non joint':r.state==='failed'?'Échec':r.state==='uploading'?(r.stage??'En cours'):valid(r)?'Prêt':'À corriger'}</small>{r.error&&<small>{r.error}</small>}</span>{r.state==='success'&&<CheckCircle2 size={16}/>}</button>{r.state!=='success'&&!r.document&&<button type="button" className="du-remove" aria-label={'Retirer '+r.file.name} disabled={busy} onClick={()=>{translationSeq.current++;setRows(old=>old.filter(x=>x.id!==r.id));if(active===r.id)setActive(rows.find(x=>x.id!==r.id)?.id??0)}}><X size={16}/></button>}</div>)}</div>
 {row&&<div className="du-title"><div className="du-grid"><label className="field">Titre français<input value={row.titleFr} maxLength={180} disabled={busy||!!row.document||row.state==='success'||row.state==='failed'} onChange={e=>edit(row.id,'fr',e.target.value)}/></label><label className="field">Titre anglais<input value={row.titleEn} maxLength={180} disabled={busy||!!row.document||row.state==='success'||row.state==='failed'} onChange={e=>edit(row.id,'en',e.target.value)}/></label></div>
 <div className="du-actions"><button type="button" className="dr-btn ghost" disabled={busy||!!row.document||row.state==='success'||row.state==='failed'||!row[fromKey].trim()||row.translation==='working'} onClick={()=>void suggest(true)}><Languages size={16}/>{row.translation==='working'?'Traduction…':'Traduire '+(source==='fr'?'vers EN':'vers FR')}</button><small role="status">{row.translation==='suggested'?'Suggestion à vérifier.':row.translation==='unavailable'?'Traduction indisponible : complétez manuellement.':row.translation==='working'?'Recherche de traduction…':'Les titres restent modifiables.'}</small></div>
 {!pdfFileType(row.file)||row.file.size<5||row.file.size>MAX_UPLOAD?<p role="alert"><AlertCircle size={14}/> PDF invalide ou supérieur à {MAX_UPLOAD_MIB} Mio.</p>:null}</div>}
 <details className="du-privacy"><summary>Traduction et confidentialité</summary><p>Traduction locale en priorité. Selon le navigateur, un modèle local peut être nécessaire.</p><label><input type="checkbox" checked={external} disabled={busy} onChange={e=>{translationSeq.current++;setExternal(e.target.checked);setRows(old=>old.map(r=>({...r,translation:'idle'})))}}/> Autoriser la traduction du titre par le fournisseur IA configuré. Aucun PDF n’est envoyé.</label><p>Si aucune traduction n’est disponible, saisissez le deuxième titre manuellement.</p></details>
 {missing.length>0&&<div className="du-actions"><button type="button" className="dr-btn ghost" disabled={busy} onClick={useOriginalTitles}>Conserver le titre original pour les {missing.length} traduction(s) manquante(s)</button><small>Le titre sera identique dans les deux langues, sans prétendre être traduit.</small></div>}
 <div className="du-progress"><div><strong>Lot confirmé en stockage</strong><span>{confirmedPercent} %</span></div><progress aria-label="Octets des PDF confirmés en stockage" max={totalBytes||1} value={confirmedBytes}/><small>{confirmed.length} / {rows.length} fichier(s) confirmé(s) · {(confirmedBytes/1048576).toFixed(1)} / {(totalBytes/1048576).toFixed(1)} Mio. Le pourcentage avance après confirmation serveur, pas pendant l’envoi.</small>{busy&&<small>Le fichier en cours reste en transfert ou en validation jusqu’à confirmation.</small>}</div>
 <p role="status">{rows.filter(r=>r.state==='success').length} / {rows.length} PDF importé(s) · {ready.length} prêt(s) · {pending.length-ready.length} à corriger</p>
 <div className="du-actions"><button type="button" className="dr-btn" disabled={busy||!hydrated||!batch.length||batch.some(r=>!valid(r))} onClick={()=>void upload()}>{busy?'Importation…':rows.some(r=>r.state==='unattached')?'Réessayer le rattachement':compact?(pending.length>1?'Importer et joindre le lot ('+pending.length+')':'Importer et joindre'):ready.length>1?'Importer le lot ('+ready.length+')':pending.length>ready.length?'Importer le PDF prêt':'Importer en brouillon'}</button>{busy&&!cancelRef&&pending.length>1&&<button type="button" className="dr-btn ghost" onClick={()=>{cancel.current=true}}>Arrêter après le fichier</button>}{pending.some(r=>!valid(r))&&<small>{compact?'Complétez les deux titres et vérifiez chaque fichier avant import.':'Les fichiers valides peuvent être importés maintenant. Corrigez les autres ensuite.'}</small>}</div></>}
 {rows.some(r=>r.state==='unattached')&&<p role="alert">Le PDF existe dans la bibliothèque. Ne le réimportez pas.</p>}{notice&&<p role="status">{notice}</p>}{refreshError&&<p role="alert">Import confirmé, mais liste non actualisée. Actualisez la bibliothèque sans réimporter.</p>}{rows.some(r=>r.state==='failed')&&<p role="alert">Certains fichiers ont échoué. Les fichiers déjà importés ne seront pas renvoyés. Les titres et la catégorie des tentatives en échec sont conservés pour éviter les doublons. Réessayez avant de sélectionner un nouveau lot.</p>}
 </section>
}
