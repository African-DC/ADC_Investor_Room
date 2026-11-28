/** A connection belongs to a single effect setup, never a render or global cache. */
export function createLiveClientLease<T extends {close():Promise<void>}>(create:()=>T){
 const client=create()
 let disposed=false
 return {client,get disposed(){return disposed},dispose(){
  if(disposed)return
  disposed=true
  // React tears down parent effects before some child subscriptions.
  // Let all synchronous cleanup finish before closing the irreversible client.
  setTimeout(()=>{void Promise.resolve().then(()=>client.close()).catch(()=>{/* already retiring; no credentials in logs */})},0)
 }}
}
