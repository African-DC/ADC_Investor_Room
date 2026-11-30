import {useEffect,useRef,useState} from 'react'
import {Bell} from 'lucide-react'
type Notice={id:string;sectionId:string;versionId:string;kind:'review'|'changes'|'approved'|'published';title:string;number:number;createdAt:number;read:boolean}
type NoticeResult={items:Notice[];limited:boolean}
export type NoticeTransport={load:()=>Promise<NoticeResult>;markRead:(id:string,createdAt:number)=>Promise<{ok:boolean}>;subscribe?:(onResult:(r:NoticeResult|null)=>void)=>()=>void}
const labels:Record<Notice['kind'],string>={review:'Relecture demandée',changes:'Corrections demandées',approved:'Page approuvée',published:'Page publiée'}
export function EditorialNotifications({transport,disabled,refreshKey,openPage}:{transport:NoticeTransport;disabled:boolean;refreshKey:unknown;openPage:(id:string)=>Promise<void>}){
 const [open,setOpen]=useState(false),[result,setResult]=useState<NoticeResult|null>(null),[error,setError]=useState(false),[loading,setLoading]=useState(true),[pending,setPending]=useState<string|null>(null),[retry,setRetry]=useState(0)
 const ref=useRef(transport);ref.current=transport
 const subscription=transport.subscribe
 useEffect(()=>{
  if(!subscription)return
  setLoading(true);setResult(null);setError(false)
  return subscription(value=>{setResult(value);setError(!value);setLoading(false)})
 },[subscription])
 useEffect(()=>{
  if(subscription)return
  let alive=true;setLoading(true);setError(false)
  void ref.current.load().then(value=>{if(alive)setResult(value)}).catch(()=>{if(alive){setError(true);setResult(null)}}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[subscription,refreshKey,retry])
 async function action(notice:Notice,navigate:boolean){
  if(pending)return
  setPending(notice.id);setError(false)
  try{
   if(navigate){if(disabled)throw Error('Unavailable');await openPage(notice.sectionId)}
   if(!notice.read){const response=await ref.current.markRead(notice.id,notice.createdAt);if(!response.ok)throw Error('Unavailable');setResult(old=>old?{...old,items:old.items.map(n=>n.id===notice.id&&n.createdAt===notice.createdAt?{...n,read:true}:n)}:null)}
  }catch{setError(true)}finally{setPending(null)}
 }
 const unread=result?.items.filter(n=>!n.read).length
 return <section className="pw-notifications" aria-label="Notifications éditoriales"><button type="button" className="dr-btn ghost" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Bell size={16}/>Notifications{unread!==undefined&&unread>0&&<span className="pw-notice-count">{unread}</span>}</button>
 {open&&<div className="pw-notification-panel"><header><h3>Notifications éditoriales</h3><button type="button" className="be-add" disabled={loading||!!pending} onClick={async()=>{if(!subscription){setRetry(n=>n+1);return}setLoading(true);setError(false);try{setResult(await ref.current.load())}catch{setError(true);setResult(null)}finally{setLoading(false)}}}>Actualiser</button></header>
 {loading&&<p role="status">Chargement…</p>}{error&&<p role="alert">Notifications indisponibles ou action non confirmée. Actualisez pour vérifier.</p>}
 {!loading&&!error&&result?.items.length===0&&<p role="status">Aucune notification active.</p>}
 {result?.items.map(n=><div key={n.id} className="pw-notification-row"><div><strong>{labels[n.kind]}{!n.read?' · Non lue':''}</strong><p>{n.title} · v{n.number}</p><small>{new Date(n.createdAt).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC</small></div><div><button className="be-add" type="button" disabled={disabled||!!pending} onClick={()=>void action(n,true)}>Ouvrir la page</button>{!n.read&&<button className="be-add" type="button" disabled={!!pending} onClick={()=>void action(n,false)}>Marquer comme lue</button>}</div></div>)}
 {result?.limited&&<p>Fenêtre limitée aux 50 événements personnels les plus récents.</p>}{disabled&&<p>Enregistrez ou quittez la saisie en cours avant d’ouvrir une autre page.</p>}</div>}
 </section>
}
