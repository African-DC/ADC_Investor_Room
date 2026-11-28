import {expect,it} from 'vitest'
import {adminInvitationEmail} from '../convex/lib/emailTemplate'
it('direct invitation has a confirmation link and expiry recovery',()=>{
 const site='https://example.com',link=site+'/confirm#next=%2Fapi%2Fauth%2Fmagic-link%2Fverify%3Ftoken%3Dfixture'
 const result=adminInvitationEmail(site,link,'12 décembre')
 expect(result.html).toContain(link);expect(result.text).toContain(link)
 expect(result.text).toContain('15 minutes');expect(result.text).toContain('/connexion?next=%2Fadmin')
})

import {unifiedLoginEmail} from '../convex/lib/emailTemplate'
import {emailChallengeLink,readEmailChallenge} from '../src/features/access/emailChallenge'
it('one branded email includes the same one-use code in the CTA and plaintext for invitations',()=>{
 const site='https://example.com',link=emailChallengeLink(site,'admin@example.com','012345','/admin'),result=unifiedLoginEmail(site,link,'012345',true,'12 décembre')
 expect(result.html).toContain('012345');expect(result.text).toContain(link);expect(result.text).toContain('Code : 012345');expect(result.text).toContain('10 minutes');expect(result.html).toContain('Authenticator');expect(result.text).toContain('12 décembre');expect(new URL(link).search).toBe('');expect(readEmailChallenge(new URL(link).hash)).toEqual({email:'admin@example.com',otp:'012345',next:'/admin'})
})
