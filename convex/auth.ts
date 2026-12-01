import { betterAuth } from 'better-auth/minimal'
import { magicLink,emailOTP } from 'better-auth/plugins'
import { createClient } from '@convex-dev/better-auth'
import type { GenericCtx } from '@convex-dev/better-auth'
import { convex } from '@convex-dev/better-auth/plugins'
import { components } from './_generated/api'
import type { QueryCtx,MutationCtx } from './_generated/server'
import type { DataModel } from './_generated/dataModel'
import authConfig from './auth.config'
import { magicLinkEmail,unifiedLoginEmail } from './lib/emailTemplate'
import {emailChallengeLink,loginDestination} from '../src/features/access/emailChallenge'
export const authComponent=createClient<DataModel>(components.betterAuth)
/** Server-only check for session-bound credentials consumed without a browser JWT. */
export async function hasLiveVerifiedSession(ctx:QueryCtx|MutationCtx,userId:string,sessionId:string){
 const session=await ctx.runQuery(components.betterAuth.adapter.findOne,{model:'session',where:[{field:'_id',value:sessionId}]})
 if(!session||session.userId!==userId||typeof session.expiresAt!=='number'||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now())return false
 const user=await authComponent.getAnyUserById(ctx,userId)
 return user?.emailVerified===true
}
function required(name:string){const value=process.env[name];if(!value)throw new Error('Authentication configuration missing');return value}
function seconds(name:string,fallback:number,min:number,max:number){const raw=Number(process.env[name]);return Number.isFinite(raw)&&raw>=min&&raw<=max?Math.floor(raw):fallback}
export const createAuth=(ctx:GenericCtx<DataModel>,captureMagicLink?:(email:string,link:string)=>Promise<void>,captureOtp?:(email:string,otp:string)=>Promise<void>)=>{
 const siteUrl=required('SITE_URL')
 return betterAuth({
  baseURL:siteUrl,secret:required('BETTER_AUTH_SECRET'),database:authComponent.adapter(ctx),
  trustedOrigins:[siteUrl],emailAndPassword:{enabled:false},
  rateLimit:{enabled:true,storage:'database',window:60,max:20,customRules:{'/convex/token':{window:60,max:240},'/get-session':{window:60,max:240}}},
  session:{expiresIn:seconds('ADC_SESSION_TTL_SECONDS',86400,3600,604800),updateAge:seconds('ADC_SESSION_REFRESH_SECONDS',300,60,900)},
  plugins:[magicLink({expiresIn:900,storeToken:'hashed',rateLimit:{window:60,max:3},
   sendMagicLink:async({email,url})=>{
    const target=new URL(url,siteUrl)
    if(target.origin!==new URL(siteUrl).origin||target.pathname!=='/api/auth/magic-link/verify')throw new Error('Invalid verification URL')
    const confirm=new URL('/confirm',siteUrl)
    confirm.hash=new URLSearchParams({next:target.pathname+target.search}).toString()
    if(captureMagicLink){await captureMagicLink(email,confirm.toString());return}
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+required('RESEND_API_KEY'),'Content-Type':'application/json'},body:JSON.stringify({from:required('MAIL_FROM'),to:[email],...magicLinkEmail(siteUrl,confirm.toString(),target.searchParams.get('callbackURL')==='/admin')})})
    if(!response.ok)throw new Error('Email service unavailable')
   }
  }),emailOTP({otpLength:6,expiresIn:600,allowedAttempts:5,storeOTP:'hashed',disableSignUp:false,
   sendVerificationOTP:async({email,otp,type},requestCtx)=>{
    if(type!=='sign-in')throw Error('Unsupported OTP purpose')
    if(captureOtp){await captureOtp(email,otp);return}
    const next=loginDestination(requestCtx?.headers?.get('x-adc-login-next')??requestCtx?.request?.headers.get('x-adc-login-next'),'/access')
    let name:string|undefined
    if(next==='/access'||next==='/invite'){try{const raw=requestCtx?.headers?.get('x-adc-login-name')??requestCtx?.request?.headers.get('x-adc-login-name');if(raw&&raw.length<=1440){const value=decodeURIComponent(raw).trim();if(value&&value.length<=120)name=value}}catch{/* optional display name only */}}
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+required('RESEND_API_KEY'),'Content-Type':'application/json'},body:JSON.stringify({from:required('MAIL_FROM'),to:[email],...unifiedLoginEmail(siteUrl,emailChallengeLink(siteUrl,email,otp,next,name),otp,next==='/admin')}),signal:AbortSignal.timeout(10000)})
    if(!response.ok)throw Error('Email service unavailable')
   }
  }),convex({authConfig})]
 })
}
