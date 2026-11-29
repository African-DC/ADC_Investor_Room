import {MAX_UPLOAD,isPdf} from './uploadRules'
export type UploadState='queued'|'uploading'|'uploaded'|'failed'
export type UploadItem={id:string;file:File;title:string;state:UploadState;error?:string}
export const BATCH_LIMIT=12
export function fileTitle(name:string){return name.replace(/\.pdf$/i,'').replace(/[_-]+/g,' ').trim().slice(0,180)}
export function fileError(file:Pick<File,'name'|'size'|'type'>):string|null{
 if(!/\.pdf$/i.test(file.name)||file.type!=='application/pdf')return 'Seuls les PDF sont acceptés.'
 if(file.size<5||file.size>MAX_UPLOAD)return 'PDF trop volumineux ou vide (maximum 3 Mio).'
 return null
}
export async function verifyPdf(file:File){return isPdf(new Uint8Array(await file.slice(0,5).arrayBuffer()))}
export function totalReady(items:UploadItem[]){return items.filter(x=>x.state==='queued'||x.state==='failed').length}
