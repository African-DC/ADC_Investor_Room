import { useState } from 'react'
import { UserPlus,ShieldCheck,Trash2,Mail,Clock,Settings2,Search,LockKeyhole,CheckCircle2 } from 'lucide-react'
import { confirm } from '@ui-sdk/react/alert-dialog'
import type { AdminCommand } from './contracts'
type Member={id:string;name:string;email:string;capabilities:string[];revoked:boolean;self:boolean}
export type Invite={id:string;email:string;capabilities:string[];createdAt:number;expiresAt:number;status:string}
export const CAP_LABELS:Record<string,[string,string]>={'content:edit':['Rédiger les pages','Contenu'],'content:review':['Valider et publier','Contenu'],'access:manage':['Gérer accès et équipe','Accès'],'investors:read':['Voir les investisseurs','Accès'],'crm:read':['Consulter le CRM','CRM'],'crm:edit':['Modifier le CRM','CRM'],'qa:read':['Lire les questions','Questions'],'qa:reply':['Répondre aux questions','Questions'],'finance:edit':['Saisir les indicateurs','Finances'],'finance:review':['Valider les indicateurs','Finances'],'analytics:read':['Statistiques','Données'],'technical:read':['Rapports techniques','Données']}
const PRESETS:{label:string;caps:string[]}[]=[{label:'Rédacteur',caps:['content:edit','investors:read','qa:read','crm:read']},{label:'Relecteur',caps:['content:review','investors:read','qa:read','qa:reply','finance:review']},{label:'Administrateur complet',caps:Object.keys(CAP_LABELS)}]
const statusLabel:Record<string,[string,string]>={pending:['En attente','b-scheduled'],accepted:['Acceptée','b-active'],expired:['Expirée','b-expired'],revoked:['Révoquée','b-expired']}
const fmt=(n:number)=>new Intl.DateTimeFormat('fr',{dateStyle:'medium'}).format(n)
export function TeamPanel({roomId,members,invites,myCaps,busy,run}:{roomId:string;members:Member[];invites:Invite[];myCaps:string[];busy:boolean;run:(c:AdminCommand,onSuccess?:()=>void)=>Promise<void>}){
 const [email,setEmail]=useState(''),[caps,setCaps]=useState<string[]>(()=>PRESETS[0].caps.filter(c=>myCaps.includes(c))),[edit,setEdit]=useState<string|null>(null),[editCaps,setEditCaps]=useState<string[]>([])
 const [search,setSearch]=useState(''),[baseline,setBaseline]=useState<string[]>([]),[saveError,setSaveError]=useState(false),[saving,setSaving]=useState(false)
 const selected=members.find(m=>m.id===edit)
 const changed=editCaps.length!==baseline.length||editCaps.some(c=>!baseline.includes(c))
 const conflict=!!selected&&(selected.capabilities.length!==baseline.length||selected.capabilities.some(c=>!baseline.includes(c)))
 const saveBlocked=busy||saving||conflict||!editCaps.length
 const filtered=members.filter(m=>!search.trim()||[m.name,m.email].some(v=>v.toLowerCase().includes(search.trim().toLowerCase()))||m.id===edit)
 async function saveMember(){
  if(!selected||selected.self||selected.revoked||busy||saving||conflict||!editCaps.length)return
  setSaving(true);setSaveError(false);let confirmed=false
  try{await run({kind:'teamSetCaps',roomId,membershipId:selected.id,capabilities:editCaps,expectedCapabilities:baseline},()=>{confirmed=true;setEdit(null)})}catch{/* Keep the form open on transport failure. */}finally{setSaving(false);if(!confirmed)setSaveError(true)}
 }

 const valid=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())&&caps.length>0&&caps.every(c=>myCaps.includes(c))
 return <div className="am-grid wide tm-layout">
  <section className="am-card tm-invite"><h3><UserPlus size={18}/>Inviter un administrateur</h3>
   <label className="tm-field">Adresse e-mail<input className="am-search" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nom@entreprise.com" autoComplete="email"/></label>
   <div className="am-chips">{PRESETS.map(p=><button key={p.label} type="button" onClick={()=>setCaps(p.caps.filter(c=>myCaps.includes(c)))}>{p.label}</button>)}</div>
   <Caps value={caps} onChange={setCaps} myCaps={myCaps} busy={busy}/>
   <button className="dr-btn" disabled={busy||!valid} onClick={()=>void run({kind:'teamInvite',roomId,email:email.trim(),capabilities:caps},()=>setEmail(''))}><Mail size={15}/>Créer l’invitation</button>
   <p className="am-help">Les liens de partage investisseurs sont dans Accès &amp; invitations → Liens, et non dans cette liste.</p><p className="am-help">L’invitation est valable 14 jours et ne fonctionne que pour cette adresse. Le premier e-mail contient un lien et un code de connexion valables 10 minutes, renouvelables ensuite. La personne devra ensuite activer sa double authentification. Pour publier, il faut toujours deux administrateurs différents.</p></section>
  <section className="am-card tm-members"><h3><ShieldCheck size={18}/>Équipe ({members.filter(m=>!m.revoked).length})</h3>
   <p className="am-help">Modifiez les permissions d’un membre existant sans nouvelle invitation. Les droits que vous ne détenez pas restent inchangés.</p>
   {!myCaps.includes('content:edit')&&<p className="tm-warning" role="status">Vous ne détenez pas le droit « Rédiger les pages ». Seul un administrateur habilité qui possède ce droit peut l’attribuer.</p>}
   <label className="tm-field"><span><Search size={14}/> Rechercher un membre</span><input className="am-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nom ou adresse e-mail"/></label>
   <ul className="tm-list">{filtered.map(m=><li key={m.id} className={m.revoked?'is-revoked':''}>
    <div className="tm-person"><span className="dr-avatar sm">{m.name.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()}</span><div className="tm-identity"><strong>{m.name}{m.self&&<em> (vous)</em>}</strong><small>{m.email}</small></div></div>
    <div className="tm-tags">{m.revoked?<span className="am-badge b-revoked">Révoqué</span>:m.capabilities.map(c=><span key={c} className="tm-tag">{CAP_LABELS[c]?.[0]??c}</span>)}</div>
    {!m.self&&!m.revoked&&edit!==m.id&&<div className="tm-actions"><button className="dr-btn ghost" disabled={busy||saving||edit!==null} onClick={()=>{setEdit(m.id);setBaseline([...m.capabilities]);setEditCaps([...m.capabilities]);setSaveError(false)}}><Settings2 size={16}/>Modifier les permissions</button><button className="be-x" aria-label={'Révoquer '+m.name} disabled={busy||saving} onClick={async()=>{if(await confirm({title:'Révoquer '+m.name+' ?',description:'Ses accès d’administration et ses sessions MFA sont retirés immédiatement.',cancelLabel:'Annuler',confirmLabel:'Révoquer'}))void run({kind:'teamRevoke',roomId,membershipId:m.id})}}><Trash2 size={15}/></button></div>}
    {m.self&&<p className="am-help">Vos droits doivent être modifiés par un autre administrateur habilité.</p>}
    {edit===m.id&&<div className="tm-edit"><h4>Permissions de {m.name||m.email}</h4><p className="tm-edit-summary" role="status">{editCaps.length} sur {Object.keys(CAP_LABELS).length} droits sélectionnés · {changed?'Modifications à enregistrer':'Droits identiques à la dernière version chargée'}</p><Caps value={editCaps} onChange={setEditCaps} myCaps={myCaps} busy={busy||saving||conflict}/>
     {conflict&&<p role="alert" className="tm-warning">Les droits ont changé. Annulez puis ouvrez de nouveau le formulaire.</p>}
     {saveError&&!conflict&&<p role="alert" className="tm-warning">Enregistrement non confirmé. Vos choix sont conservés.</p>}
     <div className="tm-save-area">{busy||saving?<p className="tm-edit-summary" role="status">{saving?'Enregistrement en cours…':'Une autre action est en cours. Réessayez dès sa fin.'}</p>:!editCaps.length?<p className="tm-warning" role="status">Sélectionnez au moins un droit. Pour retirer entièrement l’accès, utilisez Révoquer.</p>:null}<div className="tm-save-actions"><button className="dr-btn" disabled={saveBlocked} onClick={()=>void saveMember()}><CheckCircle2 size={16}/>{saving?'Enregistrement…':'Enregistrer les permissions'}</button><button className="dr-btn ghost" disabled={saving||busy} onClick={()=>{setEdit(null);setSaveError(false)}}>Annuler</button></div></div>
    </div>}
   </li>)}</ul>{!filtered.length&&<p className="am-help">Aucun membre trouvé.</p>}
   <h3 className="tm-sub"><Clock size={16}/>Invitations ({invites.length})</h3>{invites.length>0?<div className="tm-invitations">{invites.map(i=><article key={i.id} className="tm-invitation"><div className="tm-invitation-copy"><b>{i.email}</b><small>Créée le {fmt(i.createdAt)} · expire le {fmt(i.expiresAt)}</small></div><div className="tm-invitation-actions"><span className={'am-badge '+(statusLabel[i.status]?.[1]??'')}>{statusLabel[i.status]?.[0]??i.status}</span>{i.status==='pending'&&<button className="be-x" aria-label="Annuler l’invitation" disabled={busy} onClick={()=>void run({kind:'teamRevokeInvite',roomId,inviteId:i.id})}><Trash2 size={14}/></button>}</div></article>)}</div>:<p className="am-help">Aucune invitation administrative enregistrée.</p>}
  </section>
 </div>
}

function Caps({value,onChange,myCaps,busy=false}:{value:string[];onChange:(v:string[])=>void;myCaps:string[];busy?:boolean}){
 const groups=[...new Set(Object.values(CAP_LABELS).map(([,group])=>group))]
 return <div className="tm-caps">{groups.map(group=><fieldset className="tm-cap-group" key={group}><legend>{group}</legend>{Object.entries(CAP_LABELS).filter(([,labels])=>labels[1]===group).map(([k,[label]])=>{
 const locked=!myCaps.includes(k)
 return <label key={k} className={'am-target'+(value.includes(k)?' is-on':'')+(locked?' tm-off':'')}><input type="checkbox" disabled={busy||locked} checked={value.includes(k)} onChange={()=>onChange(value.includes(k)?value.filter(x=>x!==k):[...value,k])}/><span className="tm-cap-copy"><span>{label}</span>{locked&&<small><LockKeyhole size={12} aria-hidden="true"/>Droit non délégable · {value.includes(k)?'conservé':'non attribué'}</small>}</span></label>
 })}</fieldset>)}</div>
}
