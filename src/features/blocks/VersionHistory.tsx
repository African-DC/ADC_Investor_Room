import {useEffect,useRef,useState} from 'react'
type Summary={id:string;number:number;state:string;titleFr:string;createdAt:number;publishedAt:number|null;live:boolean;latest:boolean;restoredFromVersionId:string|null}
type Content={id:string;number:number;titleFr:string;titleEn:string;bodyFr:string;bodyEn:string;blocksFr?:string|null;blocksEn?:string|null;source:string;reviewNote?:string|null}
type Result={items:Summary[];nextBefore:number|null;detail:Content|null}
export type HistoryLoader=(sectionId:string,before?:number,versionId?:string)=>Promise<Result|null>
const labels:Record<string,string>={draft:'Brouillon',review:'En relecture',changes:'À corriger',approved:'Approuvée',published:'Publiée',archived:'Archivée'}
export function VersionHistory({sectionId,latest,load,canRestore,restore}:{sectionId:string;latest:Content;load:HistoryLoader;canRestore:boolean;restore:(id:string)=>Promise<void>}){
 const [result,setResult]=useState<Result|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[before,setBefore]=useState<number|undefined>(undefined),[selected,setSelected]=useState<string|undefined>(undefined),[lang,setLang]=useState<'fr'|'en'>('fr'),[retry,setRetry]=useState(0),[restoring,setRestoring]=useState(false)
 const loader=useRef(load);loader.current=load
 useEffect(()=>{let active=true;setLoading(true);setError(false);setResult(null);void loader.current(sectionId,before,selected).then(value=>{if(active){setResult(value);setError(!value)}}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[sectionId,before,selected,retry])
 const detail=result?.detail
 const text=(v:Content)=>lang==='fr'?v.bodyFr:v.bodyEn,title=(v:Content)=>lang==='fr'?v.titleFr:v.titleEn
 const blocks=(v:Content)=>lang==='fr'?v.blocksFr:v.blocksEn
 return <section className="pw-version-history" aria-label="Historique des versions">
 <h3>Versions enregistrées</h3>
 {loading&&<p role="status">Chargement de l’historique…</p>}
 {error&&<p role="alert">Historique indisponible. <button type="button" className="be-add" onClick={()=>setRetry(n=>n+1)}>Réessayer</button></p>}
 {result&&<><div className="pw-version-list">{result.items.map(v=><button key={v.id} type="button" className="be-add" aria-pressed={selected===v.id} onClick={()=>setSelected(v.id)}><strong>v{v.number} · {v.titleFr}</strong><small>{labels[v.state]??v.state}{v.live?' · En ligne':''}{v.latest?' · Dernière version':''} · {new Date(v.createdAt).toLocaleDateString('fr-FR',{timeZone:'UTC'})}</small></button>)}{!result.items.length&&<p>Aucune version.</p>}</div>
 <div className="pw-version-actions">{before!==undefined&&<button type="button" className="be-add" onClick={()=>{setBefore(undefined);setSelected(undefined)}}>Versions récentes</button>}{result.nextBefore!==null&&<button type="button" className="be-add" onClick={()=>{setBefore(result.nextBefore!);setSelected(undefined)}}>Versions plus anciennes</button>}</div>
 {detail&&<><div className="pw-version-actions"><strong>Comparer avec v{latest.number}</strong><button type="button" className="be-add" aria-pressed={lang==='fr'} onClick={()=>setLang('fr')}>FR</button><button type="button" className="be-add" aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button></div><p>{blocks(detail)===blocks(latest)?'Structure des blocs identique.':'Structure ou mise en forme des blocs différente.'}</p><div className="pw-version-compare">{[detail,latest].map((v,i)=><section key={i}><strong>v{v.number} — {title(v)}</strong><p>Source : {v.source}</p><pre>{text(v)}</pre>{v.reviewNote&&<p>Note de relecture : {v.reviewNote}</p>}</section>)}</div><button type="button" className="dr-btn" disabled={!canRestore||detail.id===latest.id||restoring} onClick={async()=>{setRestoring(true);try{await restore(detail.id)}finally{setRestoring(false)}}}>Restaurer en brouillon</button><p>La publication actuelle et les droits d’accès ne changent pas.</p></>}
 </>}
 </section>
}
