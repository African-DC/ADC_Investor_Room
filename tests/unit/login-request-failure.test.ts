import {describe,it,expect} from 'vitest'
import {loginRequestFailure} from '../../src/features/access/loginRequestFailure'
describe('login request failures',()=>{
 it('distinguishes throttling and forbidden from other failures',()=>{expect(loginRequestFailure(429,null)).toEqual({state:'rate-limited',seconds:60});expect(loginRequestFailure(403,null)).toEqual({state:'forbidden',seconds:0});expect(loginRequestFailure(500,null)).toEqual({state:'error',seconds:0})})
 it('honors retry-after seconds and dates',()=>{expect(loginRequestFailure(429,'17').seconds).toBe(17);expect(loginRequestFailure(429,'Thu, 01 Jan 1970 00:01:00 GMT',30000).seconds).toBe(30);expect(loginRequestFailure(429,'bad').seconds).toBe(60)})
})
