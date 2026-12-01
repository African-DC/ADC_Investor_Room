/** Validate both Convex origins before constructing a credential-bearing server bridge.
 * ADC hosted deployments use paired native Convex endpoints. Custom origins require a
 * separate reviewed configuration; local HTTP is restricted to non-hosted loopback.
 */
export function resolveConvexOrigins(env:{VITE_CONVEX_URL?:string;VITE_CONVEX_SITE_URL?:string;VERCEL_ENV?:string;NODE_ENV?:string}):{convexUrl:string;convexSiteUrl:string}|null{
 try{
  if(!env.VITE_CONVEX_URL||!env.VITE_CONVEX_SITE_URL)return null
  const cloud=new URL(env.VITE_CONVEX_URL),site=new URL(env.VITE_CONVEX_SITE_URL)
  if([cloud,site].some(u=>u.username||u.password||u.pathname!=='/'||u.search||u.hash))return null
  const hosted=cloud.protocol==='https:'&&site.protocol==='https:'&&!cloud.port&&!site.port&&/^[a-z0-9-]+\.convex\.cloud$/.test(cloud.hostname)&&site.hostname===cloud.hostname.slice(0,-'.convex.cloud'.length)+'.convex.site'
  const local=!env.VERCEL_ENV&&env.NODE_ENV!=='production'&&cloud.protocol==='http:'&&site.protocol==='http:'&&['localhost','127.0.0.1'].includes(cloud.hostname)&&cloud.hostname===site.hostname&&!!cloud.port&&!!site.port&&Number(site.port)===Number(cloud.port)+1
  return hosted||local?{convexUrl:cloud.origin,convexSiteUrl:site.origin}:null
 }catch{return null}
}
