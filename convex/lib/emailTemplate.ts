// Branded, bilingual transactional email. Inline styles only (email clients). No tracking pixels.
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export function magicLinkEmail(siteUrl:string,link:string,admin=false){
 const k=admin?'ADMINISTRATION ADC':'ESPACE PRIVÉ · INVESTISSEURS',fr=admin?'Confirmez votre adresse pour accéder à l’administration de la Data Room d’African Digit Consulting. Une vérification en deux étapes vous sera demandée.':'Confirmez votre adresse pour entrer dans l’espace investisseurs d’African Digit Consulting.',en=admin?'Confirm your email to access the African Digit Consulting data room administration. Two-step verification will follow.':'Confirm your email to enter the African Digit Consulting investor space.'
 const logo=new URL('/adc-logo-mark.png',siteUrl).toString(),href=esc(link)
 const html=`<!doctype html><html lang="fr"><body style="margin:0;background:#fbf7f2;font-family:Helvetica,Arial,sans-serif;color:#1a0f06">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf7f2;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #ece4da;border-radius:20px;overflow:hidden">
<tr><td style="height:6px;background:#e8590c;background:linear-gradient(90deg,#e8590c,#c2410c 60%,#1a5d3a)"></td></tr>
<tr><td align="center" style="padding:36px 32px 8px"><img src="${logo}" width="120" height="120" alt="African Digit Consulting" style="display:block;border:0"></td></tr>
<tr><td style="padding:8px 36px 0;text-align:center">
<p style="margin:0 0 10px;font-size:11px;letter-spacing:3px;font-weight:700;color:#c2410c">${k}</p>
<h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:30px;line-height:1.15;color:#1a0f06">Votre accès vous attend.</h1>
<p style="margin:0 0 26px;font-size:15px;line-height:1.6;color:#6b5d50">${fr} Ce lien est personnel et valable <strong>15 minutes</strong>.</p>
<a href="${href}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:15px 30px;border-radius:12px">Confirmer mon accès &rarr;</a>
<p style="margin:26px 0 0;font-size:13px;line-height:1.6;color:#6b5d50"><em>Your access is waiting.</em> ${en} This personal link is valid for 15 minutes.</p>
</td></tr>
<tr><td style="padding:26px 36px 32px;text-align:center"><p style="margin:0;font-size:12px;line-height:1.6;color:#8a7b6d">Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail. / If you did not request this, ignore this email.</p></td></tr>
</table>
<p style="margin:18px 0 0;font-size:11px;color:#8a7b6d">African Digit Consulting · Investor Room · Confidentiel</p>
</td></tr></table></body></html>`
 const text=`ADC Investor Room\n\nConfirmez votre accès (lien valable 15 minutes) :\n${link}\n\nConfirm your access (valid for 15 minutes):\n${link}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.`
 return {subject:'ADC Investor Room — Votre accès vous attend / Your access is waiting',html,text}
}
/** Generic branded transactional email (bilingual blocks supplied by caller). */
export function transactionalEmail(siteUrl:string,o:{kicker:string;title:string;lead:string;cta?:{label:string;path:string};secondaryCta?:{label:string;path:string};note?:string;en?:string}){
 const logo=new URL('/adc-logo-mark.png',siteUrl).toString(),href=o.cta?esc(new URL(o.cta.path,siteUrl).toString()):''
 const html=`<!doctype html><html lang="fr"><body style="margin:0;background:#fbf7f2;font-family:Helvetica,Arial,sans-serif;color:#1a0f06">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf7f2;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #ece4da;border-radius:20px;overflow:hidden">
<tr><td style="height:6px;background:#e8590c;background:linear-gradient(90deg,#e8590c,#c2410c 60%,#1a5d3a)"></td></tr>
<tr><td align="center" style="padding:30px 32px 6px"><img src="${logo}" width="96" height="96" alt="African Digit Consulting" style="display:block;border:0"></td></tr>
<tr><td style="padding:6px 36px 0;text-align:center">
<p style="margin:0 0 10px;font-size:11px;letter-spacing:3px;font-weight:700;color:#c2410c">${esc(o.kicker)}</p>
<h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:28px;line-height:1.2;color:#1a0f06">${esc(o.title)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#6b5d50">${esc(o.lead)}</p>
${o.cta?`<a href="${href}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 28px;border-radius:12px">${esc(o.cta.label)} &rarr;</a>`:''}
${o.secondaryCta?`<p style="margin:20px 0 0;font-size:13px"><a href="${esc(new URL(o.secondaryCta.path,siteUrl).toString())}">${esc(o.secondaryCta.label)}</a></p>`:''}
${o.en?`<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#6b5d50"><em>${esc(o.en)}</em></p>`:''}
</td></tr>
<tr><td style="padding:24px 36px 30px;text-align:center"><p style="margin:0;font-size:12px;line-height:1.6;color:#8a7b6d">${esc(o.note??'Message automatique de la Data Room d’African Digit Consulting. Contenu confidentiel.')}</p></td></tr>
</table></td></tr></table></body></html>`
 const text=[o.kicker,'',o.title,'',o.lead,o.cta?'\n'+o.cta.label+' : '+new URL(o.cta.path,siteUrl).toString():'',o.secondaryCta?'\n'+o.secondaryCta.label+' : '+new URL(o.secondaryCta.path,siteUrl).toString():'',o.en?'\n'+o.en:'','',o.note??''].join('\n')
 return {html,text}
}

export function otpEmail(siteUrl:string,otp:string){
 if(!/^\d{6}$/.test(otp))throw Error('Invalid code')
 return {subject:'ADC Investor Room — Code de connexion / Sign-in code',...transactionalEmail(siteUrl,{kicker:'CONNEXION ADC · SIGN IN',title:'Votre code de connexion',lead:'Code : '+otp+' — valable 10 minutes, à usage unique. Ne le communiquez à personne.',en:'Your sign-in code is '+otp+'. Valid for 10 minutes, single use. Never share it.',note:'Si vous n’avez pas demandé ce code, ignorez cet e-mail. / If you did not request this code, ignore this email.'})}
}

export function adminInvitationEmail(siteUrl:string,link:string,expires:string){
 return {subject:'Invitation — Administration de la Data Room ADC',...transactionalEmail(siteUrl,{kicker:'ADMINISTRATION ADC',title:'Vous êtes invité à administrer la Data Room.',lead:'Votre lien de connexion personnel est valable 15 minutes. Confirmez votre accès puis configurez ou validez votre Authenticator. Votre invitation reste valable jusqu’au '+expires+'.',cta:{label:'Confirmer mon accès administrateur',path:link},secondaryCta:{label:'Lien expiré ? Demander un nouveau code ou lien',path:'/connexion?next=%2Fadmin'},note:'Ne transférez pas ce lien personnel. Si vous n’attendiez pas cette invitation, ignorez cet e-mail.'})}
}

// Email-safe layout: table structure, inline styles, system font fallback.
// The CTA and manual code redeem the same Better Auth email OTP.
export function unifiedLoginEmail(siteUrl:string,link:string,otp:string,admin=false,invitationExpires?:string){
 if(!/^\d{6}$/.test(otp))throw Error('Invalid code')
 const logo=esc(new URL('/adc-logo-mark.png',siteUrl).toString()),href=esc(link)
 const kicker=admin?'ADMINISTRATION ADC':'ESPACE INVESTISSEURS',title=invitationExpires?'Votre invitation ADC.':'Votre accès sécurisé.',lead=invitationExpires?'Vous êtes invité à rejoindre l’administration de la Data Room.':'Connectez-vous à la Data Room d’African Digit Consulting.'
 const fallback=new URL('/connexion?next='+encodeURIComponent(admin?'/admin':'/investor'),siteUrl).toString()
 const html=`<!doctype html><html lang="fr"><body style="margin:0;background:#f6f1e9;color:#1d160e;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f1e9"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border:1px solid #e7ddd0;border-radius:20px;overflow:hidden"><tr><td style="height:5px;background:#c2410c"></td></tr><tr><td align="center" style="padding:24px 20px 8px"><img src="${logo}" width="92" alt="African Digit Consulting" style="display:block;border:0;width:92px;height:auto"></td></tr><tr><td align="center" style="padding:10px 24px 28px"><p style="margin:0 0 12px;font-size:11px;font-weight:bold;letter-spacing:2px;color:#a83d13">${kicker} · ACCÈS PRIVÉ</p><h1 style="font-size:30px;line-height:1.2;margin:0 0 14px">${title}</h1><p style="font-size:15px;line-height:1.65;color:#65584d;margin:0 0 24px">${lead} Choisissez simplement l’une des deux possibilités.</p><table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr><td align="center" bgcolor="#b83e0b" style="border-radius:12px"><a href="${href}" style="display:block;padding:17px 20px;color:#fff;text-decoration:none;font-size:16px;font-weight:bold">Me connecter en toute sécurité &rarr;</a></td></tr></table><p style="margin:22px 0;color:#76695e;font-size:12px">OU SAISISSEZ CE CODE</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="background:#faf3eb;border:1px solid #ebd9c7;border-radius:12px;padding:22px 8px"><strong style="font-size:32px;letter-spacing:8px;font-family:Arial,Helvetica,sans-serif;white-space:nowrap;color:#1d160e">${otp}</strong></td></tr></table><p style="font-size:13px;line-height:1.6;color:#65584d;margin:18px 0 0">Lien et code valables 10 minutes, à usage unique. Utilisez l’un ou l’autre, pas les deux.</p>${admin?'<p style="font-size:13px;line-height:1.6;color:#65584d">Votre Authenticator sera ensuite requis.</p>':''}${invitationExpires?'<p style="font-size:13px;color:#65584d">Invitation valable jusqu’au '+esc(invitationExpires)+'.</p><p style="font-size:13px"><a href="'+esc(fallback)+'" style="color:#a83d13">Saisir mon code ou demander un nouvel e-mail</a></p>':''}<p style="font-size:12px;line-height:1.5;color:#786d62;margin:22px 0 0">Sign in with the button or the six-digit code. Both expire in 10 minutes. ${admin?'Authenticator verification follows.':''}</p></td></tr><tr><td align="center" style="border-top:1px solid #ece4da;padding:20px 24px;background:#fcfaf7"><p style="margin:0;font-size:12px;line-height:1.6;color:#786d62">Ne partagez jamais ce code ou ce lien. Si vous n’avez pas demandé cet accès, ignorez cet e-mail.</p></td></tr></table><p style="font-size:11px;color:#786d62;margin:18px 0">African Digit Consulting · Investor Room · Confidentiel</p></td></tr></table></body></html>`
 const text=[kicker,title,lead,'Me connecter : '+link,'Code : '+otp,'Valables 10 minutes, à usage unique. Utilisez l’un ou l’autre.',admin?'Votre Authenticator sera ensuite requis.':'',invitationExpires?'Invitation valable jusqu’au '+invitationExpires+'. Nouveau code : '+fallback:'','Ne partagez jamais le code ou le lien.','Sign in with the link or code (10 minutes).'].filter(Boolean).join('\n\n')
 return {subject:invitationExpires?'Invitation — Administration de la Data Room ADC':'ADC Investor Room — Votre accès sécurisé',html,text}
}
