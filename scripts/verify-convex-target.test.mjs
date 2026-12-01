import test from 'node:test'
import assert from 'node:assert/strict'
import {verifyConvexTarget,verifyPreviewTarget} from './convex-release-target.mjs'
const valid={VITE_CONVEX_URL:'https://example-123.convex.cloud',VITE_CONVEX_SITE_URL:'https://example-123.convex.site',ADC_RESOLVED_CONVEX_URL:'https://example-123.convex.cloud'}
test('production target must match both existing public endpoints',()=>assert.doesNotThrow(()=>verifyConvexTarget(valid)))
test('different target fails closed',()=>assert.throws(()=>verifyConvexTarget({...valid,ADC_RESOLVED_CONVEX_URL:'https://other-456.convex.cloud'}),/target mismatch/))
test('wrong site fails closed',()=>assert.throws(()=>verifyConvexTarget({...valid,VITE_CONVEX_SITE_URL:'https://other-456.convex.site'}),/HTTP site/))
test('missing endpoint fails closed',()=>assert.throws(()=>verifyConvexTarget({...valid,VITE_CONVEX_URL:undefined})))
test('custom or non-HTTPS target is not silently accepted',()=>{assert.throws(()=>verifyConvexTarget({...valid,VITE_CONVEX_URL:'http://example-123.convex.cloud'}));assert.throws(()=>verifyConvexTarget({...valid,VITE_CONVEX_URL:'https://example.com',ADC_RESOLVED_CONVEX_URL:'https://example.com'}))})

const staging={ADC_ISOLATED_STAGING:'true',ADC_PRODUCTION_CONVEX_URL:valid.VITE_CONVEX_URL,VITE_CONVEX_URL:'https://staging-456.convex.cloud',VITE_CONVEX_SITE_URL:'https://staging-456.convex.site',ADC_AUTH_ENABLED:'true'}
test('ordinary disabled preview remains buildable',()=>assert.doesNotThrow(()=>verifyPreviewTarget({ADC_AUTH_ENABLED:'false',VITE_CONVEX_URL:valid.VITE_CONVEX_URL})))
test('live preview requires explicit isolated staging opt-in',()=>{for(const key of ['ADC_AUTH_ENABLED','VITE_ADC_AUTH_ENABLED','ADC_UPLOAD_ENABLED','ADC_STAGING_ADMIN_UI','ADC_STAGING_CMS','ADC_MANUAL_SCAN_ALLOWED'])assert.throws(()=>verifyPreviewTarget({[key]:'true'}),/explicit isolated/ )})
test('isolated staging accepts only matching nonproduction endpoints',()=>assert.doesNotThrow(()=>verifyPreviewTarget(staging)))
test('same production endpoint is denied even if written with a trailing slash',()=>assert.throws(()=>verifyPreviewTarget({...staging,VITE_CONVEX_URL:valid.VITE_CONVEX_URL+'/'}),/differ from production/))
test('missing production reference or mismatched HTTP endpoint fails closed',()=>{assert.throws(()=>verifyPreviewTarget({...staging,ADC_PRODUCTION_CONVEX_URL:undefined}),/Missing/);assert.throws(()=>verifyPreviewTarget({...staging,VITE_CONVEX_SITE_URL:valid.VITE_CONVEX_SITE_URL}),/HTTP site/)})
test('isolated staging cannot receive a deploy key',()=>assert.throws(()=>verifyPreviewTarget({...staging,CONVEX_DEPLOY_KEY:'synthetic-key'}),/deploy key/))
test('malformed or custom origins are rejected',()=>{for(const url of ['http://staging-456.convex.cloud','https://staging-456.convex.cloud/path','https://staging.example.com'])assert.throws(()=>verifyPreviewTarget({...staging,VITE_CONVEX_URL:url}))})
