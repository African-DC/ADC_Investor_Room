import {useEffect,useRef,useState,type ReactNode} from 'react'
import type {AccessApplicant} from './DocumentAccess'
export type ApplicantPage={items:AccessApplicant[];cursor:string|null;done:boolean}
export type ApplicantPageLoader=(input:{cursor:string|null;search?:string})=>Promise<ApplicantPage>
export function ApplicantDirectory({initial,truncated,loadPage,busy,children}:{initial:AccessApplicant[];truncated:boolean;loadPage?:ApplicantPageLoader;busy:boolean;children:(items:AccessApplicant[],pageKey:string,pending:boolean)=>ReactNode}){
 const [draft,setDraft]=useState(''),[search,setSearch]=useState(''),[cursors,setCursors]=useState<(string|null)[]>([null]),[attempt,setAttempt]=useState(0)
 const cursor=cursors[cursors.length-1]
 const remote=!!loadPage&&(truncated||!!search||cursor!==null)
 const loader=useRef(loadPage)
 useEffect(()=>{loader.current=loadPage},[loadPage])
 const [result,setResult]=useState<{revision:typeof initial;search:string;cursor:string|null;attempt:number;page:ApplicantPage|null}|null>(null)
 useEffect(()=>{
  if(!remote||!loader.current)return
  let live=true
  const key={revision:initial,search,cursor,attempt}
  void loader.current({cursor,search:search||undefined}).then(page=>{if(live)setResult({...key,page})}).catch(()=>{if(live)setResult({...key,page:null})})
  return()=>{live=false}
 },[remote,initial,search,cursor,attempt])
 const current=result&&result.revision===initial&&result.search===search&&result.cursor===cursor&&result.attempt===attempt?result:null
 const page=remote?current?.page:undefined
 const pageKey=JSON.stringify([search,cursor])
 const pending=remote&&!current
 return <>
 {truncated&&<section className="am-card" aria-label="Annuaire paginé">
  <p>Les investisseurs sont chargés par lots de 25. Changer de lot réinitialise la sélection en cours. Les groupes incomplets ne peuvent pas recevoir de droits en une seule action.</p>
  {loadPage?<><form className="am-row" onSubmit={e=>{e.preventDefault();setSearch(draft.trim());setCursors([null]);setAttempt(n=>n+1)}}><input className="am-search" type="search" aria-label="Rechercher dans tout l’annuaire" value={draft} maxLength={180} onChange={e=>setDraft(e.target.value)}/><button className="dr-btn" disabled={busy||pending}>Rechercher</button><button className="dr-btn ghost" type="button" disabled={busy||pending} onClick={()=>{setDraft('');setSearch('');setCursors([null]);setAttempt(n=>n+1)}}>Réinitialiser</button></form>
  <div className="am-row"><button className="dr-btn ghost" disabled={busy||pending||cursors.length===1} onClick={()=>setCursors(c=>c.slice(0,-1))}>Lot précédent</button><span role="status">Lot {cursors.length}{page?' · '+page.items.length+' investisseur(s)':''}</span><button className="dr-btn ghost" disabled={busy||!page?.cursor||page.done||page.cursor===cursor} onClick={()=>{if(page?.cursor)setCursors(c=>[...c,page.cursor])}}>Lot suivant</button></div>
  {page&&!page.items.length&&!page.done&&<p>Aucun résultat dans ce lot. Continuez la recherche.</p>}</>:<p role="alert">L’annuaire complet est indisponible. Seul le premier lot est affiché.</p>}
 </section>}
 {pending?<p role="status">Vérification du lot d’investisseurs…</p>:remote&&!page?<p role="alert">Annuaire indisponible. <button className="dr-btn" onClick={()=>setAttempt(n=>n+1)}>Réessayer</button></p>:null}
 {children(remote?page?.items??[]:initial,pageKey,remote&&!page)}
 </>
}
