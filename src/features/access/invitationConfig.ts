export type Preset='entry'|'discovery'|'diligence'|'download'
export type Target={capability:'room:read'|'section:read'|'document:read'|'document:download';resourceId?:string}
export function inviteTargets(preset:Preset,sections:{id:string;title:string}[],docs:{id:string;title:string}[],documentsTruncated=false):Target[]{
 if(documentsTruncated&&(preset==='diligence'||preset==='download'))throw Error('Bibliothèque partielle : droits documentaires à sélectionner explicitement')
 const room:Target={capability:'room:read'}
 if(preset==='entry')return [room]
 const filtered=preset==='discovery'?sections.filter(x=>/adc|african|équipe|klassci|wouri|technolog/i.test(x.title)):sections
 const targets:Target[]=[room,...filtered.map(s=>({capability:'section:read' as const,resourceId:s.id}))]
 if(preset==='diligence'||preset==='download')for(const d of docs){targets.push({capability:'document:read',resourceId:d.id});if(preset==='download')targets.push({capability:'document:download',resourceId:d.id})}
 if(targets.length>50)throw Error('Trop de ressources pour une invitation')
 return targets
}

export function invitationPresetAvailable(preset:Preset,sections:{id:string;title:string}[],docs:{id:string;title:string}[],documentsTruncated=false){try{inviteTargets(preset,sections,docs,documentsTruncated);return true}catch{return false}}
