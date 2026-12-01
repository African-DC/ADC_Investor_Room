import { createFileRoute,notFound } from '@tanstack/react-router'
import { StrictMode,useEffect,useState,useRef } from 'react'
import {useConvex} from 'convex/react'
import {LiveConvex} from '../lib/LiveConvex'
import { InvestorRoom } from '../features/portal/InvestorRoom'
import { MfaGate } from '../features/admin/MfaGate'
import { AdminProblem } from '../features/admin/AdminProblem'
import { DocumentUpload } from '../features/admin/DocumentUpload'
import { PageEditor } from '../features/blocks/PageEditor'
import { OverlayHost } from '@ui-sdk/react/overlays'
import type { EditorSection } from '../features/blocks/PageEditor'
import type { AdminCommand } from '../features/admin/contracts'
import { AccessManager } from '../features/admin/AccessManager'
import { AdminRoom } from '../features/admin/AdminRoom'
import type { Block } from '../features/blocks/schema'
import type { Overview } from '../features/portal/InvestorRoom'
const svgImg=(a:string,b:string,label:string)=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><circle cx="900" cy="220" r="260" fill="#ffffff22"/><circle cx="260" cy="640" r="200" fill="#00000018"/><text x="80" y="720" font-family="Georgia" font-size="64" fill="#fff">${label}</text></svg>`)
const demoImages={demoimage00000000000001:{src:svgImg('#e8590c','#7a2a06','Image de démonstration'),width:1200,height:800},demoimage00000000000002:{src:svgImg('#1d5fa8','#0b2c55','Démo 2'),width:1200,height:800},demoimage00000000000003:{src:svgImg('#1a7f52','#0b3d27','Démo 3'),width:1200,height:800}}
const demoBlocks:Block[]=[
 {id:'demo00001',type:'callout',tone:'brand',title:'Encadré de démonstration',text:'Texte fictif mis en avant.'},
 {id:'demo00002',type:'stats',items:[{value:'00',label:'Indicateur fictif A'},{value:'0 000+',label:'Indicateur fictif B'},{value:'0 M',label:'Indicateur fictif C'}]},
 {id:'demo00003',type:'heading',level:2,text:'Intertitre de démonstration'},
 {id:'demo00004',type:'paragraph',text:'Paragraphe fictif pour valider la typographie de lecture dans la salle de données.'},
 {id:'demo00005',type:'list',ordered:false,items:['Premier point fictif','Deuxième point fictif']},
 {id:'demo00006',type:'allocation',title:'Répartition fictive',total:'000 FCFA',note:'Données de démonstration.',items:[{label:'Poste A',amount:'00',percent:40},{label:'Poste B',amount:'00',percent:35},{label:'Poste C',amount:'00',percent:25}]},
 {id:'demo00007',type:'cards',items:[{title:'Carte A',text:'Description fictive.'},{title:'Carte B',text:'Description fictive.'},{title:'Carte C',text:'Description fictive.'}]},
 {id:'demo00008',type:'table',header:true,rows:[['Colonne','Valeur'],['Ligne 1','Fictif'],['Ligne 2','Fictif']]},
 {id:'demo00009',type:'status',items:[{label:'Élément terminé',state:'done',note:''},{label:'Élément en cours',state:'progress',note:''},{label:'Élément à venir',state:'todo',note:''}]},
 {id:'demo00010',type:'quote',text:'Citation fictive de démonstration.',author:'Démo'},
 {id:'demo00011',type:'document',documentId:'d1',caption:'Document fictif intégré'},
 {id:'demo00020',type:'media',imageId:'demoimage00000000000001',alt:'Visuel de démonstration',side:'left',ratio:'4/3',title:'Bloc image + texte',text:'Texte fictif placé à côté de l’image. L’image peut être à gauche ou à droite, au format carré, 4:3, 3:2 ou 16:9.'},
 {id:'demo00021',type:'image',imageId:'demoimage00000000000002',alt:'Visuel large',caption:'Image en placement « large » avec légende',layout:'wide'},
 {id:'demo00022',type:'gallery',columns:3,images:[{imageId:'demoimage00000000000001',alt:'A',caption:'Légende A'},{imageId:'demoimage00000000000002',alt:'B',caption:'Légende B'},{imageId:'demoimage00000000000003',alt:'C',caption:'Légende C'}]},
 {id:'demo00012',type:'chart',kind:'bar',title:'Indicateur fictif par année',subtitle:'Données de démonstration',unit:'',labels:['2023','2024','2025','2026'],series:[{name:'Série A',values:[12,28,41,63]},{name:'Série B',values:[8,15,22,30]}],showValues:true,height:'md',note:'Source : données fictives'},
 {id:'demo00013',type:'chart',kind:'line',title:'Évolution fictive',subtitle:'',unit:'',labels:['T1','T2','T3','T4','T5','T6'],series:[{name:'Courbe A',values:[5,9,14,13,21,30]},{name:'Courbe B',values:[3,4,8,12,11,18]}],showValues:false,height:'md',note:''},
 {id:'demo00014',type:'chart',kind:'area',title:'Cumul fictif',subtitle:'',unit:'',labels:['Jan','Fév','Mar','Avr','Mai','Juin'],series:[{name:'Cumul',values:[2,5,9,15,22,31]}],showValues:true,height:'sm',note:''},
 {id:'demo00015',type:'chart',kind:'donut',title:'Répartition fictive',subtitle:'',unit:'%',labels:['Poste A','Poste B','Poste C','Poste D'],series:[{name:'Part',values:[35,30,25,10]}],showValues:true,height:'md',note:''},
 {id:'demo00016',type:'chart',kind:'hbar',title:'Classement fictif',subtitle:'',unit:'',labels:['Élément A','Élément B','Élément C','Élément D'],series:[{name:'Valeur',values:[42,31,18,9]}],showValues:true,height:'md',note:''},
 {id:'demo00017',type:'chart',kind:'stacked',title:'Composition fictive',subtitle:'',unit:'',labels:['2024','2025','2026'],series:[{name:'Part 1',values:[10,14,20]},{name:'Part 2',values:[6,9,12]},{name:'Part 3',values:[3,5,9]}],showValues:true,height:'md',note:''},
]
// DEV-ONLY visual harness. Synthetic placeholders, no real ADC content. 404 in production builds.
const lorem='Contenu de démonstration (fictif). Cette section sera rédigée et validée par ADC avant publication.\n\nLe texte définitif proviendra du CMS après relecture par un second administrateur.'
const sec=(id:string,slug:string,category:string,titleFr:string,order:number)=>({id,versionId:'v'+id,slug,category,order,titleFr,titleEn:titleFr,bodyFr:lorem,bodyEn:'Demo placeholder (synthetic). ADC will write and approve this section before publication.',publishedAt:Date.UTC(2026,10,20)})
const base:Overview={images:demoImages,name:'Investisseur Démo',rooms:[{id:'r1',name:'Salle de démonstration'},{id:'r2',name:'Autre salle (démo)'}],room:{id:'r1',name:'Salle de démonstration'},nda:null,
 sections:[sec('s1','adc-overview','company','African Digit Consulting',10),{...sec('s2','klassci','products','KLASSCI',20),blocksFr:JSON.stringify(demoBlocks)},sec('s3','wouri','products','WOURI',30),sec('s4','investment','investment','Investissement et utilisation des fonds',40),sec('s5','traction','traction','Traction et adoption',60),sec('s6','team','team','Équipe et recrutement',70)],
 documents:[{id:'d1',titleFr:'Document de démonstration',titleEn:'Demo document',category:'company',version:1,sizeBytes:248000,download:false},{id:'d2',titleFr:'Autre document fictif',titleEn:'Another demo file',category:'legal',version:2,sizeBytes:1200000,download:true}],
 metrics:[],qaEnabled:false,questions:[],analytics:{allowed:false},aiEnabled:false,aiExternal:false}
// Optional local-only real content (gitignored .preview-data). Never present in deployed builds.
const localData=Object.values(import.meta.glob('../../.preview-data/sections.json',{eager:true,import:'default'}))[0] as Overview['sections']|undefined
export const Route=createFileRoute('/dev-preview')({beforeLoad:()=>{if(!import.meta.env.DEV)throw notFound()},validateSearch:(s:Record<string,unknown>)=>({state:typeof s.state==='string'?s.state:'room'}),component:Preview})
function Preview(){
 const {state}=Route.useSearch()
 const libraryRevoked=useRef(false)
 const [data]=useState<Overview>(()=>state==='nda'?{...base,nda:{version:'NDA-2026-01',textFr:'Texte d’accord de confidentialité fictif pour la démonstration.\n\n'.repeat(8),textEn:'Demo NDA text.'}}:state==='noroom'?{...base,room:null,rooms:[],sections:[],documents:[]}:state==='empty'?{...base,sections:[],documents:[]}:base)
 const ok=async()=>({ok:true})
 if(state==='editor-workflow')return <EditorialFixture/>
 if(state==='editor-attachment-retry')return <AttachmentRetryFixture/>
 if(state==='editor-schedule')return <EditorialScheduleFixture/>
 if(state==='editor-history')return <EditorialHistoryFixture/>
 if(state==='editor-autosave'||state==='editor-stale-recovery')return <AutoSaveFixture stale={state==='editor-stale-recovery'}/>
 if(state==='live-convex-lifecycle')return <LifecycleFixture/>
 if(state==='admin-signin-required')return <AdminProblem problem="signin"/>
 if(state==='real'&&localData)return <InvestorRoom initial={{...base,name:'Investisseur Test',rooms:[{id:'r1',name:'Data Room ADC'}],room:{id:'r1',name:'Data Room ADC'},sections:localData,documents:[{id:'d1',titleFr:'Contrat attestant de la création de KLASSCI par ADC',titleEn:'KLASSCI creation agreement',category:'legal',version:1,sizeBytes:845000,download:false},{id:'d2',titleFr:'Statuts d’African Digit Consulting',titleEn:'Articles of association',category:'legal',version:2,sizeBytes:1320000,download:true},{id:'d3',titleFr:'Plan d’utilisation des fonds',titleEn:'Use of funds',category:'investment',version:1,sizeBytes:410000,download:true}]}} refresh={async()=>null} acceptNda={ok} questionRead={async()=>null} questionSend={ok} engagement={ok} intelligence={async()=>({status:'empty'} as never)}/>
 if(state==='admin-library'||state==='admin-pages-overflow'||state==='admin-operations'||state==='admin-crm'||state==='admin'||state==='admin-invite-receipt'||state==='admin-invite-fail'||state==='admin-team-edit'||state==='admin-team-edit-fail'||state==='admin-team-limited'){const st={identity:{name:'Admin Démo',rooms:[{id:'r1',name:'Salle de démonstration'}]},dashboard:{room:{id:'r1',name:'Salle de démonstration',status:'draft'},capabilities:['investors:read','access:manage','content:edit','content:review','finance:edit','finance:review','crm:read','crm:edit','qa:read','qa:reply','analytics:read','technical:read'],applicants:[{id:'p1',name:'Investisseur Démo',email:'demo@example.com',organization:'Fonds fictif',grants:[]},{id:'p2',name:'Autre Démo',email:'autre@example.com',organization:'',grants:[{id:'g1',capability:'room:read',resourceId:null,effect:'allow',startsAt:null,expiresAt:null,revokedAt:null}]}],sections:[{id:'s1',slug:'adc-overview',category:'company',order:10,published:true,latest:{id:'v1',number:1,state:'published',titleFr:'Page fictive A',titleEn:'A',bodyFr:'Texte',bodyEn:'Text',source:'Démo',own:false}},{id:'s2',slug:'klassci',category:'products',order:20,published:false,latest:{id:'v2',number:2,state:'review',titleFr:'KLASSCI',titleEn:'KLASSCI',bodyFr:'Texte',bodyEn:'Text',source:'Démo',own:false}}],documents:[{id:'d1',titleFr:'Document fictif',titleEn:'Demo',category:'legal',status:'draft',version:{id:'dv1',number:1,scanStatus:'pending',sha256:'a'.repeat(64),sizeBytes:120000,own:false}}],metrics:[],uploadEnabled:true,manualScan:true,contacts:state==='admin-crm'?[{id:'p1',name:'Investisseur Démo',email:'demo@example.com',organization:'Fonds fictif',stage:'qualified',nextAction:'Planifier un échange',dueDate:'2026-11-25',owner:'self',revision:0},{id:'p2',name:'Autre Démo',email:'autre@example.com',organization:'',stage:'new',nextAction:'',dueDate:null,owner:'none',revision:0}]:[],questions:[{id:'q1',subject:'Question fictive',status:'open',updatedAt:Date.now()}],analytics:null,technicalTargets:[],access:{groups:[],links:[]},team:{members:[{id:'m1',name:'Admin Démo',email:'admin@example.com',capabilities:['content:edit','content:review','access:manage','investors:read'],revoked:false,self:true},{id:'m2',name:'Relecteur Démo',email:'relecteur@example.com',capabilities:['content:review','qa:reply'],revoked:false,self:false}],invites:[{id:'i1',email:'nouvelle.personne@example.com',capabilities:['content:edit'],createdAt:Date.now(),expiresAt:Date.now()+12*864e5,status:'pending'}]}}};if(state==='admin-operations'){Object.assign(st.dashboard,{sections:[...st.dashboard.sections,{id:'s3',slug:'finance',category:'finance',order:30,published:true,latest:null}],documents:[{id:'d1',titleFr:'Justificatif fictif',titleEn:'Demo',category:'legal',status:'published',version:{id:'dv1',number:1,scanStatus:'clean'}}],metrics:[{id:'m1',sectionId:'s3',kind:'invoiced',scope:'Produit Démo',periodStart:'2026-01-01',periodEnd:'2026-12-31',definitionFr:'Montant fictif',definitionEn:'Demo amount',value:1000000,unit:'XOF',evidenceVersionIds:['dv1'],status:'draft',own:true}],questions:[{id:'q1',subject:'Question fictive',status:'open',updatedAt:Date.now(),contact:'Investisseur Démo',canReply:true},{id:'q2',subject:'Question terminée',status:'closed',updatedAt:Date.now(),contact:'Autre Démo',canReply:true}],analytics:{limited:false,participants:3,events:5,sections:3,views:1,downloads:1,days:[{day:'2026-11-28',count:2},{day:'2026-11-29',count:3}],resources:[{kind:'section_open',count:3,label:'Rubrique démo'},{kind:'document_view_authorized',count:1,label:'Document démo'}]},technicalTargets:[{key:'demo',label:'Produit Démo'}]})}if(state==='admin-pages-overflow'){const titles=['Présentation de la société et de ses activités en Afrique de l’Ouest','Solution éducative : infrastructure numérique des établissements et universités','Pourquoi investir maintenant dans la transformation numérique ?','Investissement et utilisation détaillée des fonds','Finance','Traction et adoption des solutions numériques','Équipe et plan de recrutement','Technologie et architecture applicative','Confidentialité et propriété intellectuelle','Document de référence '+('LongTitreSansEspaces'.repeat(7))];st.dashboard.sections=titles.map((titleFr,i)=>({id:'overflow-'+i,slug:'fixture-'+i,category:'company',order:i+1,published:i%2===0,latest:{id:'overflow-version-'+i,number:3,state:i%3===0?'published':i%3===1?'review':'draft',titleFr,titleEn:'Fixture '+i,bodyFr:'Contenu fictif',bodyEn:'Fixture content',source:'Démo',own:false}}))}if(state==='admin-library')Object.assign(st.dashboard,{documentsTruncated:true,sections:[...st.dashboard.sections,{id:'s3',slug:'finance',category:'finance',order:30,published:true,latest:null}]});if(state==='admin-team-limited')st.dashboard.capabilities=['access:manage','content:review'];return <AdminRoom preview loadDocumentPage={state==='admin-library'?async input=>{const first=st.dashboard.documents[0];if(input.purpose==='finance'){const proof={...first,id:'proof-late',titleFr:'Justificatif ancien',titleEn:'Older evidence',status:'published',version:{...first.version,id:'dv-proof-late',scanStatus:'clean'}};if(input.ids)return {items:input.ids.includes(proof.id)?[proof]:[],cursor:null,done:true};return input.cursor?{items:[proof],cursor:null,done:true}:{items:[],cursor:'finance-more',done:false}}if(input.ids)return {items:input.ids.includes('late')?[{...first,id:'late',titleFr:'Contrat éloigné',titleEn:'Remote contract',status:'published'}]:[],cursor:null,done:true};return input.search?input.cursor?{items:[{...first,id:'late',titleFr:'Contrat éloigné',titleEn:'Remote contract',status:'published'}],cursor:null,done:true}:{items:[],cursor:'more',done:false}:input.cursor?{items:[{...first,id:'late',titleFr:'Contrat éloigné',titleEn:'Remote contract',status:'published'}],cursor:null,done:true}:{items:[first],cursor:'more',done:false}}:undefined} touch={async()=>({ok:true})} initial={st as never} reload={async()=>st as never} command={async data=>data.kind==='teamSetCaps'?state==='admin-team-edit-fail'?{ok:false}:{ok:true,teamUpdated:{member:{id:data.membershipId,capabilities:data.capabilities},revokedInviteIds:[]}}:data.kind==='teamInvite'&&state==='admin-invite-receipt'?{ok:true,invite:{id:'fixture-created',email:data.email,capabilities:data.capabilities,createdAt:Date.now(),expiresAt:Date.now()+14*864e5,status:'pending'}}:{ok:state!=='admin-invite-fail'}} history={async()=>[]} questionRead={async id=>state==='admin-operations'?{id,subject:'Question fictive',status:id==='q2'?'closed':'open',updatedAt:Date.now(),messages:[{id:'msg1',sender:'investor',body:'Message fictif',at:Date.now()}]}:null} technical={async(key,draft)=>state==='admin-operations'?{snapshot:{key,label:'Produit Démo',observedAt:'2026-11-29T00:00:00Z',archived:false,defaultBranch:'main',lastPush:'2026-11-28',latestRelease:'v1.0',releaseDate:'2026-11-28',closedPrSample:10,mergedPrSample:8},drafted:draft}:null} createLink={async a=>({url:'https://example.test/invite#fixture',link:{id:'new-link',label:a.label,targets:a.targets,email:a.email??null,startsAt:a.startsAt,expiresAt:a.expiresAt,grantUntil:a.grantUntil??null,maxUses:a.maxUses,uses:0,active:true,revoked:false}})} reviewUrl={async()=>'about:blank'} uploadImage={async()=>'demoimg'+Math.random().toString(36).slice(2,16).padEnd(16,'x')}/>}
 if(state==='access')return <main style={{padding:24,background:'#fbf7f2',minHeight:'100vh'}}><AccessManager preview reload={async()=>{}} rooms={[{id:'r1',name:'Salle de démonstration',status:'draft'}]} roomId="r1" roomStatus="draft" canPublishRoom applicants={[{id:'p1',name:'Investisseur Démo',email:'demo@example.com',organization:'Fonds fictif',grants:[{id:'g1',capability:'room:read',resourceId:null,effect:'allow',startsAt:null,expiresAt:Date.now()+30*864e5,revokedAt:null},{id:'g2',capability:'document:download',resourceId:'d1',effect:'deny',startsAt:null,expiresAt:null,revokedAt:null},{id:'g3',capability:'section:read',resourceId:'s1',effect:'allow',startsAt:Date.now()+5*864e5,expiresAt:null,revokedAt:null}]},{id:'p2',name:'Autre Démo',email:'autre@example.com',organization:'',grants:[]}]} sections={[{id:'s1',title:'Rubrique fictive A'},{id:'s2',title:'Rubrique fictive B'}]} documents={[{id:'d1',title:'Document fictif'}]} groups={[{id:'gr1',name:'Business Angels (démo)',profileIds:['p1']}]} links={[{id:'l1',label:'Lien démo',targets:[{capability:'room:read'}],email:'demo@example.com',startsAt:Date.now(),expiresAt:Date.now()+7*864e5,grantUntil:null,maxUses:1,uses:0,active:true,revoked:false}]} busy={false} run={async()=>{}} createLink={async()=>({url:'https://dataroom.africandigitconsulting.com/invite#demo'})}/></main>
 if(state==='editor'||state==='editor-save-fail'||state==='editor-readonly')return <main style={{padding:24,background:'#fbf7f2',minHeight:'100vh'}}><PageEditor images={demoImages} roomId="r1" sections={[{id:'s2',slug:'klassci',category:'products',order:20,published:false,latest:{id:'v2',number:2,state:'review',titleFr:'KLASSCI',titleEn:'KLASSCI',bodyFr:'',bodyEn:'',blocksFr:JSON.stringify(demoBlocks),source:'Démo',own:false}},{id:'s1',slug:'adc-overview',category:'company',order:10,published:true,latest:{id:'v1',number:1,state:'published',titleFr:'African Digit Consulting',titleEn:'African Digit Consulting',bodyFr:'TEXTE\nDémo',bodyEn:'',source:'Démo',own:true}}]} documents={[{id:'d1',titleFr:'Document fictif',titleEn:'Demo document'}]} canEdit={state!=='editor-readonly'} canReview busy={false} run={async(_data,onSuccess)=>{if(state!=='editor-save-fail')onSuccess?.()}} uploadImage={async()=>'demoimg'+Math.random().toString(36).slice(2,16).padEnd(16,'x')}/></main>
 if(state.startsWith('mfa'))return <MfaGate status={{name:'Admin Démo',email:'admin@example.com',enrolled:state==='mfa-verify',verified:false,lockedUntil:null,recoveryLeft:10}} begin={async()=>({uri:'otpauth://totp/ADC%20Investor%20Room:admin@example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=ADC%20Investor%20Room',secret:'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'})} confirm={async()=>({ok:true,recovery:['ABCD-EFGH','JKLM-NPQR','STUV-WXYZ','2345-6789','A2B3-C4D5','E6F7-G2H3','J4K5-L6M7','N2P3-Q4R5','S6T7-U2V3','W4X5-Y6Z7']})} verify={async()=>({ok:false})}/>
 if(state==='library-pagination'||state==='admin-preview-pagination'){
  const late={...base.documents[0],id:'late',titleFr:'PDF de fin de bibliothèque',titleEn:'Late library PDF'}
  const sample:Overview={...base,documents:[base.documents[0]],documentPage:{cursor:'page2',done:false},sections:[{...base.sections[0],blocksFr:JSON.stringify([{id:'late0001',type:'document',documentId:'late',caption:'Référence indépendante'}])}]}
  return <InvestorRoom adminPreview={state==='admin-preview-pagination'} initial={state==='admin-preview-pagination'?{...sample,analytics:null,qaEnabled:false,aiEnabled:false}:sample} refresh={async()=>{libraryRevoked.current=true;return state==='admin-preview-pagination'?null:{...sample,documentPage:{cursor:null,done:true}}}} loadDocuments={async(_room,cursor)=>libraryRevoked.current?{items:[],cursor:null,done:true}:cursor==='page2'?{items:[],cursor:'page3',done:false}:{items:[late],cursor:null,done:true}} resolveDocuments={async(_room,ids)=>!libraryRevoked.current&&ids.includes('late')?[late]:[]} acceptNda={ok} questionRead={async()=>null} questionSend={ok} engagement={ok} intelligence={async()=>({status:'unavailable',sources:[]})}/>
 }
 return <InvestorRoom initial={data} refresh={async()=>data} acceptNda={ok} questionRead={async()=>null} questionSend={ok} engagement={ok} intelligence={async()=>({status:'empty'} as never)}/>
}

// DEV-only route fixture: uses a real Convex React client with intercepted network.
function LifecycleProbe(){
 const client=useConvex()
 const [checked,setChecked]=useState(false)
 useEffect(()=>{client.connectionState();setChecked(true);return ()=>{client.connectionState()}},[client])
 return <button onClick={()=>{client.connectionState();setChecked(true)}}>{checked?'Connexion de test active':'Vérifier la connexion'}</button>
}
function LifecycleFixture(){
 const [mounted,setMounted]=useState(true),[generation,setGeneration]=useState(0)
 return <main><button onClick={()=>setMounted(v=>!v)}>{mounted?'Démonter':'Remonter'}</button><button onClick={()=>setGeneration(v=>v+1)}>Changer de salle</button><StrictMode>{mounted&&<LiveConvex key={generation} url="https://fixture.convex.cloud"><LifecycleProbe/></LiveConvex>}</StrictMode></main>
}

// Synthetic editorial transport fixture. Does not connect to real Convex or publish real content.
function EditorialFixture(){
 const [reviewer,setReviewer]=useState(false),[sections,setSections]=useState<EditorSection[]>([])
 async function run(c:AdminCommand,onSuccess?:()=>void){
  if(c.kind==='draft'&&!reviewer){
   setSections(old=>{const existing=old.find(s=>s.slug===c.slug),number=(existing?.latest?.number??0)+1;const next:EditorSection={id:existing?.id??'section-'+c.slug,slug:c.slug,category:c.category,order:c.order,published:existing?.published??false,latest:{id:c.slug+'-v'+number,number,state:'draft',titleFr:c.titleFr,titleEn:c.titleEn,bodyFr:c.bodyFr,bodyEn:c.bodyEn,blocksFr:c.blocksFr,blocksEn:c.blocksEn,source:c.source,own:true}};return [...old.filter(s=>s.id!==next.id),next]})
  }else if(c.kind==='transition'){
   const target=sections.find(s=>s.latest?.id===c.versionId)
   if(!target?.latest)return
   const state=target.latest.state
   if(c.action==='assign'?(reviewer||state!=='review'):c.action==='submit'?(reviewer||state!=='draft'):c.action==='withdraw'?(reviewer||!['review','approved'].includes(state)):c.action==='publish'?(!reviewer||state!=='approved'):(!reviewer||state!=='review'))return
   setSections(old=>old.map(s=>s.id===target.id&&s.latest?{...s,published:c.action==='publish'||s.published,latest:{...s.latest,state:c.action==='publish'?'published':c.action==='approve'?'approved':c.action==='changes'?'changes':c.action==='withdraw'?'draft':'review',reviewNote:c.note??null,assignedReviewerMembershipId:c.action==='withdraw'?null:c.action==='submit'||c.action==='assign'?c.assignedReviewerMembershipId??null:s.latest.assignedReviewerMembershipId}}:s))
  }else if(c.kind==='archive'&&reviewer){
   setSections(old=>old.map(s=>s.id===c.sectionId&&s.latest?{...s,published:false,latest:{...s.latest,state:'archived'}}:s))
  }else return
  onSuccess?.()
 }
 return <main style={{padding:16,minHeight:'100vh'}}><button type="button" onClick={()=>setReviewer(v=>!v)}>{reviewer?'Passer en auteur':'Passer en relecteur'}</button><PageEditor roomId="fixture-room" reviewers={[{id:'fixture-reviewer',name:'Relecteur fictif',self:reviewer},{id:'fixture-reviewer-2',name:'Autre relecteur fictif',self:false}]} sections={sections.map(s=>({...s,latest:s.latest?{...s.latest,own:!reviewer}:null}))} documents={[]} canEdit={!reviewer} canReview busy={false} run={run} uploadImage={async()=>null}/><OverlayHost/></main>
}

function EditorialHistoryFixture(){
 const old={id:'fixture-v1',number:1,state:'published',titleFr:'Ancien titre fictif',titleEn:'Old title',bodyFr:'Ancien contenu fictif',bodyEn:'Old content',source:'Source initiale',own:false,blocksFr:null,blocksEn:null,reviewNote:null}
 const newer={...old,id:'fixture-v2',number:2,state:'draft',titleFr:'Nouveau titre fictif',titleEn:'New title',bodyFr:'Nouveau contenu fictif',bodyEn:'New content',source:'Source récente',own:true}
 const [latest,setLatest]=useState(newer),[canEdit,setCanEdit]=useState(true)
 const section:EditorSection={id:'fixture-section',slug:'fixture-history',category:'company',order:1,published:true,publishedNumber:1,latest}
 async function run(c:AdminCommand,onSuccess?:()=>void){if(c.kind!=='restoreVersion'||!canEdit||c.versionId!==old.id||c.expectedVersionId!==latest.id)return;setLatest({...old,id:'fixture-v3',number:3,state:'draft',own:true});onSuccess?.()}
 return <main style={{padding:16,minHeight:'100vh'}}><button type="button" onClick={()=>setCanEdit(v=>!v)}>{canEdit?'Passer en lecture seule':'Passer en édition'}</button><PageEditor roomId="fixture-room" sections={[section]} documents={[]} canEdit={canEdit} canReview busy={false} run={run} uploadImage={async()=>null} loadHistory={async(id,_before,versionId)=>id!==section.id?null:{items:[latest,old].map(v=>({id:v.id,number:v.number,state:v.state,titleFr:v.titleFr,createdAt:Date.UTC(2026,10,30),publishedAt:v.id===old.id?Date.UTC(2026,10,30):null,live:v.id===old.id,latest:v.id===latest.id,restoredFromVersionId:v.number===3?old.id:null})),nextBefore:null,detail:versionId===old.id?old:versionId===latest.id?latest:null}}/><OverlayHost/></main>
}

function AutoSaveFixture({stale=false}:{stale?:boolean}){
 const [latest,setLatest]=useState({id:'autosave-v1',number:1,state:'draft',titleFr:'Page de test',titleEn:'Fixture page',bodyFr:'Texte fictif',bodyEn:'Fixture text',source:'Fixture',own:true,blocksFr:null as string|null,blocksEn:null as string|null})
 const [writes,setWrites]=useState(0),[fail,setFail]=useState(false),[ready,setReady]=useState(false)
 const [noticeRead,setNoticeRead]=useState(false)
 const [record,setRecord]=useState<{payload:string;updatedAt:number;baseVersionId:string}|null>(()=>stale?{payload:JSON.stringify({titleFr:'Titre privé récupéré',titleEn:'Fixture page',source:'Fixture',blocksFr:JSON.stringify([{id:'samplefr',type:'paragraph',text:'Texte fictif'}]),blocksEn:JSON.stringify([{id:'sampleen',type:'paragraph',text:'Fixture text'}])}),updatedAt:1,baseVersionId:'older-v0'}:null)
 useEffect(()=>{setReady(true)},[])
 const section:EditorSection={id:'autosave-section',slug:'autosave-fixture',category:'company',order:1,published:false,latest}
 async function run(c:AdminCommand,onSuccess?:(receipt?:{draftVersionId?:string})=>void){
  if(c.kind!=='draft')return
  setWrites(n=>n+1)
  if(fail||c.expectedVersionId!==latest.id)return
  const id='autosave-v'+(latest.number+1)
  setLatest({...latest,id,number:latest.number+1,titleFr:c.titleFr,titleEn:c.titleEn,bodyFr:c.bodyFr,bodyEn:c.bodyEn,source:c.source,blocksFr:c.blocksFr??null,blocksEn:c.blocksEn??null})
  onSuccess?.({draftVersionId:id})
 }
 return <main style={{padding:16,minHeight:'100vh'}}><p role="status">Écritures fictives : {writes}</p><button disabled={!ready} onClick={()=>setFail(v=>!v)}>{fail?'Autoriser les écritures':'Simuler un échec'}</button><button onClick={()=>setLatest(v=>({...v,id:'external-'+(v.number+1),number:v.number+1,titleFr:'Version concurrente'}))}>Simuler une modification distante</button><PageEditor roomId="fixture-room" sections={[section]} documents={[]} canEdit canReview busy={false} run={run} autoSaveDefault notifications={stale?{load:async()=>({items:[{id:'notice-fixture',sectionId:section.id,versionId:latest.id,kind:'changes',title:'Notification fictive',number:latest.number,createdAt:Date.UTC(2026,10,30),read:noticeRead}],limited:false}),markRead:async()=>{setNoticeRead(true);return {ok:true}}}:undefined} recovery={stale?{read:async()=>record,write:async(_sectionId,baseVersionId,payload,expectedUpdatedAt)=>{if((record?.updatedAt??null)!==expectedUpdatedAt)throw Error('Conflict');const updatedAt=(record?.updatedAt??0)+1;setRecord({payload,baseVersionId,updatedAt});return {updatedAt}},discard:async(_sectionId,updatedAt)=>{if(record?.updatedAt!==updatedAt)return false;setRecord(null);return true}}:undefined} uploadImage={async()=>null}/><OverlayHost/></main>
}

function EditorialScheduleFixture(){
 const [latest,setLatest]=useState<NonNullable<EditorSection['latest']>>({id:'schedule-v2',number:2,state:'approved',titleFr:'Page fictive approuvée',titleEn:'Approved fixture',bodyFr:'Texte fictif',bodyEn:'Fixture text',source:'Fixture',own:false})
 const section:EditorSection={id:'schedule-section',slug:'schedule-fixture',category:'company',order:1,published:true,publishedNumber:1,latest}
 async function run(c:AdminCommand,onSuccess?:()=>void){
  if(c.kind!=='transition'||c.versionId!==latest.id)return
  if(c.action==='schedule'&&c.scheduledAt!==undefined)setLatest(v=>({...v,scheduledAt:c.scheduledAt,scheduleStatus:'pending'}))
  else if(c.action==='cancelSchedule'&&c.scheduledAt===latest.scheduledAt)setLatest(v=>({...v,scheduleStatus:'cancelled'}))
  else return
  onSuccess?.()
 }
 return <main style={{padding:16,minHeight:'100vh'}}><PageEditor roomId="fixture-room" sections={[section]} documents={[]} canEdit={false} canReview busy={false} run={run} uploadImage={async()=>null}/><OverlayHost/></main>
}

function AttachmentRetryFixture(){
 const [attempts,setAttempts]=useState(0),[done,setDone]=useState(false)
 return <main style={{padding:16}}><DocumentUpload compact roomId="fixture-room" onUploaded={async()=>{setAttempts(attempts+1);if(attempts===0)throw Error('Synthetic attachment failure')}} onBatchComplete={()=>setDone(true)}/><p role="status">Rattachements : {attempts} · {done?'Lot terminé':'Lot non terminé'}</p></main>
}
