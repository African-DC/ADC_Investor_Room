import {useState,type ChangeEvent,type DragEvent} from 'react'
import {FilePlus2,Files,UploadCloud,CheckCircle2,AlertCircle} from 'lucide-react'
import {MAX_UPLOAD,pdfCategories,validUpload} from '../documents/uploadRules'
type Item={id:string;file:File;state:'waiting'|'uploading'|'done'|'error';message?:string}
const labels:Record<string,string>={company:'Entreprise',products:'Produits',investment:'Investissement',finance:'Finances',traction:'Traction',team:'Équipe',technology:'Technologie',legal:'Juridique',compliance:'Conformité',other:'Autre'}
export function DocumentUpload({roomId,onUploaded}:{roomId:string;onUploaded:()=>Promise<void>}){
 const [items,setItems]=useState<Item[]>([]),[category,setCategory]=useState('finance'),[busy,setBusy]=useState(false),[drag,setDrag]=useState(false),[notice,setNotice]=useState('')
 function append(files:FileList|File[]|null){if(!files||busy)return;setNotice('');setItems(prev=>{const known=new Set(prev.map(x=>x.id)),next=[...prev];for(const file of Array.from(files).slice(0,30)){const id=file.name+':'+file.size+':'+file.lastModified;if(known.has(id))continue;known.add(id);next.push({id,file,state:'waiting'})}return next.slice(0,30)})}
 function inputChange(e:ChangeEvent<HTMLInputElement>){append(e.currentTarget.files);e.currentTarget.value=''}
 function drop(e:DragEvent<HTMLElement>){e.preventDefault();setDrag(false);append(e.dataTransfer.files)}
 function update(id:string,state:Item['state'],message?:string){setItems(prev=>prev.map(item=>item.id===id?{...item,state,message}:item))}
 async function upload(){if(busy)return;const pending=items.filter(item=>item.state!=='done');if(!pending.length)return;setBusy(true);setNotice('')
  let ok=0,failed=0
  for(const item of pending){
   const title=item.file.name.replace(/\.pdf$/i,'').slice(0,180).trim()
   if(!validUpload({titleFr:title,titleEn:title,category,sizeBytes:item.file.size})||(!/\.pdf$/i.test(item.file.name)&&item.file.type!=='application/pdf')){update(item.id,'error','PDF invalide ou supérieur à 3 Mio');failed++;continue}
   update(item.id,'uploading')
   try{const form=new FormData();form.append('file',item.file);form.append('titleFr',title);form.append('titleEn',title);form.append('category',category)
    const response=await fetch('/api/documents/upload?roomId='+encodeURIComponent(roomId),{method:'POST',body:form,credentials:'same-origin',cache:'no-store'})
    if(response.status!==201||!(await response.json() as {ok?:boolean}).ok)throw Error('Upload rejected')
    update(item.id,'done');ok++
   }catch{update(item.id,'error','Importation non confirmée. Réessayez ce document.');failed++}
  }
  setBusy(false)
  if(ok){try{await onUploaded()}catch{setNotice('Documents enregistrés. Actualisez la bibliothèque pour afficher les nouveaux brouillons.')}}
  if(!failed&&ok)setNotice(ok+' document(s) importé(s) en brouillon, en attente de contrôle.')
 }
 const pending=items.some(x=>x.state!=='done')
 return <section className="du-batch" aria-label="Importer des documents">
  <div className="du-batch-intro"><Files size={22}/><div><h3>Importer plusieurs documents PDF</h3><p>Jusqu’à 30 fichiers par lot · 3 Mio par PDF · contrôle requis avant publication</p></div></div>
  <label className={'du-drop'+(drag?' is-drag':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={drop}><UploadCloud size={28}/><strong>Glissez vos PDF ici</strong><span>ou sélectionnez-les depuis votre appareil</span><input aria-label="Choisir des fichiers PDF" type="file" accept=".pdf,application/pdf" multiple onChange={inputChange} disabled={busy}/></label>
  <label className="field">Catégorie des documents<select value={category} onChange={e=>setCategory(e.target.value)} disabled={busy}>{pdfCategories.map(c=><option value={c} key={c}>{labels[c]??c}</option>)}</select></label>
  {items.length>0&&<div className="du-queue"><strong>{items.length} fichier(s) sélectionné(s)</strong><ul>{items.map(item=><li key={item.id}><FilePlus2 size={18}/><div className="du-file"><strong>{item.file.name}</strong><small>{Math.ceil(item.file.size/1024)} Kio · {item.state==='done'?'Brouillon enregistré':item.state==='uploading'?'Importation en cours':item.state==='error'?(item.message??'Erreur'):'En attente'}</small></div>{item.state==='done'?<CheckCircle2 size={18} color="#228454"/>:item.state==='error'?<AlertCircle size={18} color="#ae401f"/>:<button className="dr-btn ghost" type="button" onClick={()=>setItems(prev=>prev.filter(x=>x.id!==item.id))} disabled={busy}>Retirer</button>}</li>)}</ul></div>}
  {notice&&<p role="status" className="du-status">{notice}</p>}
  <div className="du-actions"><button type="button" className="dr-btn" disabled={busy||!pending} onClick={()=>void upload()}>{busy?'Importation en cours…':'Importer les fichiers en brouillon'}</button><button type="button" className="dr-btn ghost" disabled={busy||!items.length} onClick={()=>setItems([])}>Vider la sélection</button></div>
 </section>
}
