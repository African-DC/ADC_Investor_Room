import {describe,it,expect,vi} from 'vitest'
import {requestConvexToken,AuthTokenError,safeAuthFailure} from '../src/lib/auth-token'
const site='https://example-123.convex.site',credentials={cookie:'test-session=fake'}
describe('request-scoped auth token exchange',()=>{
 it('does not contact the backend without credentials',async()=>{const request=vi.fn<typeof fetch>();expect(await requestConvexToken(site,{},request)).toBeUndefined();expect(request).not.toHaveBeenCalled()})
 it('forwards only authentication headers to the configured endpoint',async()=>{const request=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({token:'fake-jwt'})));expect(await requestConvexToken(site,credentials,request)).toBe('fake-jwt');const [url,options]=request.mock.calls[0];expect(String(url)).toBe(site+'/api/auth/convex/token');expect(new Headers(options?.headers).get('cookie')).toBe(credentials.cookie);expect(options?.redirect).toBe('manual');expect(options?.cache).toBe('no-store')})
 it('distinguishes expired session from a temporary failure',async()=>{const request=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:401}));expect(await requestConvexToken(site,credentials,request)).toBeUndefined();expect(request).toHaveBeenCalledTimes(1)})
 it('retries a single transient upstream failure',async()=>{const request=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:503})).mockResolvedValueOnce(new Response(JSON.stringify({token:'fake-jwt'})));expect(await requestConvexToken(site,credentials,request)).toBe('fake-jwt');expect(request).toHaveBeenCalledTimes(2)})
 it('does not retry rate limiting or misreport it as sign-out',async()=>{const request=vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:429}));await expect(requestConvexToken(site,credentials,request)).rejects.toMatchObject({reason:'rate-limit',status:429});expect(request).toHaveBeenCalledTimes(1)})
 it('fails closed on malformed response or redirect',async()=>{for(const response of [new Response('{}'),new Response(null,{status:302,headers:{location:'https://example.com'}})]){await expect(requestConvexToken(site,credentials,vi.fn<typeof fetch>().mockResolvedValue(response))).rejects.toBeInstanceOf(AuthTokenError)}})
 it('never reports raw exception contents in diagnostic data',()=>{expect(safeAuthFailure(new Error('private payload xyz'))).toEqual({kind:'backend-error'});expect(safeAuthFailure(new AuthTokenError('rate-limit',429))).toEqual({kind:'rate-limit',status:429,source:'auth-token'})})
})

it('classifies real Convex HTTP throttling and honors a bounded retry delay without exposing the response',async()=>{const {convexFetch,safeAuthFailure}=await import('../src/lib/auth-token');const request=vi.fn<typeof fetch>().mockResolvedValue(new Response('private response',{status:429,headers:{'retry-after':'90'}}));try{await convexFetch('https://example.convex.cloud/api/query',{},request);throw Error('Expected rate limit')}catch(error){expect(safeAuthFailure(error)).toEqual({kind:'rate-limit',status:429,source:'convex-http',retryAfterSeconds:90})}expect(request).toHaveBeenCalledTimes(1)})

it('does not misclassify a request id containing 429 as a rate limit',()=>{expect(safeAuthFailure(new Error('[Request ID: a429bc] Server Error'))).toEqual({kind:'backend-error'});expect(safeAuthFailure(new Error('HTTP 429 Too Many Requests'))).toEqual({kind:'rate-limit'})})

it('honors Better Auth X-Retry-After and distinguishes the token exchange from Convex RPC',async()=>{const request=vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:429,headers:{'x-retry-after':'47'}}));try{await requestConvexToken(site,credentials,request);throw Error('expected throttling')}catch(error){expect(safeAuthFailure(error)).toEqual({kind:'rate-limit',status:429,source:'auth-token',retryAfterSeconds:47})}expect(request).toHaveBeenCalledTimes(1)})

it('distinguishes missing credentials from upstream 401 without leaking credentials',async()=>{
 const observer=vi.fn(),request=vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:401}))
 expect(await requestConvexToken(site,{},request,observer)).toBeUndefined()
 expect(request).not.toHaveBeenCalled();expect(observer).toHaveBeenLastCalledWith('no-credentials')
 expect(await requestConvexToken(site,credentials,request,observer)).toBeUndefined()
 expect(observer).toHaveBeenLastCalledWith('session-rejected');expect(request).toHaveBeenCalledTimes(1)
})
