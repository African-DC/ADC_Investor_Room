import {useEffect,useRef,useState} from 'react'
import type {DocumentPageLoader,LibraryDocument} from './DocumentsPanel'
import './document-picker.css'
type Filters={search?:string;category?:string;status?:'draft'|'published'|'archived'}
const categories=[['company','Entreprise'],['products','Produits'],['investment','Investissement'],['finance','Finances'],['traction','Traction'],['team','Équipe'],['technology','Technologie'],['legal','Juridique'],['compliance','Conformité'],['other','Autre']]
const statuses={draft:'Brouillon',published:'Publié',archived:'Archivé'}
export function DocumentPicker({loadPage,revision,lang='fr',onPick,disabled=false,purpose}:{purpose?:'finance';loadPage:DocumentPageLoader;revision:unknown;lang?:'fr'|'en';onPick:(doc:LibraryDocument)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[category,setCategory]=useState(''),[status,setStatus]=useState<Filters['status']>()
 const [filters,setFilters]=useState<Filters>({}),[attempt,setAttempt]=useState(0)
 const [nav,setNav]=useState<{revision:unknown;filters:Filters;trail:(string|null)[]}>({revision,filters,trail:[null]})
 const trail=nav.revision===revision&&nav.filters===filters?nav.trail:[null],cursor=trail.at(-1)??null
 const [result,setResult]=useState<{revision:unknown;filters:Filters;cursor:string|null;attempt:number;page:Awaited<ReturnType<DocumentPageLoader>>|null}|null>(null)
 const loader=useRef(loadPage)
 useEffect(()=>{loader.current=loadPage},[loadPage])
 useEffect(()=>{
  if(!open)return
  let alive=true
  const key={revision,filters,cursor,attempt}
  void loader.current({...filters,cursor,...(purpose==='finance'?{purpose,status:'published' as const}:{})}).then(page=>{if(!alive)return;if(!page.done&&(!page.cursor||page.cursor===cursor))throw Error('Invalid continuation');setResult({...key,page})}).catch(()=>{if(alive)setResult({...key,page:null})})
  return()=>{alive=false}
 },[open,revision,filters,cursor,attempt,purpose])
 const current=result&&result.revision===revision&&result.filters===filters&&result.cursor===cursor&&result.attempt===attempt?result:null
 const page=current?.page
 const toggle=()=>{if(!open){setFilters({});setSearch('');setCategory('');setStatus(undefined);setResult(null)}setOpen(v=>!v)}
 const submit=()=>setFilters({search:search.trim()||undefined,category:category||undefined,status})
 return <div className="dpk"><button type="button" className="be-add" disabled={disabled} aria-expanded={open} onClick={toggle}>{open?'Fermer la recherche':'Rechercher dans toute la bibliothèque'}</button>
 {open&&<section className="dpk-panel" aria-label="Sélecteur documentaire">
  <div className="dpk-controls"><label>Titre<input type="search" maxLength={180} value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();submit()}}}/></label><label>Catégorie<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Toutes</option>{categories.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{purpose!=='finance'&&<label>Statut<select value={status??''} onChange={e=>setStatus(e.target.value as Filters['status']||undefined)}><option value="">Tous</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}<button type="button" className="dr-btn" disabled={disabled} onClick={submit}>Rechercher</button></div>
  {!current?<p role="status">Chargement…</p>:!page?<p role="alert">Recherche indisponible. <button type="button" className="be-add" onClick={()=>setAttempt(n=>n+1)}>Réessayer</button></p>:<>
   {page.items.length?<ul className="dpk-results">{page.items.map(d=>{const title=(lang==='en'?d.titleEn:d.titleFr)||d.titleFr;return <li key={d.id}><button type="button" disabled={disabled} aria-label={'Choisir '+title} onClick={()=>{onPick(d);setOpen(false)}}><strong>{title}</strong><small>{statuses[d.status as keyof typeof statuses]??d.status}</small></button></li>})}</ul>:<p role="status">{page.done?'Aucun résultat dans ce dernier lot.':'Aucun résultat dans ce lot.'}</p>}
   <div className="dpk-nav"><span>Lot {trail.length}</span><button type="button" className="be-add" disabled={disabled||trail.length===1} onClick={()=>setNav({revision,filters,trail:trail.slice(0,-1)})}>Précédent</button><button type="button" className="be-add" disabled={disabled||page.done||!page.cursor} onClick={()=>setNav({revision,filters,trail:[...trail,page.cursor]})}>Suivant</button></div>
  </>}
 </section>}</div>
}
