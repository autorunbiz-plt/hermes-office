import './style.css';
import './console.css';
import './office.css';
import {duration,starterCatalog,starterLook,stations,statusLabel,type Agent,type Floor,type Look} from './data';
import {railToggle,installRails} from './rails';
import {makeViewport} from './viewport';

const $=<E extends HTMLElement=HTMLElement>(q:string)=>document.querySelector<E>(q)!;
const sig=`<svg aria-hidden="true" viewBox="0 0 36 36" fill="none"><path d="m4 25 12-18h5L9 25H4Zm11 3 12-18 5 8-8 12h-6l8-12-1-1-8 11h-2Z" fill="currentColor"/></svg>`;
const section=(n:string,eyebrow:string,title:string,extra='')=>`<div class="sectionTitle"><span class="index">${n}</span><div><small>${eyebrow}</small><h2>${title}</h2></div>${extra}</div>`;
$('#app').innerHTML=`
<header class="consoleBar"><h1 class="brand">${sig}<span>Hermes <b>Office</b></span></h1>
 <div class="stats" role="group" aria-label="Agent counters">
  <div class="stat mint"><small><i></i>Working</small><b id="working">00</b></div>
  <div class="stat sky"><small><i></i>Idle</small><b id="idle">00</b></div>
  <div class="stat grey"><small><i></i>Offline</small><b id="offline">00</b></div>
 </div><div class="headerEnd"><span class="badge">Free beta</span><span class="headerMeta">This computer only</span></div>
</header>
<main class="console"><div class="workbench">
 <aside class="left side" aria-label="My agents">${railToggle('left')}<div class="railBody" id="leftBody"><section class="panel roster">
 ${section('01','LOCAL ROSTER','My agents','<span class="count" id="agent-count">0</span>')}<div id="directory"><div id="agents"></div><p id="roster-message" class="empty"></p></div>
 </section></div></aside>
 <section class="panel floor" aria-label="Office viewport"><div class="viewport" id="map"><div class="mapHud"><span id="heading">SE / 04</span> <b>◈</b> ORTHO</div></div>
  <div class="cameraDock"><div class="toolbar" role="group" aria-label="Camera controls"><button id="q" aria-label="Rotate left">↶ <kbd>Q</kbd></button><button id="e" aria-label="Rotate right">↷ <kbd>E</kbd></button><span></span><button id="minus" aria-label="Zoom out">−</button><button id="plus" aria-label="Zoom in">+</button><button id="fit">Fit all</button><button id="full" aria-label="Full screen" title="Full screen (F)" aria-pressed="false">⛶</button><span></span><button id="share">Share picture</button></div></div>
  <button id="fullExit" class="fullExit" aria-label="Exit full screen" title="Exit full screen">×</button>
 </section>
 <aside class="right side" aria-label="Agent inspector">${railToggle('right')}<div class="railBody" id="rightBody"><section class="panel inspect">
 ${section('02','SELECTED AGENT','Inspector','<button class="detailClose" id="detail-close" aria-label="Close agent details" hidden>×</button>')}
 <div id="detail"></div></section></div></aside></div>
 <footer class="officeFooter"><span id="toast" role="status" aria-live="polite"></span><a href="https://autorunbiz.com/hermes-office" target="_blank" rel="noopener noreferrer">Made with AutorunBiz ↗</a></footer>
</main>
<dialog id="tour" aria-labelledby="welcome-title"><small>FREE BETA · LOCAL OFFICE</small><h2 id="welcome-title">Make yourself at home.</h2><p>Drag to turn the room with a mouse, or twist with two fingers on touch. Select an agent to see their status, or save a picture with Share picture.</p><button id="welcome-close" type="button">Got it</button></dialog>`;

