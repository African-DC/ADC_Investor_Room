import {useRef,useState} from 'react'
import {UploadCloud,CheckCircle2,AlertCircle,FileText,Trash2,RefreshCw} from 'lucide-react'
import {pdfCategories,validUpload} from '../documents/uploadRules'
import {BATCH_LIMIT,fileError,fileTitle,totalReady,verifyPdf,type UploadItem} from '../documents/batchUpload'

const categoryNames:Record<string,string>={company:'Entreprise',products:'Produits',investment:'Investissement',finance:'Finances',traction:'Traction',team:'Équipe',technology:'Technologie',legal:'Juridique',compliance:'Conformité',other:'Autre'}
export function DocumentUpload({roomId,onUploaded}:{roomId:string;onUploaded:()=>Promise<void>}){
 const [category,setCategory]=useState('finance'),[items,setItems]=useState<UploadItem[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const control=useRef<HTMLInputElement>(null),abort=useRef<AbortController|null>(null)
 const count=items.filter(x=>x.state==='uploaded').length,ready=totalReady(items)
 function add(files:FileList|File[]|null){
  if(!files||busy)return
  const selection=Array.from(files)
  if(selection.length+items.length>BATCH_LIMIT){setMessage('12 fichiers maximum par lot. Retirez des fichiers avant de recommencer.');return}
  setItems(prev=>[...prev,...selection.map((file,index)=>({id:crypto.randomUUID()+'-'+index,file,title:fileTitle(file.name),state:'queued' as const,error:fileError(file)??undefined}))])
  setMessage('')
  if(control.current)control.current.value=''
 }
 const update=(id:string,patch:Partial<UploadItem>)=>setItems(prev=>prev.map(item=>item.id===id?{...item,...patch}:item))
 async function submit(){
  if(busy||!ready)return
  setBusy(true);setMessage('')
  let succeeded=0,failed=0
  const controller=new AbortController();abort.current=controller
  try{
   for(const item of items.filter(x=>x.state!=='uploaded')){
    if(controller.signal.aborted)break
    const error=fileError(item.file)
    if(error||!validUpload({titleFr:item.title,titleEn:item.title,category,sizeBytes:item.file.size})||!await verifyPdf(item.file)){
     update(item.id,{state:'failed',error:error??'Fichier PDF ou titre invalide.'});failed++;continue
    }
    update(item.id,{state:'uploading',error:undefined})
    try{
     const form=new FormData();form.append('file',item.file);form.append('titleFr',item.title.trim());form.append('titleEn',item.title.trim());form.append('category',category)
     const result=await fetch('/api/documents/upload?roomId='+encodeURIComponent(roomId),{method:'POST',body:form,credentials:'same-origin',cache:'no-store',signal:controller.signal})
     if(result.status!==201||!(await result.json()).ok)throw Error('not confirmed')
     update(item.id,{state:'uploaded'});succeeded++
    }catch{
     update(item.id,{state:'failed',error:controller.signal.aborted?'Importation annulée.':'Enregistrement non confirmé. Vérifiez la connexion avant de réessayer.'});failed++
     if(controller.signal.aborted)break
    }
   }
   let refreshFailed=false
   if(succeeded){try{await onUploaded()}catch{refreshFailed=true}}
   if(refreshFailed)setMessage('Documents enregistrés, mais actualisation indisponible. Rechargez la bibliothèque.')
   else if(!succeeded)setMessage('Aucune importation confirmée.')
   else if(failed)setMessage(succeeded+' document(s) enregistré(s) ; '+failed+' en échec. Les fichiers confirmés ne seront pas renvoyés.')
   else setMessage(succeeded+' document(s) enregistré(s) en brouillon. Vérification et validation nécessaires avant publication.')
  }finally{abort.current=null;setBusy(false)}
 }
 return <section className="du-batch">
  <div className="du-intro"><UploadCloud size={24}/><div><h2>Importer des documents</h2><p>Plusieurs PDF à la fois, jusqu’à {BATCH_LIMIT} documents par lot et 3 Mio chacun. Les fichiers restent privés jusqu’au contrôle de sécurité et à la validation.</p></div></div>
  <label className="field">Catégorie commune au lot<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>{pdfCategories.map(k=><option key={k} value={k}>{categoryNames[k]??k}</option>)}</select></label>
  <div className="du-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files)}}>
   <UploadCloud size={28}/><strong>Sélectionner ou déposer les PDF</strong><p>Vous pourrez modifier chaque titre avant l’importation.</p>
   <input aria-label="Sélectionner les documents PDF" ref={control} type="file" accept="application/pdf,.pdf" multiple disabled={busy||items.length>=BATCH_LIMIT} onChange={e=>add(e.target.files)}/>
  </div>
  {items.length>0&&<div className="du-list" aria-label="Fichiers sélectionnés">{items.map(item=><div className="du-file" key={item.id}>
   <FileText size={19}/><div className="du-file-content"><small title={item.file.name}>{item.file.name}</small><label>Titre du document<input aria-label={'Titre : '+item.file.name} value={item.title} maxLength={180} disabled={busy||item.state==='uploaded'} onChange={e=>update(item.id,{title:e.target.value})}/></label>
   <span className={item.state==='failed'?'du-failed':item.state==='uploaded'?'du-ok':''} role="status">{item.state==='uploaded'?'Enregistré':item.state==='uploading'?'Importation…':item.error??(item.state==='failed'?'Échec — réessayer':'Prêt · '+Math.ceil(item.file.size/1024)+' Kio')}</span></div>
   {!busy&&item.state!=='uploaded'&&<button type="button" aria-label={'Retirer '+item.file.name} className="du-remove" onClick={()=>setItems(prev=>prev.filter(x=>x.id!==item.id))}><Trash2 size={16}/></button>}
   {item.state==='uploaded'?<CheckCircle2 color="#32804d" size={18}/>:item.state==='failed'?<AlertCircle color="#a93b29" size={18}/>:null}
  </div>)}</div>}
  <div className="du-actions"><button type="button" className="dr-btn" disabled={busy||!ready} onClick={()=>void submit()}>{busy?<RefreshCw size={16}/>:<UploadCloud size={16}/>} {busy?'Importation en cours…':'Importer '+ready+' fichier(s) en brouillon'}</button>{busy?<button type="button" className="dr-btn ghost" onClick={()=>abort.current?.abort()}>Annuler l’envoi</button>:items.length>0?<button type="button" className="dr-btn ghost" onClick={()=>{setItems([]);setMessage('')}}>Vider la sélection</button>:null}</div>
  {message&&<p role="status" className="du-status">{message}</p>}{count>0&&<p className="am-help">{count} document(s) confirmé(s) dans ce lot. Les fichiers importés ne sont pas renvoyés lors d’un nouvel essai.</p>}
 </section>
}
