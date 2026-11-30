export type TitleLanguage='fr'|'en'
const pairs=[
 ['États financiers','Financial statements'],['Situation comptable','Accounting statement'],['Bilan comptable','Balance sheet'],['Compte de résultat','Income statement'],['Plan de financement','Financing plan'],['Plan d’utilisation des fonds','Use of funds plan'],['Business plan','Business plan'],['Statuts de la société','Articles of association'],['Statuts','Articles of association'],['Contrat de licence','License agreement'],['Contrat de travail','Employment contract'],['Contrat de prestation de services','Service agreement'],['Certificat d’immatriculation','Registration certificate'],['Registre du commerce','Commercial register'],['Relevés bancaires','Bank statements'],['Déclarations fiscales','Tax returns'],['Factures','Invoices'],['Rapport annuel','Annual report'],['Rapport financier','Financial report'],['Rapport technique','Technical report'],['Organigramme','Organization chart'],['Plan de recrutement','Recruitment plan'],['Présentation de l’entreprise','Company overview'],['Propriété intellectuelle','Intellectual property'],['Accord de confidentialité','Non-disclosure agreement'],['Budget prévisionnel','Projected budget'],['Budget réalisé','Actual budget'],['Procès-verbal','Meeting minutes'],['Certificat IDU','IDU certificate']
] as const
const normalize=(s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').toLowerCase()
export function glossaryTitle(title:string,from:TitleLanguage):string|null{
 const match=title.trim().match(/^(.*?)(\s+[-–—]?\s*20\d{2})?$/)
 if(!match)return null
 const suffix=match[2]??'',base=normalize(match[1])
 const row=pairs.find(p=>normalize(p[from==='fr'?0:1])===base)
 return row?row[from==='fr'?1:0]+suffix:null
}
type NativeTranslator={translate:(text:string)=>Promise<string>;destroy?:()=>void}
type NativeFactory={availability?:(o:{sourceLanguage:string;targetLanguage:string})=>Promise<string>;create:(o:{sourceLanguage:string;targetLanguage:string})=>Promise<NativeTranslator>}
export async function translateTitle(title:string,from:TitleLanguage,roomId:string,external:boolean):Promise<string|null>{
 const value=title.trim();if(!value||value.length>180)return null
 const local=glossaryTitle(value,from);if(local)return local
 const factory=(globalThis as unknown as {Translator?:NativeFactory}).Translator
 if(factory)try{const options={sourceLanguage:from,targetLanguage:from==='fr'?'en':'fr'};const available=await factory.availability?.(options);if(available==='available'||available==='downloadable'||available==='downloading'||available===undefined){const translator=await factory.create(options);try{const result=(await translator.translate(value)).trim();if(result&&result.length<=180)return result}finally{translator.destroy?.()}}}catch{/* local model not available */}
 if(!external)return null
 try{const res=await fetch('/api/documents/translate-title',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({roomId,title:value,from}),signal:AbortSignal.timeout(18000)});if(!res.ok)return null;const data=await res.json() as {title?:unknown};return typeof data.title==='string'&&data.title.trim()&&data.title.length<=180?data.title.trim():null}catch{return null}
}
export function titleFromFilename(name:string){return name.replace(/\.pdf$/i,'').replace(/[_]+/g,' ').trim().slice(0,180)}
