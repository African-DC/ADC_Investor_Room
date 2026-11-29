import {useState} from 'react'
import {useConvex,useConvexAuth} from 'convex/react'
import {api} from '../../../convex/_generated/api'
import type {Id} from '../../../convex/_generated/dataModel'
import {inviteTargets,type Preset} from '../access/invitationConfig'
type Room={id:string;name:string;status?:string}
type Item={id:string;title:string}
export function InvestorInvitation({rooms,selectedRoomId,sections,documents}:{rooms:Room[];selectedRoomId:string;sections:Item[];documents:Item[]}){
 const client=useConvex(),auth=useConvexAuth()
 const [email,setEmail]=useState(''),[selected,setSelected]=useState<string[]>([selectedRoomId]),[preset,setPreset]=useState<Preset>('entry'),[days,setDays]=useState(30),[busy,setBusy]=useState(false),[done,setDone]=useState<string[]>([]),[error,setError]=useState('')
 const chosen=rooms.filter(r=>selected.includes(r.id)),invalid=chosen.some(r=>r.id!==selectedRoomId&&preset!=='entry')
 const allowed=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)&&chosen.length>0&&!invalid&&days>0&&days<=365
 async function send(){if(!allowed||busy||!auth.isAuthenticated)return;setBusy(true);setError('');setDone([]);const ok:string[]=[],now=Date.now()
  try{for(const r of chosen){const result=await client.action(api.access.inviteInvestor,{roomId:r.id as Id<'rooms'>,label:'Invitation investisseur',email:email.trim().toLowerCase(),targets:r.id===selectedRoomId?inviteTargets(preset,sections,documents):[{capability:'room:read'}],startsAt:now-1000,expiresAt:now+7*86400000,grantUntil:now+days*86400000});if(result)ok.push(r.name)}setDone(ok)}
  catch{setDone(ok);setError('Envoi non confirmé pour certaines salles. Vérifiez le journal des invitations avant de recommencer.')}finally{setBusy(false)}
 }
 return <section className="am-card investor-invite"><h3>Inviter un investisseur par e-mail</h3><p className="am-help">Sélectionnez ses salles et droits. Une invitation personnelle par salle, sans accès avant vérification de l’adresse.</p>
  <label>Adresse e-mail<input type="email" className="am-search" placeholder="investisseur@fonds.com" value={email} onChange={e=>setEmail(e.target.value)}/></label>
  <p className="am-label">Salles</p><div className="invite-rooms">{rooms.map(r=><label className={'invite-room'+(selected.includes(r.id)?' is-selected':'')} key={r.id}><input type="checkbox" checked={selected.includes(r.id)} onChange={()=>setSelected(prev=>prev.includes(r.id)?prev.filter(x=>x!==r.id):[...prev,r.id])}/>{r.name}</label>)}</div>
  <p className="am-label">Droits</p><div className="invite-options">{(['entry','discovery','diligence','download'] as const).map((p,i)=><button type="button" className={'dr-btn'+(preset===p?'':' ghost')} aria-pressed={preset===p} key={p} onClick={()=>setPreset(p)}>{['Entrée seule','Découverte','Due diligence','Téléchargement'][i]}</button>)}</div>
  {invalid&&<p className="am-help" role="status">Pour plusieurs salles, l’accès est limité à l’entrée. Définissez les documents depuis chaque salle.</p>}
  <label>Durée de l’accès (jours)<input type="number" className="am-search" min={1} max={365} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
  <div className="invite-preview"><b>Résumé</b>{chosen.length} salle(s) · {days} jours · {preset}</div>
  <button className="dr-btn" disabled={!allowed||busy||!auth.isAuthenticated} onClick={()=>void send()}>{busy?'Préparation des invitations…':'Envoyer les invitations'}</button>
  {error&&<p role="alert">{error}</p>}{done.length>0&&<div className="invite-result" role="status"><b>{done.length} invitation(s) créée(s)</b>{done.map(x=><p key={x}>{x} — envoi programmé</p>)}<small>La réception réelle se vérifie dans Notifications e-mail.</small></div>}
 </section>
}