// Compare public endpoint identities without exposing credentials or deployment URLs.
function origin(value){
  if(typeof value!=='string'||!value)throw Error('Missing Convex endpoint configuration')
  const u=new URL(value)
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.port)throw Error('Expected an HTTPS Convex origin')
  return u.origin
}
export function verifyConvexTarget(env){
  const expected=origin(env.VITE_CONVEX_URL),resolved=origin(env.ADC_RESOLVED_CONVEX_URL)
  if(expected!==resolved)throw Error('Production Convex target mismatch: deployment stopped before push')
  const cloud=new URL(expected)
  if(!cloud.hostname.endsWith('.convex.cloud'))throw Error('Custom Convex endpoint requires explicit release review')
  const site=origin(env.VITE_CONVEX_SITE_URL)
  if(site!==expected.replace(/\.convex\.cloud$/,'.convex.site'))throw Error('Convex HTTP site does not match deployment')
}

// Live previews must explicitly identify a separate Convex deployment. This is a
// build-time gate, not proof of the provider's data or secret isolation.
export function verifyPreviewTarget(env){
  const live=Object.entries(env).some(([key,value])=>
    /^(?:VITE_)?ADC_.*(?:_ENABLED|_UI)$/.test(key)&&value==='true') ||
    env.ADC_STAGING_CMS==='true' || env.ADC_MANUAL_SCAN_ALLOWED==='true'
  if(!live&&env.ADC_ISOLATED_STAGING!=='true')return
  if(env.ADC_ISOLATED_STAGING!=='true')throw Error('Live preview requires explicit isolated staging configuration')
  if(env.CONVEX_DEPLOY_KEY)throw Error('Convex deploy key is not allowed in staging preview builds')
  const production=origin(env.ADC_PRODUCTION_CONVEX_URL)
  const staging=origin(env.VITE_CONVEX_URL)
  if(!new URL(production).hostname.endsWith('.convex.cloud')||!new URL(staging).hostname.endsWith('.convex.cloud'))throw Error('Custom Convex endpoint requires explicit release review')
  if(production===staging)throw Error('Preview Convex target must differ from production')
  if(origin(env.VITE_CONVEX_SITE_URL)!==staging.slice(0,-'.convex.cloud'.length)+'.convex.site')throw Error('Preview Convex HTTP site does not match deployment')
}
