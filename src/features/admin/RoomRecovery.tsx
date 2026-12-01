import {useRef,useState} from 'react'
import {JourneyFrame} from '../onboarding/JourneyFrame'
type ArchivedRoom={id:string;name:string;epoch:number}
export function RoomRecovery({rooms,restore}:{rooms:ArchivedRoom[];restore:(room:ArchivedRoom)=>Promise<{ok:boolean}>}){
 const [lang,setLang]=useState<'fr'|'en'>('fr'),fr=lang==='fr'
 const [selected,setSelected]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const pending=useRef(false),room=rooms.find(r=>r.id===selected)
 async function submit(){
  if(!room||!confirmed||pending.current)return
  pending.current=true;setBusy(true);setError(false)
  try{
   const result=await restore(room)
   if(!result.ok)throw Error('Unavailable')
   location.replace('/admin?roomId='+encodeURIComponent(room.id))
  }catch{setError(true);pending.current=false;setBusy(false);setConfirmed(false)}
 }
 return <JourneyFrame space="admin" lang={lang} setLang={setLang} compact>
  <h1>{fr?'Restaurer une salle':'Restore a room'}</h1>
  <p className="frame-lead">{fr?'La restauration remet la salle en brouillon. Les contenus restent privés jusqu’à une nouvelle publication. Les anciens liens et tickets ne sont pas réactivés.':'Restoration returns the room to draft. Content stays private until republished. Old links and tickets are not reactivated.'}</p>
  {rooms.length?<form onSubmit={e=>{e.preventDefault();void submit()}} className="journey-form">
   <label>{fr?'Salle archivée':'Archived room'}<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setConfirmed(false);setError(false)}} required>
    <option value="">{fr?'Sélectionner une salle':'Select a room'}</option>
    {rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
   </select></label>
   <label><input type="checkbox" checked={confirmed} disabled={!room||busy} onChange={e=>setConfirmed(e.target.checked)}/>{fr?'Je confirme le retour au brouillon. Les droits non révoqués sont conservés.':'I confirm restoration to draft. Non-revoked permissions are retained.'}</label>
   {error&&<p role="alert" className="frame-status error">{fr?'Restauration non confirmée. Actualisez la liste pour vérifier la salle et votre session.':'Restoration not confirmed. Refresh the list to check the room and your session.'}</p>}
   <button className="primary journey-primary" type="submit" disabled={!room||!confirmed||busy}>{busy?(fr?'Restauration…':'Restoring…'):(fr?'Restaurer en brouillon':'Restore to draft')}</button>
  </form>:<p role="status">{fr?'Aucune salle archivée que vous êtes autorisé à restaurer.':'No archived room you are authorized to restore.'}</p>}
  <button type="button" className="secondary journey-link" disabled={busy} onClick={()=>location.reload()}>{fr?'Actualiser la liste':'Refresh list'}</button>
  <a className="secondary journey-link" href="/admin">{fr?'Retour à l’administration':'Back to administration'}</a>
 </JourneyFrame>
}
