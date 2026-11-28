import {createFileRoute} from '@tanstack/react-router'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowRight,Mail,MailCheck,ShieldCheck} from 'lucide-react'
import {authClient} from '../lib/auth-client'
import {JourneyFrame,type Lang} from '../features/onboarding/JourneyFrame'
import {loginDestination} from '../features/access/emailChallenge'
export const Route=createFileRoute('/connexion')({validateSearch:(s:Record<string,unknown>)=>({next:loginDestination(s.next)}),headers:()=>({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}),head:()=>({meta:[{title:'Connexion · ADC Investor Room'}]}),component:SignIn})
function SignIn(){
 const {next}=Route.useSearch(),[lang,setLang]=useState<Lang>('fr'),fr=lang==='fr'
 const [email,setEmail]=useState(''),[otp,setOtp]=useState(''),[state,setState]=useState<'idle'|'sending'|'sent'|'error'|'invalid'>('idle'),[verifying,setVerifying]=useState(false),[codeError,setCodeError]=useState(false),[sentAt,setSentAt]=useState(0),[now,setNow]=useState(0),[ready,setReady]=useState(false),[hasExistingCode,setHasExistingCode]=useState(false)
 const request=useRef(false),verifyLock=useRef(false)
 useEffect(()=>setReady(true),[])
 useEffect(()=>{if(state!=='sent')return;setNow(Date.now());const id=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(id)},[state])
 const space=next==='/admin'?'admin':'investor',remaining=Math.max(0,Math.ceil((sentAt+60000-now)/1000))
 async function submit(e?:FormEvent){e?.preventDefault();if(!ready||request.current||verifyLock.current||state==='sending'||(state==='sent'&&Date.now()-sentAt<60000))return
  const v=email.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)){setState('invalid');return}
  request.current=true;setState('sending');setCodeError(false);setOtp('')
  try{const r=await authClient.emailOtp.sendVerificationOtp({email:v,type:'sign-in'},{headers:{'x-adc-login-next':next}});if(r.error)throw Error('failed');setSentAt(Date.now());setNow(Date.now());setState('sent')}catch{setState('error')}finally{request.current=false}
 }
 async function verify(e:FormEvent){e.preventDefault();if(!ready||verifyLock.current||!/^\d{6}$/.test(otp)||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()))return;verifyLock.current=true;setVerifying(true);setCodeError(false)
  try{const r=await authClient.signIn.emailOtp({email:email.trim().toLowerCase(),otp});if(r.error)throw Error('failed');location.replace(next)}catch{setCodeError(true);setOtp('');setVerifying(false);verifyLock.current=false}
 }
 return <JourneyFrame space={space} lang={lang} setLang={setLang} tone={state==='sent'?'success':'default'}>
  <div className={'frame-emblem'+(state==='sent'?' is-success':'')}>{state==='sent'?<MailCheck size={30}/>:<Mail size={30}/>}</div>
  <p className="journey-kicker">{next==='/admin'?(fr?'Équipe ADC · accès réservé':'ADC team · restricted access'):(fr?'ESPACE PRIVÉ':'PRIVATE SPACE')}</p>
  <h1>{state==='sent'?(fr?'Consultez votre boîte e-mail.':'Check your inbox.'):hasExistingCode?(fr?'Saisissez votre code.':'Enter your code.'):(fr?'Connexion.':'Sign in.')}</h1>
  {state==='sent'?<>
   <p className="frame-lead" role="status">{fr?'Nous avons demandé l’envoi d’un lien et d’un code à six chiffres à':'A sign-in link and six-digit code were requested for'} <b>{email.trim()}</b>.</p>
   <div className="login-two-options"><Mail size={18}/><span>{fr?'Cliquez sur le lien reçu, ou saisissez le code ci-dessous.':'Click the link in your email, or enter the code below.'}</span></div>
   <form className="mfa-form" onSubmit={verify}><label className="field"><span>{fr?'Code reçu par e-mail':'Email verification code'}</span><input className="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))} aria-invalid={codeError} autoFocus placeholder="••••••"/></label>{codeError&&<p role="alert" className="frame-status error">{fr?'Code invalide, expiré ou déjà utilisé. Demandez un nouvel e-mail si nécessaire.':'Invalid, expired or used code. Request a new email if needed.'}</p>}<button className="primary journey-primary" disabled={verifying||otp.length!==6}>{verifying?(fr?'Vérification…':'Checking…'):(fr?'Vérifier mon code':'Verify my code')}<ArrowRight size={19}/></button></form>
   <p className="frame-note">{fr?'Lien et code valables 10 minutes, à usage unique. Vérifiez aussi vos courriers indésirables.':'Link and code valid for 10 minutes, single use. Check spam too.'}</p>
   <button className="secondary journey-link" disabled={verifying||remaining>0} onClick={()=>void submit()}>{remaining>0?(fr?'Renvoyer dans ':'Resend in ')+remaining+' s':fr?'Renvoyer l’e-mail':'Resend email'}</button><button className="secondary journey-link frame-back" disabled={verifying} onClick={()=>{setState('idle');setOtp('');setCodeError(false)}}>{fr?'Utiliser une autre adresse':'Use another email address'}</button>
  </>:hasExistingCode?<>
   <p className="frame-lead">{fr?'Vous avez déjà reçu un e-mail de connexion ou une invitation ? Utilisez son code, sans demander un nouvel envoi.':'Already received a sign-in email or invitation? Use its code without requesting another email.'}</p>
   <form className="mfa-form" onSubmit={verify}><label className="field"><span>{fr?'Adresse e-mail':'Email address'}</span><input className="am-search login-input" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={verifying}/></label><label className="field"><span>{fr?'Code reçu par e-mail':'Email verification code'}</span><input className="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))} aria-invalid={codeError} disabled={verifying} placeholder="••••••"/></label>{codeError&&<p role="alert" className="frame-status error">{fr?'Code invalide, expiré ou déjà utilisé.':'Invalid, expired or used code.'}</p>}<button className="primary journey-primary" disabled={!ready||verifying||otp.length!==6||!email.trim()}>{fr?'Vérifier mon code':'Verify my code'}<ArrowRight size={19}/></button></form>
   <button className="secondary journey-link" disabled={verifying} onClick={()=>{setHasExistingCode(false);setOtp('');setCodeError(false)}}>{fr?'Demander un nouvel e-mail':'Request a new email'}</button>
  </>:<>
   <p className="frame-lead">{fr?'Un seul e-mail, deux possibilités. Recevez un lien sécurisé et un code à six chiffres, sans mot de passe.':'One email, two ways to sign in. Receive a secure link and a six-digit code, no password.'}</p>
   <form className="mfa-form" onSubmit={submit} noValidate><label className="field"><span>{fr?'Adresse e-mail':'Email address'}</span><input className="am-search login-input" type="email" autoComplete="email" inputMode="email" autoFocus disabled={!ready||state==='sending'} value={email} aria-invalid={state==='invalid'} onChange={e=>{setEmail(e.target.value);if(state!=='sending')setState('idle')}} placeholder="nom@entreprise.com"/></label>{state==='invalid'&&<p role="alert" className="frame-status error">{fr?'Saisissez une adresse e-mail valide.':'Enter a valid email address.'}</p>}{state==='error'&&<p role="alert" className="frame-status error">{fr?'Envoi impossible pour le moment. Réessayez dans quelques instants.':'Unable to send right now. Please try again shortly.'}</p>}<button className="primary journey-primary" disabled={!ready||state==='sending'}>{state==='sending'?(fr?'Envoi…':'Sending…'):(fr?'Recevoir mon accès':'Send my access')}<ArrowRight size={19}/></button></form>
   <button className="secondary journey-link" disabled={!ready||state==='sending'} onClick={()=>{setHasExistingCode(true);setState('idle')}}>{fr?'J’ai déjà reçu un code':'I already have a code'}</button>
  </>}
  {next==='/admin'?<div className="login-security-note"><ShieldCheck size={18}/><span>{fr?'Votre Authenticator reste obligatoire après la vérification de votre adresse.':'Your authenticator remains required after email verification.'}</span></div>:state!=='sent'&&<a className="secondary journey-link frame-back" href="/">{fr?'Première visite ? Découvrir ADC':'First visit? Discover ADC'}</a>}
 </JourneyFrame>
}
