import {useEffect,useState,type ReactNode} from 'react'
import {ConvexReactClient} from 'convex/react'
import {ConvexBetterAuthProvider} from '@convex-dev/better-auth/react'
import {authClient} from './auth-client'
import {createLiveClientLease} from './liveClientLease'

// Each effect owns a fresh client. SSR does not create a socket, React effect
// replay cannot reuse a disposed client, and child subscriptions can clean up
// before the old connection is closed. No client is shared between accounts.
export function LiveConvex({children,url=import.meta.env.VITE_CONVEX_URL}:{children:ReactNode;url?:string}){
 const [lease,setLease]=useState<ReturnType<typeof createLiveClientLease<ConvexReactClient>>|null>(null)
 useEffect(()=>{
  const next=createLiveClientLease(()=>new ConvexReactClient(url,{expectAuth:true}))
  setLease(next)
  return ()=>next.dispose()
 },[url])
 if(!lease||lease.disposed)return <div className="deferred-panel" role="status"><span className="deferred-spinner" aria-hidden="true"/>Connexion sécurisée en cours…</div>
 return <ConvexBetterAuthProvider client={lease.client} authClient={authClient}>{children}</ConvexBetterAuthProvider>
}
export function liveConvexEnabled(){return typeof import.meta.env.VITE_CONVEX_URL==='string'&&/^https:\/\//.test(import.meta.env.VITE_CONVEX_URL)}
