// One email OTP challenge, two interfaces. Never put the credential in a query string or persist it.
export const loginDestinations=['/investor','/admin','/access','/invite'] as const
export type LoginDestination=typeof loginDestinations[number]
export function loginDestination(value:unknown,fallback:LoginDestination='/investor'):LoginDestination{
 return typeof value==='string'&&(loginDestinations as readonly string[]).includes(value)?value as LoginDestination:fallback
}
export function emailChallengeLink(site:string,email:string,otp:string,next:LoginDestination){
 const url=new URL('/confirm',site)
 url.hash=new URLSearchParams({email,otp,destination:loginDestination(next)}).toString()
 return url.toString()
}
export function readEmailChallenge(hash:string){
 const p=new URLSearchParams(hash.replace(/^#/,'')),email=p.get('email')??'',otp=p.get('otp')??'',destination=p.get('destination')
 if(p.has('next')||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{6}$/.test(otp)||!destination||!(loginDestinations as readonly string[]).includes(destination))return null
 return {email,otp,next:loginDestination(destination)}
}
