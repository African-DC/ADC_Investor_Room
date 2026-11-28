import { createFileRoute } from '@tanstack/react-router'
import { useEffect,useRef,useState } from 'react'
import { ArrowLeft, ArrowRight, ShieldCheck, ShieldAlert } from 'lucide-react'
import { verifiedLink } from '../features/access/confirm'
import {readEmailChallenge} from '../features/access/emailChallenge'
import {authClient} from '../lib/auth-client'
import { JourneyFrame } from '../features/onboarding/JourneyFrame'
import type { Lang } from '../features/onboarding/JourneyFrame'
export const Route=createFileRoute('/confirm')({component:Confirm,headers:()=>({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}),head:()=>({meta:[{name:'referrer',content:'no-referrer'},{title:'Confirmer l’accès · ADC Investor Room'}]})})
const copy={
 fr:{kicker:'VOTRE ACCÈS',adminKicker:'ÉQUIPE ADC · ACCÈS RÉSERVÉ',adminBody:'Pour votre sécurité, confirmez que c’est bien vous qui demandez l’accès à l’administration de la Data Room d’African Digit Consulting. Une vérification en deux étapes suivra.',title:'Une dernière étape.',body:'Pour votre sécurité, confirmez que c’est bien vous qui demandez l’accès à l’espace investisseur d’African Digit Consulting.',cta:'Confirmer mon accès',going:'Ouverture sécurisée…',why:'Ce bouton protège votre lien contre les vérifications automatiques des messageries.',badTitle:'Lien invalide ou expiré.',badBody:'Il a peut-être expiré ou a déjà été utilisé. Demandez un nouvel e-mail de connexion.',again:'Demander un nouveau lien',back:'Retour à l’accueil'},
 en:{kicker:'YOUR ACCESS',adminKicker:'ADC TEAM · RESTRICTED ACCESS',adminBody:'For your security, confirm that you are the one requesting access to the African Digit Consulting data room administration. Two-step verification will follow.',title:'One last step.',body:'For your security, confirm that you are the one requesting access to the African Digit Consulting investor space.',cta:'Confirm my access',going:'Opening securely…',why:'This button protects your link from automated mailbox scanners.',badTitle:'Invalid or expired link.',badBody:'It may have expired or already been used. Request a new sign-in email.',again:'Request a new link',back:'Back to welcome'}
} as const
function Confirm(){
 const read=useRef(false)
 const [challenge,setChallenge]=useState<ReturnType<typeof readEmailChallenge>>(null),[failed,setFailed]=useState(false)
 const [link,setLink]=useState<string|null>(null),[ready,setReady]=useState(false),[going,setGoing]=useState(false),[lang,setLang]=useState<Lang>('fr')
 useEffect(()=>{
  if(read.current)return
  read.current=true
  try{const raw=new URLSearchParams(location.hash.slice(1)).get('next');setLink(raw?verifiedLink(raw,location.origin):null);setChallenge(readEmailChallenge(location.hash))}finally{history.replaceState(null,'',location.pathname);setReady(true)}
 },[])
 const t=copy[lang]
 const isAdmin=challenge?.next==='/admin'||(!!link&&new URL(link,'https://x.invalid').searchParams.get('callbackURL')==='/admin'),space=isAdmin?'admin' as const:link||challenge?'investor' as const:'neutral' as const
 async function confirmAccess(){if(going)return;setGoing(true);setFailed(false);if(link){location.assign(link);return}if(!challenge)return;try{const result=await authClient.signIn.emailOtp({email:challenge.email,otp:challenge.otp,...(challenge.name?{name:challenge.name}:{})});if(result.error)throw Error('Invalid');location.replace(challenge.next)}catch{setFailed(true);setGoing(false)}}
 if(!ready)return <JourneyFrame space="neutral" lang={lang} setLang={setLang}><div className="frame-loading" aria-busy="true"/></JourneyFrame>
 return <JourneyFrame space={space} lang={lang} setLang={setLang} tone={link||challenge?'default':'alert'}>
  {link||challenge?<>
   <div className="frame-emblem"><ShieldCheck size={30} aria-hidden="true"/></div>
   <p className="journey-kicker">{isAdmin?t.adminKicker:t.kicker}</p><h1>{t.title}</h1><p className="frame-lead">{isAdmin?t.adminBody:t.body}</p>
   <button className="primary journey-primary" disabled={going} onClick={()=>void confirmAccess()}>{going?t.going:t.cta}<ArrowRight size={19}/></button>
   {failed&&<p role="alert" className="frame-status error">{lang==='fr'?'Lien expiré, déjà utilisé ou connexion indisponible. Demandez un nouvel e-mail si nécessaire.':'Link expired, used or connection unavailable. Request a new email if needed.'} <a href={'/connexion?next='+encodeURIComponent(challenge?.next??'/investor')}>{t.again}</a></p>}
   <p className="frame-note">{t.why}</p>
  </>:<>
   <div className="frame-emblem is-alert"><ShieldAlert size={30} aria-hidden="true"/></div>
   <h1 role="alert">{t.badTitle}</h1><p className="frame-lead">{t.badBody}</p>
   <a className="primary journey-primary" href="/">{t.again}<ArrowRight size={19}/></a>
  </>}
  <a className="secondary journey-link frame-back" href="/"><ArrowLeft size={15}/>{t.back}</a>
 </JourneyFrame>
}
