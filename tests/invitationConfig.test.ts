import {it,expect} from 'vitest'
import {inviteTargets} from '../src/features/access/invitationConfig'
it('allows room only without leaking documents',()=>expect(inviteTargets('entry',[],[{id:'d',title:'Private'}])).toEqual([{capability:'room:read'}]))
it('splits read and download and rejects silent truncation',()=>{expect(inviteTargets('download',[],[{id:'x',title:'A'}])).toHaveLength(3);expect(()=>inviteTargets('diligence',Array.from({length:60},(_,i)=>({id:''+i,title:'test'})),[])).toThrow()})