const map=$('#map'), floorEl=$('.floor'), rails=installRails($('.console'));
let floor:Floor={rows:[],extra:0},selected:string|null=null,first=true,toastTimer=0;
const opts={low:false,particles:true};
let view:ReturnType<typeof makeViewport>|undefined;
function pickDesk(id:string|null){const i=stations.findIndex(s=>s.id===id);pick(i<0?null:floor.rows[i]?.id??null);}
function pick(id:string|null,move=true){
 selected=id;
 const i=floor.rows.findIndex(r=>r.id===id);
 if(id)rails.openInspector();
 if(move)view?.select(i>=0?stations[i].id:null);
 draw();
}
try{view=makeViewport(map,()=>floor,opts,pickDesk,()=>{});}
catch{map.insertAdjacentHTML('beforeend','<p class="glError">3D view unavailable. The agent panels still work.</p>');for(const b of document.querySelectorAll<HTMLButtonElement>('.toolbar button'))b.disabled=true;}
const controls:Record<string,()=>void>={q:()=>view?.turn(-1),e:()=>view?.turn(1),minus:()=>view?.zoom(1.25),plus:()=>view?.zoom(.8),fit:()=>view?.fit()};
for(const [id,run] of Object.entries(controls))$('#'+id).onclick=run;
$('#detail-close').onclick=()=>pick(null);

const btnFull=$('#full');let awakeTimer=0;
function awaken(){floorEl.classList.add('fullAwake');clearTimeout(awakeTimer);awakeTimer=window.setTimeout(()=>floorEl.classList.remove('fullAwake'),3000);}
function syncFull(){
 const full=document.fullscreenElement===floorEl||floorEl.classList.contains('pseudoFull');
 floorEl.classList.toggle('isFull',full);btnFull.setAttribute('aria-pressed',String(full));
 if(full)awaken();else floorEl.classList.remove('fullAwake');
}
function pseudo(on:boolean){floorEl.classList.toggle('pseudoFull',on);document.documentElement.classList.toggle('noScroll',on);syncFull();}
async function toggle(){
 if(document.fullscreenElement===floorEl){await document.exitFullscreen();return;}
 if(floorEl.classList.contains('pseudoFull')){pseudo(false);return;}
 try{if(!floorEl.requestFullscreen)throw Error();await floorEl.requestFullscreen();}catch{pseudo(true);}
}
btnFull.onclick=()=>void toggle();$('#fullExit').onclick=()=>void toggle();
document.addEventListener('fullscreenchange',syncFull);floorEl.addEventListener('pointermove',awaken);floorEl.addEventListener('pointerdown',awaken);
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||document.querySelector('dialog[open]'))return;
 if(e.key.toLowerCase()==='f'){e.preventDefault();void toggle();}else if(e.key==='Escape'&&floorEl.classList.contains('pseudoFull'))pseudo(false);
});
function announce(text:string){$('#toast').textContent=text;window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>$('#toast').textContent='',4000);}
$('#share').onclick=()=>view?.share(canvas=>{
 const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;
 const c=out.getContext('2d');if(!c)return;c.drawImage(canvas,0,0);
 const pad=Math.max(12,Math.round(canvas.width*.025)),font=Math.max(14,Math.round(canvas.width*.017));
 c.font=`600 ${font}px system-ui`;c.textBaseline='middle';
 const mark='Hermes Office  ·  Made with AutorunBiz',width=c.measureText(mark).width;
 c.fillStyle='#363636';c.fillRect(out.width-width-pad*2,out.height-pad*2-font,width+pad*2,font+pad);
 c.fillStyle='#f2f2f2';c.fillText(mark,out.width-width-pad,out.height-pad*1.5-font/2);
 out.toBlob(blob=>{
  if(!blob){announce('Picture could not be saved.');return;}
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Hermes Office.png';a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);announce('Picture saved without agent labels.');
 },'image/png');
});

const welcome=$<HTMLDialogElement>('#tour');
const seen=()=>{try{return localStorage.getItem('office-welcome-v1')==='1';}catch{return false;}};
if(!seen())welcome.showModal();
$('#welcome-close').onclick=()=>welcome.close();
welcome.addEventListener('close',()=>{try{localStorage.setItem('office-welcome-v1','1');}catch{/* preferences unavailable */}});

