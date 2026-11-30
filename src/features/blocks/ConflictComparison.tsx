import {useState} from 'react'
import {blocksToText,type Block} from './schema'
export type ConflictSnapshot={titleFr:string;titleEn:string;source:string;fr:Block[];en:Block[]}
type Field=keyof ConflictSnapshot
const fields:{key:Field;label:string}[]=[{key:'titleFr',label:'Titre français'},{key:'titleEn',label:'Titre anglais'},{key:'source',label:'Source'},{key:'fr',label:'Blocs français'},{key:'en',label:'Blocs anglais'}]
const display=(value:string|Block[])=>typeof value==='string'?value:blocksToText(value)||'Aucun texte'
export function ConflictComparison({local,remote,version,number,disabled,apply}:{local:ConflictSnapshot;remote:ConflictSnapshot;version:string;number:number;disabled:boolean;apply:(next:ConflictSnapshot,version:string)=>void}){
 const [choices,setChoices]=useState<Partial<Record<Field,'local'|'remote'>>>({})
 const changed=fields.filter(f=>JSON.stringify(local[f.key],(k,v)=>k==='id'?undefined:v)!==JSON.stringify(remote[f.key],(k,v)=>k==='id'?undefined:v))
 const ready=changed.every(f=>!!choices[f.key])
 function resolve(){
  if(!ready||disabled)return
  const pick=<K extends Field>(key:K):ConflictSnapshot[K]=>choices[key]==='local'?local[key]:remote[key]
  apply({titleFr:pick('titleFr'),titleEn:pick('titleEn'),source:pick('source'),fr:pick('fr'),en:pick('en')},version)
 }
 return <section className="pw-version-history pw-conflict" aria-label="Comparaison des modifications"><h3>Résoudre le conflit avec v{number}</h3><p>Choisissez une origine pour chaque champ différent. Aucun contenu ne sera publié. Pour les blocs, le choix conserve toute la structure de la langue sélectionnée.</p>{!changed.length&&<p>Les contenus comparés sont identiques.</p>}{changed.map(({key,label})=><fieldset key={key} disabled={disabled}><legend>{label}</legend><div className="pw-version-compare">{(['local','remote'] as const).map(side=><label key={side}><span><input type="radio" name={'conflict-'+key} aria-label={side==='local'?'Ma saisie':'Version serveur'} checked={choices[key]===side} onChange={()=>setChoices(p=>({...p,[key]:side}))}/>{side==='local'?'Ma saisie':'Version serveur'}</span><pre>{display((side==='local'?local:remote)[key])}</pre>{(key==='fr'||key==='en')&&<small>{(side==='local'?local:remote)[key].length} bloc(s) · structure complète conservée</small>}</label>)}</div></fieldset>)}<button type="button" className="dr-btn" disabled={!ready||disabled} onClick={resolve}>Appliquer au brouillon local</button><p>Vous devrez ensuite enregistrer manuellement le résultat. Une nouvelle vérification de version sera effectuée.</p></section>
}
