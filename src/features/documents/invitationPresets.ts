export type InvitationTarget={capability:'room:read'|'section:read'|'document:read'|'document:download';resourceId?:string}
export type InvitationProfile='discovery'|'diligence'|'download'|'investor'
export function investorPreset(profile:InvitationProfile,sections:{id:string;title:string}[],documents:{id:string;title:string}[]){
 const targets:InvitationTarget[]=[{capability:'room:read'}]
 if(profile==='discovery')targets.push(...sections.filter(s=>/african|pourquoi|klassci|wouri|équipe|technolog/i.test(s.title)).map(s=>({capability:'section:read' as const,resourceId:s.id})))
 else {
  targets.push(...sections.map(s=>({capability:'section:read' as const,resourceId:s.id})))
  for(const doc of documents){targets.push({capability:'document:read',resourceId:doc.id});if(profile==='download')targets.push({capability:'document:download',resourceId:doc.id})}
 }
 return {targets,days:profile==='discovery'?14:profile==='investor'?0:30}
}
export function validInvestorLinkInput(input:{email:string;from:string;to:string;targets:InvitationTarget[]}){
 const from=Date.parse(input.from+'T00:00:00'),to=Date.parse(input.to+'T23:59:59'),hasRoom=input.targets.some(t=>t.capability==='room:read')
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())&&Number.isFinite(from)&&Number.isFinite(to)&&to>Date.now()&&to>from&&hasRoom&&input.targets.length<=50
}
