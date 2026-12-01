import {useEffect,useRef,useState} from 'react'
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {ChevronLeft,ChevronRight,ZoomIn,ZoomOut,X} from 'lucide-react'
import {readPdfBytes} from './readPdfBytes'
export function PdfReader({roomId,documentId,sizeBytes,title,viewer,lang,onClose}:{roomId:string;documentId:string;sizeBytes:number;title:string;viewer:string;lang:'fr'|'en';onClose:()=>void}){
 const [doc,setDoc]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(1),[error,setError]=useState(false),[rendering,setRendering]=useState(true)
 const [attempt,setAttempt]=useState(0),[progress,setProgress]=useState<number|null>(null)
 const canvas=useRef<HTMLCanvasElement>(null)
 const retry=()=>{setDoc(null);setPage(1);setZoom(1);setError(false);setRendering(true);setProgress(null);setAttempt(a=>a+1)}
 const fr=lang==='fr'
 useEffect(()=>{
  const abort=new AbortController();let alive=true;let dispose:(()=>Promise<void>)|undefined
  async function load(){
   try{
    const url='/api/documents/file?roomId='+encodeURIComponent(roomId)+'&documentId='+encodeURIComponent(documentId)
    const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:abort.signal})
    const bytes=await readPdfBytes(response,sizeBytes,(received,total)=>{if(alive)setProgress(Math.floor(received/total*100))});if(!alive)return
    const pdfjs=await import('pdfjs-dist');if(!alive)return
    pdfjs.GlobalWorkerOptions.workerSrc=workerUrl
    const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,disableFontFace:true,useSystemFonts:true})
    dispose=()=>task.destroy()
    const pdf=await task.promise
    if(alive){if(pdf.numPages<1||pdf.numPages>1000)throw Error('Invalid page count');setProgress(null);setDoc(pdf)}
   }catch{if(alive){setError(true);setRendering(false);setProgress(null)}}
  }
  void load()
  return()=>{alive=false;abort.abort();if(dispose)void dispose().catch(()=>{})}
 },[roomId,documentId,sizeBytes,attempt])
 useEffect(()=>{
  if(!doc||!canvas.current)return
  let alive=true,task:RenderTask|undefined
  const el=canvas.current
  setRendering(true);setError(false)
  async function render(){
   try{
    const p=await doc!.getPage(page);if(!alive)return
    const original=p.getViewport({scale:1})
    const scale=Math.min(zoom*1.4,2400/Math.max(original.width,original.height))
    if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid page')
    const viewport=p.getViewport({scale});el.width=Math.max(1,Math.ceil(viewport.width));el.height=Math.max(1,Math.ceil(viewport.height))
    const ctx=el.getContext('2d');if(!ctx)throw Error('Canvas unavailable')
    task=p.render({canvas:el,canvasContext:ctx,viewport});await task.promise
    if(!alive)return
    // Draw the watermark into the displayed canvas; deterrent only, not DRM.
    ctx.save();ctx.globalAlpha=.19;ctx.fillStyle='#16354d';ctx.font='bold '+Math.max(12,Math.floor(el.width/36))+'px sans-serif';ctx.textAlign='center'
    ctx.translate(el.width/2,el.height/2);ctx.rotate(-Math.PI/6)
    for(const y of [-el.height*.25,0,el.height*.25])ctx.fillText(viewer.slice(0,100)+' · ADC · '+(fr?'CONFIDENTIEL':'CONFIDENTIAL'),0,y,el.width*.9)
    ctx.restore();setRendering(false)
   }catch{if(alive){setError(true);setRendering(false)}}
  }
  void render()
  return()=>{alive=false;task?.cancel();el.width=1;el.height=1}
 },[doc,page,zoom,viewer,fr])
 return <section className="room-card pdf-reader" aria-label={fr?'Lecteur de document':'Document reader'}><header><h2>{title}</h2><button type="button" className="secondary" onClick={onClose}><X size={18}/>{fr?'Fermer':'Close'}</button></header><div className="pdf-toolbar"><button className="secondary" disabled={!doc||page<=1||rendering} onClick={()=>setPage(p=>p-1)} aria-label={fr?'Page précédente':'Previous page'}><ChevronLeft/></button><span aria-live="polite">{page} / {doc?.numPages??'—'}</span><button className="secondary" disabled={!doc||page>=doc.numPages||rendering} onClick={()=>setPage(p=>p+1)} aria-label={fr?'Page suivante':'Next page'}><ChevronRight/></button><button className="secondary" disabled={!doc||zoom<=.75||rendering} onClick={()=>setZoom(z=>Math.max(.75,z-.25))} aria-label={fr?'Réduire le zoom':'Zoom out'}><ZoomOut/></button><span>{Math.round(zoom*100)} %</span><button className="secondary" disabled={!doc||zoom>=2||rendering} onClick={()=>setZoom(z=>Math.min(2,z+.25))} aria-label={fr?'Agrandir':'Zoom in'}><ZoomIn/></button></div>{rendering&&!error&&<div role="status"><p>{progress===null?(fr?'Chargement du document…':'Loading document…'):progress===100?(fr?'Préparation de l’affichage…':'Preparing display…'):(fr?'Réception du PDF : ':'Receiving PDF: ')+progress+' %'}</p>{progress!==null&&progress<100&&<progress aria-label={fr?'Réception du PDF':'Receiving PDF'} max={100} value={progress} style={{width:'100%',accentColor:'#c2410c'}}/>}</div>}{error&&<div role="alert"><p>{fr?'Le document est indisponible ou ne peut pas être affiché.':'The document is unavailable or cannot be displayed.'}</p><button type="button" className="secondary" onClick={retry}>{fr?'Réessayer':'Retry'}</button></div>}<div className="pdf-page" hidden={error||rendering}><canvas ref={canvas} role="img" aria-label={title+' — '+(fr?'page':'page')+' '+page}/></div><p className="room-date">{fr?'Document confidentiel. Le filigrane identifie la consultation, sans empêcher les captures ou la copie.':'Confidential document. The watermark identifies the viewing session, but cannot prevent copying or screenshots.'}</p></section>
}
