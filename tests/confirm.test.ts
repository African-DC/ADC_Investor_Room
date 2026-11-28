import {it,expect} from 'vitest'
import {verifiedLink} from '../src/features/access/confirm'
const origin='https://investors.example.com'
it('only accepts same origin verification endpoint with token',()=>{
 expect(verifiedLink('/api/auth/magic-link/verify?token=test',origin)).toBe('/api/auth/magic-link/verify?token=test')
 expect(verifiedLink('https://evil.test/api/auth/magic-link/verify?token=test',origin)).toBeNull()
 expect(verifiedLink('/api/auth/magic-link/verify',origin)).toBeNull()
 expect(verifiedLink('/api/auth/magic-link/verify?token=test&callbackURL=https://evil.test',origin)).toBeNull()
 expect(verifiedLink('/admin?token=test',origin)).toBeNull()
})

import {emailChallengeLink,readEmailChallenge} from '../src/features/access/emailChallenge'
it('accepts only whitelisted destinations and valid codes in a fragment',()=>{
 expect(readEmailChallenge(new URL(emailChallengeLink(origin,'test@example.com','123456','/invite')).hash)).toEqual({email:'test@example.com',otp:'123456',next:'/invite'})
 expect(readEmailChallenge('#email=test%40example.com&otp=123456&destination=https%3A%2F%2Fevil.test')).toBeNull()
 expect(readEmailChallenge('#email=test%40example.com&otp=12345&destination=%2Fadmin')).toBeNull()
 expect(readEmailChallenge('#next=bad&email=test%40example.com&otp=123456&destination=%2Fadmin')).toBeNull()
})
