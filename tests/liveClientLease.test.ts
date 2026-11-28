import {afterEach,expect,it,vi} from 'vitest'
import {createLiveClientLease} from '../src/lib/liveClientLease'
afterEach(()=>vi.useRealTimers())
it('defers irreversible close until descendant cleanup and never closes a replacement',async()=>{
 vi.useFakeTimers()
 const create=()=>({close:vi.fn(async()=>{})})
 const first=createLiveClientLease(create)
 first.dispose();first.dispose()
 expect(first.disposed).toBe(true);expect(first.client.close).not.toHaveBeenCalled()
 const second=createLiveClientLease(create)
 expect(second.client).not.toBe(first.client);expect(second.disposed).toBe(false)
 await vi.runAllTimersAsync()
 expect(first.client.close).toHaveBeenCalledTimes(1);expect(second.client.close).not.toHaveBeenCalled()
 second.dispose();await vi.runAllTimersAsync();expect(second.client.close).toHaveBeenCalledTimes(1)
})
