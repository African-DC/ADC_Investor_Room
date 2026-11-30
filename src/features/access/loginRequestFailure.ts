// Only classify HTTP status; never expose provider responses or account existence.
export function loginRequestFailure(status: number|undefined,retryAfter:string|null,now=Date.now()):{state:'rate-limited'|'forbidden'|'error';seconds:number}{
 if(status===429){const parsed=retryAfter&&/^\d+$/.test(retryAfter)?Number(retryAfter):retryAfter?Math.ceil((Date.parse(retryAfter)-now)/1000):NaN;return {state:'rate-limited',seconds:Number.isFinite(parsed)?Math.max(1,Math.min(3600,parsed)):60}}
 return {state:status===403?'forbidden':'error',seconds:0}
}
