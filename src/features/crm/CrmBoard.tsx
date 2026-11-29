import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUpRight,CalendarClock,CheckCircle2,Clock3,Columns3,Contact2,List,MessageSquare,RefreshCw,ShieldCheck,UserRound,Users,X} from 'lucide-react'
import {SearchField} from '../../components/ui/SearchField'
import {stages,stageLabels,validFollowup,followupStatus} from './model'
import type {Stage} from './model'
import type {AdminCommand} from '../admin/contracts'
import './crm.css'

export type Contact={id:string;name:string;email:string;organization:string;stage:Stage;nextAction:string;dueDate:string|null;owner:string;revision:number}
export type HistoryEvent={id:string;kind:string;text:string;at:number;own:boolean}
type Props={roomId:string;contacts:Contact[];canEdit:boolean;busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>;history:(id:string)=>Promise<HistoryEvent[]|null>}
const ownerLabel=(owner:string)=>owner==='self'?'Vous':owner==='other'?'Équipe ADC':'Non attribué'
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(n=>n[0]?.toUpperCase()).join('')||'I'
const formatDate=(date:string)=>new Date(date+'T00:00:00Z').toLocaleDateString('fr-FR',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr')
const urgent=(c:Contact,today:string)=>['overdue','today'].includes(followupStatus(c.dueDate,today))
const activeStage=(s:Stage)=>s!=='closed'&&s!=='declined'
function StageTag({stage}:{stage:Stage}){return <span className="crm-stage" data-stage={stage}><i/>{stageLabels[stage]}</span>}
function Deadline({contact:c,today}:{contact:Contact;today:string}){
 const status=followupStatus(c.dueDate,today)
 return <span className="crm-deadline" data-status={status}><CalendarClock size={15} aria-hidden="true"/>{status==='overdue'?'En retard · ':status==='today'?'Aujourd’hui · ':''}{c.dueDate?formatDate(c.dueDate):'Sans échéance'}</span>
}
function Identity({contact:c}:{contact:Contact}){return <span className="crm-identity"><span className="crm-avatar" aria-hidden="true">{initials(c.name)}</span><span><strong>{c.name}</strong><small>{c.organization||'Organisation non renseignée'}</small><small>{c.email}</small></span></span>}
function ContactDetail({contact:c,roomId,canEdit,busy,run,history,onClose,today}:Omit<Props,'contacts'>&{contact:Contact;onClose:()=>void;today:string}){
 const dialog=useRef<HTMLDialogElement>(null)
 const [stage,setStage]=useState(c.stage),[action,setAction]=useState(c.nextAction),[date,setDate]=useState(c.dueDate??''),[assign,setAssign]=useState(false),[note,setNote]=useState('')
 const [events,setEvents]=useState<HistoryEvent[]|null>(null),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0)
 const historyRef=useRef(history)
 useEffect(()=>{historyRef.current=history},[history])
 useEffect(()=>{const d=dialog.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close()}},[])
 useEffect(()=>{setStage(c.stage);setAction(c.nextAction);setDate(c.dueDate??'');setAssign(false)},[c.stage,c.nextAction,c.dueDate,c.revision])
 useEffect(()=>{let alive=true;setLoading(true);setEvents(null);historyRef.current(c.id).then(rows=>{if(alive)setEvents(rows)}).catch(()=>{if(alive)setEvents(null)}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[c.id,c.revision,refresh])
 return <dialog ref={dialog} className="crm-dialog" aria-labelledby="crm-detail-title" onCancel={e=>{e.preventDefault();onClose()}}>
  <header className="crm-detail-header"><div><span className="crm-kicker">FICHE INVESTISSEUR</span><h2 id="crm-detail-title">{c.name}</h2><p>{c.organization||'Organisation non renseignée'}</p></div><button type="button" className="crm-icon-btn" aria-label="Fermer la fiche" onClick={onClose}><X size={21}/></button></header>
  <div className="crm-detail-body">
   <div className="crm-detail-meta"><StageTag stage={c.stage}/><Deadline contact={c} today={today}/><span><UserRound size={15}/> {ownerLabel(c.owner)}</span><a href={'mailto:'+c.email}>{c.email}</a></div>
   <section className="crm-detail-section"><h3><CalendarClock size={18}/> Suivi commercial</h3>
   {canEdit?<form className="crm-form" onSubmit={e=>{e.preventDefault();void run({kind:'crmUpdate',roomId,profileId:c.id,stage,nextAction:action,dueDate:date||undefined,assignToMe:assign,expectedRevision:c.revision},()=>{setAssign(false);setRefresh(n=>n+1)})}}>
    <label>Étape<select value={stage} onChange={e=>setStage(e.target.value as Stage)}>{stages.map(s=><option key={s} value={s}>{stageLabels[s]}</option>)}</select></label>
    <label>Prochaine action<textarea rows={3} maxLength={500} value={action} onChange={e=>setAction(e.target.value)} placeholder="Ex. organiser un rendez-vous de suivi"/><small>{action.length}/500</small></label>
    <label>Échéance (UTC)<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="crm-check"><input type="checkbox" checked={assign} onChange={e=>setAssign(e.target.checked)}/>M’attribuer ce contact</label>
    {!validFollowup(action,date||undefined)&&<p className="crm-form-error">Une échéance valide nécessite une prochaine action.</p>}
    <button type="submit" className="crm-btn crm-primary" disabled={busy||!validFollowup(action,date||undefined)}><CheckCircle2 size={17}/> Enregistrer le suivi</button>
   </form>:<p>{c.nextAction||'Aucune action prévue.'}</p>}</section>
   <section className="crm-detail-section"><h3><MessageSquare size={18}/> Notes et historique</h3><p className="crm-muted">Échanges internes · 50 derniers événements</p>
   {canEdit&&<form className="crm-form" onSubmit={e=>{e.preventDefault();void run({kind:'crmNote',roomId,profileId:c.id,text:note},()=>{setNote('');setRefresh(n=>n+1)})}}><label>Note interne<textarea required rows={3} maxLength={4000} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ajouter un compte rendu, une décision ou un point à suivre…"/></label><button type="submit" className="crm-btn" disabled={busy||!note.trim()}>Ajouter la note</button></form>}
   <button type="button" className="crm-btn crm-quiet" onClick={()=>setRefresh(n=>n+1)} disabled={loading}><RefreshCw size={15}/> Actualiser l’historique</button>
   {loading?<p role="status">Chargement…</p>:events===null?<p role="alert">Historique indisponible.</p>:events.length?<ol className="crm-timeline">{events.map(e=><li key={e.id}><span className="crm-event-icon">{e.kind==='note'?<MessageSquare size={14}/>:<Clock3 size={14}/>}</span><div><strong>{e.kind==='note'?'Note interne':'Évolution du suivi'} · {e.own?'Vous':'Équipe ADC'}</strong><small>{new Date(e.at).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC</small><p>{e.text}</p></div></li>)}</ol>:<p className="crm-muted">Aucun événement pour ce contact.</p>}
   </section>
  </div>
 </dialog>
}
export function CrmBoard(props:Props){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState<Stage|'all'>('all'),[selected,setSelected]=useState(''),[dueOnly,setDueOnly]=useState(false),[mineOnly,setMineOnly]=useState(false),[page,setPage]=useState(0),[view,setView]=useState<'list'|'board'>('list')
 const today=new Date().toISOString().slice(0,10)
 const counts=Object.fromEntries(stages.map(s=>[s,props.contacts.filter(c=>c.stage===s).length])) as Record<Stage,number>
 const overdue=props.contacts.filter(c=>followupStatus(c.dueDate,today)==='overdue').length
 const due=props.contacts.filter(c=>urgent(c,today)).length
 const activeCount=props.contacts.filter(c=>activeStage(c.stage)).length
 const visible=props.contacts.filter(c=>(filter==='all'||c.stage===filter)&&(!dueOnly||urgent(c,today))&&(!mineOnly||c.owner==='self')&&[c.name,c.email,c.organization,c.nextAction].some(s=>normalize(s).includes(normalize(search.trim())))).sort((a,b)=>(a.dueDate??'9999').localeCompare(b.dueDate??'9999')||a.name.localeCompare(b.name,'fr'))
 const active=props.contacts.find(c=>c.id===selected),offset=Math.min(page,Math.max(0,Math.ceil(visible.length/15)-1))*15
 const reset=()=>{setSearch('');setFilter('all');setDueOnly(false);setMineOnly(false);setPage(0)}
 return <div className="crm-workspace">
  <header className="crm-hero"><div><span className="crm-kicker"><span className="crm-dot"/> RELATIONS INVESTISSEURS</span><h2>Pipeline investisseurs</h2><p>Suivez les échanges, les opportunités et les prochaines actions de votre salle.</p></div><span className="crm-private"><ShieldCheck size={16}/> Espace interne ADC</span></header>
  <div className="crm-metrics">
   <button className="crm-metric" type="button" onClick={reset}><span className="crm-metric-icon"><Users size={19}/></span><span>Contacts</span><strong>{props.contacts.length}</strong><small>Tous les investisseurs</small></button>
   <div className="crm-metric"><span className="crm-metric-icon"><Contact2 size={19}/></span><span>Pipeline actif</span><strong>{activeCount}</strong><small>Hors clôturés et non retenus</small></div>
   <button className="crm-metric" type="button" aria-pressed={dueOnly} onClick={()=>{setDueOnly(v=>!v);setPage(0)}}><span className="crm-metric-icon crm-warm"><CalendarClock size={19}/></span><span>Relances à traiter</span><strong>{due}</strong><small>{overdue} en retard</small></button>
   <button className="crm-metric" type="button" aria-pressed={filter==='committed'} onClick={()=>{setFilter(v=>v==='committed'?'all':'committed');setPage(0)}}><span className="crm-metric-icon crm-green"><CheckCircle2 size={19}/></span><span>Engagements déclarés</span><strong>{counts.committed}</strong><small>Étape commerciale</small></button>
  </div>
  <section className="crm-panel" aria-label="Gestion des contacts">
   <div className="crm-panel-head"><div><h3>Répertoire des investisseurs</h3><p aria-live="polite">{visible.length} contact{visible.length!==1?'s':''} sur {props.contacts.length}</p></div><div className="crm-view-toggle" role="group" aria-label="Mode d’affichage"><button type="button" aria-pressed={view==='list'} onClick={()=>setView('list')}><List size={17}/> Liste</button><button type="button" aria-pressed={view==='board'} onClick={()=>setView('board')}><Columns3 size={17}/> Kanban</button></div></div>
   <div className="crm-toolbar"><SearchField label="Rechercher un contact" value={search} onChange={v=>{setSearch(v);setPage(0)}}/><select aria-label="Filtrer par étape" value={filter} onChange={e=>{setFilter(e.target.value as Stage|'all');setPage(0)}}><option value="all">Toutes les étapes</option>{stages.map(s=><option key={s} value={s}>{stageLabels[s]} ({counts[s]})</option>)}</select><button type="button" className="crm-btn" aria-pressed={dueOnly} onClick={()=>{setDueOnly(v=>!v);setPage(0)}}><CalendarClock size={16}/> À relancer</button><button type="button" className="crm-btn" aria-pressed={mineOnly} onClick={()=>{setMineOnly(v=>!v);setPage(0)}}><UserRound size={16}/> Mes contacts</button>{(search||filter!=='all'||dueOnly||mineOnly)&&<button type="button" className="crm-btn crm-quiet" onClick={reset}><X size={15}/> Réinitialiser</button>}</div>
   <div className="crm-stage-summary" aria-label="Répartition par étape">{stages.map(s=><button type="button" key={s} aria-pressed={filter===s} onClick={()=>{setFilter(f=>f===s?'all':s);setPage(0)}}><StageTag stage={s}/><b>{counts[s]}</b></button>)}</div>
   {!visible.length?<div className="crm-empty"><span><Users size={27}/></span><h3>{props.contacts.length?'Aucun résultat':'Aucun investisseur dans cette salle'}</h3><p>{props.contacts.length?'Modifiez la recherche ou les filtres pour retrouver vos contacts.':'Les contacts apparaîtront ici après leur rattachement à cette salle.'}</p>{props.contacts.length>0&&<button type="button" className="crm-btn" onClick={reset}>Effacer les filtres</button>}</div>:view==='list'?<>
    <div className="crm-list" role="list"><div className="crm-list-head" aria-hidden="true"><span>Investisseur</span><span>Étape</span><span>Prochaine action</span><span>Responsable</span><span/></div>{visible.slice(offset,offset+15).map(c=><article role="listitem" className="crm-contact-row" key={c.id}><Identity contact={c}/><StageTag stage={c.stage}/><div className="crm-action-cell"><span>{c.nextAction||'Aucune action prévue'}</span><Deadline contact={c} today={today}/></div><span className="crm-owner"><UserRound size={15}/>{ownerLabel(c.owner)}</span><button type="button" className="crm-icon-btn crm-open" aria-label={'Ouvrir la fiche de '+c.name} onClick={()=>setSelected(c.id)}><span>Ouvrir</span><ArrowUpRight size={18}/></button></article>)}</div>
    <footer className="crm-pagination"><span>{offset+1}–{Math.min(offset+15,visible.length)} sur {visible.length}</span><div><button type="button" className="crm-btn" disabled={offset===0} onClick={()=>setPage(Math.max(0,offset/15-1))}><ArrowLeft size={15}/> Précédent</button><button type="button" className="crm-btn" disabled={offset+15>=visible.length} onClick={()=>setPage(offset/15+1)}>Suivant <ArrowRight size={15}/></button></div></footer>
   </>:<div className="crm-board" tabIndex={0} role="region" aria-label="Tableau Kanban, défilement horizontal">{stages.filter(s=>filter==='all'||s===filter).map(s=>{const cards=visible.filter(c=>c.stage===s);return <section key={s} className="crm-column"><header><StageTag stage={s}/><b>{cards.length}</b></header>{cards.map(c=><button type="button" className="crm-kanban-card" key={c.id} onClick={()=>setSelected(c.id)} aria-label={'Ouvrir la fiche de '+c.name}><Identity contact={c}/><span className="crm-kanban-action">{c.nextAction||'Aucune action prévue'}</span><Deadline contact={c} today={today}/><span className="crm-owner"><UserRound size={14}/>{ownerLabel(c.owner)}</span></button>)}{!cards.length&&<p className="crm-column-empty">Aucun contact</p>}</section>})}</div>}
  </section>
  <p className="crm-security"><ShieldCheck size={15}/> Les étapes commerciales ne donnent aucun droit d’accès à la Data Room. Les notes restent internes.</p>
  {active&&<ContactDetail key={active.id} {...props} contact={active} today={today} onClose={()=>setSelected('')}/>}
 </div>
}
