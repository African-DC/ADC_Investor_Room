import {it,expect} from 'vitest'
import {inviteTargets,invitationPresetAvailable} from '../src/features/access/invitationConfig'
it('allows room only without leaking documents',()=>expect(inviteTargets('entry',[],[{id:'d',title:'Private'}])).toEqual([{capability:'room:read'}]))
it('splits read and download and rejects silent truncation',()=>{expect(inviteTargets('download',[],[{id:'x',title:'A'}])).toHaveLength(3);expect(()=>inviteTargets('diligence',Array.from({length:60},(_,i)=>({id:''+i,title:'test'})),[])).toThrow()})

it('blocks global invitations on an incomplete snapshot and rejects oversized presets',()=>{const docs=[{id:'d',title:'Private'}];expect(()=>inviteTargets('download',[],docs,true)).toThrow();expect(invitationPresetAvailable('diligence',[],docs,true)).toBe(false);expect(invitationPresetAvailable('entry',[],docs,true)).toBe(true);expect(invitationPresetAvailable('discovery',[],docs,true)).toBe(true);expect(invitationPresetAvailable('download',[],Array.from({length:26},(_,i)=>({id:''+i,title:'test'})))).toBe(false)})