function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls?:string,text?:string){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function portrait(r:Agent,i:number){
 const id=r.look?.startsWith('custom-')?null:r.look??starterLook(i)?.id;
 if(!id||!/^[a-z0-9-]+$/.test(id))return el('span');
 const image=el('img');image.src=`/starters/${id}/idle-front.webp`;image.alt='';return image;
}
function draw(){
 for(const status of ['working','idle','offline'] as const)$('#'+status).textContent=String(floor.rows.filter(r=>r.status===status).length).padStart(2,'0');
 $('#agent-count').textContent=String(floor.rows.length);$('#roster-message').textContent=floor.rows.length?(floor.extra?`+${floor.extra} more on this computer`:''):'No local agents found.';
 const list=$('#agents'),children=Array.from(list.children);const nodes=floor.rows.map((r,i)=>{
  let row=children.find((n):n is HTMLButtonElement=>n instanceof HTMLButtonElement&&n.dataset.profile===r.id);
  if(!row){row=el('button','row');row.type='button';row.dataset.profile=r.id;row.onclick=()=>pick(r.id);row.append(el('span','thumb'),el('strong'),el('span','rowState'),el('time'));row.querySelector('.rowState')!.append(el('i'),el('b'));}
  const thumb=row.querySelector('.thumb')!,art=portrait(r,i);
  if(thumb.firstElementChild?.getAttribute('src')!==art.getAttribute('src')||!thumb.firstElementChild)thumb.replaceChildren(art);
  row.dataset.state=r.status;row.classList.toggle('chosen',r.id===selected);row.setAttribute('aria-pressed',String(r.id===selected));
  row.querySelector('strong')!.textContent=r.name;row.querySelector('.rowState b')!.textContent=statusLabel[r.status];row.querySelector('time')!.textContent=r.last_active?duration(r.last_active):'—';return row;
 });
 if(nodes.length!==children.length||nodes.some((v,i)=>v!==children[i]))list.replaceChildren(...nodes);
 const i=floor.rows.findIndex(r=>r.id===selected),r=floor.rows[i],detail=$('#detail');$('#detail-close').hidden=!r;
 if(!r){if(!detail.querySelector('.empty'))detail.replaceChildren(el('p','empty','Select an agent to see details.'));return;}
 const face=el('div','portrait');face.append(portrait(r,i));
 const who=el('div','who');who.append(el('small',undefined,`DESK ${String(i+1).padStart(2,'0')}`),el('h3',undefined,r.name));
 const identity=el('div','identity');identity.append(face,who);const dl=el('dl');
 const values=[['Status',statusLabel[r.status],'agent-status'],['Model',r.model??'—','agent-model'],['Last active',r.last_active?new Date(r.last_active*1000).toLocaleString():'—','agent-last-active']];
 for(const [key,value,id] of values){const row=el('div'),d=el('dd',key==='Status'?'pill':undefined,value);d.id=id;if(key==='Status'){d.dataset.state=r.status;d.prepend(el('i'));}row.append(el('dt',undefined,key),d);dl.append(row);}
 detail.replaceChildren(identity,dl);
}

async function refresh(){
 try{
  const res=await fetch('/api/state',{cache:'no-store'});if(!res.ok)throw Error();
  const next=await res.json() as {agents:Agent[];extra:number};
  floor={rows:next.agents.slice(0,stations.length),extra:next.extra};
  if(first){selected=floor.rows[0]?.id??null;view?.highlight(selected?stations[0].id:null);first=false;}
  if(selected&&!floor.rows.some(r=>r.id===selected)){selected=null;view?.select(null);}
  draw();
 }catch{announce('Local status unavailable. Retrying.');}
 finally{window.setTimeout(()=>void refresh(),1500);}
}
new MutationObserver(()=>{
 const rot=Number(map.dataset.rotation??3);$('#heading').textContent=`${['N','NE','E','SE','S','SW','W','NW'][rot]} / 0${rot+1}`;
}).observe(map,{attributeFilter:['data-rotation']});
void fetch('/starters/catalog.json').then(r=>r.ok?r.json():null).then((data:{looks:Look[]}|null)=>{if(data)starterCatalog(data.looks);}).catch(()=>{}).finally(()=>void refresh());
