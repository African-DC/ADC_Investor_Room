import {describe,it,expect} from 'vitest'
import {resolveConvexOrigins} from '../src/lib/convex-origins'
const cloud='https://example-123.convex.cloud',site='https://example-123.convex.site'
const config={VITE_CONVEX_URL:cloud,VITE_CONVEX_SITE_URL:site,VERCEL_ENV:'production'}
describe('runtime Convex origin pairing',()=>{
 it('normalizes a matching native HTTPS deployment',()=>expect(resolveConvexOrigins({...config,VITE_CONVEX_SITE_URL:site+'/'})).toEqual({convexUrl:cloud,convexSiteUrl:site}))
 it('rejects mismatched deployments and third-party origins',()=>{for(const url of ['https://another-456.convex.site','https://example-123.convex.site.attacker.test','https://attacker.test','https://example-123.convex.cloud'])expect(resolveConvexOrigins({...config,VITE_CONVEX_SITE_URL:url})).toBeNull()})
 it('rejects missing or malformed configuration without throwing',()=>{for(const url of [undefined,'','not-a-url','https://['])expect(resolveConvexOrigins({...config,VITE_CONVEX_URL:url})).toBeNull()})
 it('rejects non-HTTPS, embedded credentials, URL components and nondefault ports',()=>{for(const url of [site.replace('https:','http:'),'https://user:pass@example-123.convex.site',site+'/api',site+'?query=1',site+'#fragment',site+':444'])expect(resolveConvexOrigins({...config,VITE_CONVEX_SITE_URL:url})).toBeNull()})
 it('rejects custom cloud endpoints even with a native HTTP site',()=>expect(resolveConvexOrigins({...config,VITE_CONVEX_URL:'https://example.test'})).toBeNull())
 it('allows the native local adjacent ports only outside hosted or production runtime',()=>{const local={VITE_CONVEX_URL:'http://127.0.0.1:3210',VITE_CONVEX_SITE_URL:'http://127.0.0.1:3211',NODE_ENV:'development'};expect(resolveConvexOrigins(local)).toEqual({convexUrl:local.VITE_CONVEX_URL,convexSiteUrl:local.VITE_CONVEX_SITE_URL});expect(resolveConvexOrigins({...local,VERCEL_ENV:'preview'})).toBeNull();expect(resolveConvexOrigins({...local,NODE_ENV:'production'})).toBeNull();expect(resolveConvexOrigins({...local,VITE_CONVEX_SITE_URL:'http://localhost:3211'})).toBeNull();expect(resolveConvexOrigins({...local,VITE_CONVEX_SITE_URL:'http://127.0.0.1:9000'})).toBeNull()})
})
