// @vitest-environment edge-runtime
import {expect,it,vi} from 'vitest'
import {convexTest} from 'convex-test'
import schema from '../convex/schema'
import {internal} from '../convex/_generated/api'
import {replaceDocumentAccess} from '../convex/access'
import {permits} from '../convex/lib/roomPolicy'
import {storePdf} from './storageFixture'
const modules=import.meta.glob(['../convex/**/*.*s','!../convex/**/*.test.ts'])
it('atomically replaces document rights, preserves other rights, denies expired reads and stale writes',async()=>{
 vi.stubEnv('ADC_STAGING_CMS','true')
 try{
 const t=convexTest(schema,modules),now=Date.now()
 const roomId=await t.mutation(internal.stagingCms.createRoom,{name:'Fixture',organizationId:'test',operatorId:'author'})
 await t.mutation(internal.stagingCms.setRoomStatus,{roomId,status:'published',operatorId:'author'})
 const file=await storePdf(t)
 const documentId=await t.mutation(internal.documents.registerDraft,{roomId,titleFr:'PDF',titleEn:'PDF',category:'legal',operatorId:'author',...file})
 const profileId=await t.run(async ctx=>{const id=await ctx.db.insert('investorProfiles',{authUserId:'investor',name:'Test',email:'test@example.com',createdAt:now,updatedAt:now});await ctx.db.insert('roomApplicants',{roomId,profileId:id});await ctx.db.insert('accessGrants',{roomId,authUserId:'investor',capability:'room:read',effect:'allow'});return id})
 const args={roomId,profileId,documentId}
 await t.run(ctx=>replaceDocumentAccess(ctx,{...args,mode:'view',expiresAt:now+1000,expectedGrantIds:[]},'admin',now))
 const read=async()=>{const grants=await t.run(ctx=>ctx.db.query('accessGrants').collect()),room=(await t.run(ctx=>ctx.db.get(roomId)))!;return {grants,room}}
 let {grants,room}=await read()
 expect(permits('investor',room,grants,now,'document:read',documentId)).toBe(true)
 expect(permits('investor',room,grants,now,'document:download',documentId)).toBe(false)
 expect(permits('investor',room,grants,now+1001,'document:read',documentId)).toBe(false)
 await expect(t.run(ctx=>replaceDocumentAccess(ctx,{...args,mode:'download',expectedGrantIds:[]},'admin',now))).rejects.toThrow('Document access changed')
 const expected=grants.filter(g=>g.resourceId===documentId&&g.revokedAt===undefined).map(g=>String(g._id))
 await t.run(ctx=>replaceDocumentAccess(ctx,{...args,mode:'download',expectedGrantIds:expected},'admin',now))
 ;({grants,room}=await read())
 expect(permits('investor',room,grants,now,'document:download',documentId)).toBe(true)
 await t.run(ctx=>replaceDocumentAccess(ctx,{...args,mode:'none',expectedGrantIds:grants.filter(g=>g.resourceId===documentId&&g.revokedAt===undefined).map(g=>String(g._id))},'admin',now+1))
 ;({grants,room}=await read())
 expect(permits('investor',room,grants,now+1,'document:read',documentId)).toBe(false)
 expect(permits('investor',room,grants,now+1,'document:download',documentId)).toBe(false)
 expect(permits('investor',room,grants,now+1,'room:read')).toBe(true)
 }finally{vi.unstubAllEnvs()}
})
