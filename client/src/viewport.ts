import * as T from 'three';
import {mobileGraphics} from './mobile-atlas';
import {bounds,scenery} from './layout';import {campus} from './campus';import {stations,statusLabel,duration,type Floor} from './data';
// A station's yaw describes its back; this azimuth looks across the desks at faces.
const quarter=Math.PI/2,base=3*Math.PI/4,homePitch=35*Math.PI/180,limit=T.MathUtils.clamp;
export interface Options {low:boolean;particles:boolean}
export function makeViewport(el:HTMLElement,get:(seconds?:number)=>Floor,opts:Options,onPick:(id:string|null)=>void,onManual:()=>void,chosen:string|null=null){
 const renderer=new T.WebGLRenderer({antialias:!mobileGraphics(),alpha:false,powerPreference:'high-performance'});renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
 const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','Office. Drag to orbit, or right-drag to pan. On touch, drag to pan and twist with two fingers to rotate. Pinch or scroll to zoom. Q and E turn 45 degrees. Escape returns from a station.');el.prepend(canvas);
 const backdrop=new T.Color(getComputedStyle(el).getPropertyValue('--hq-canvas').trim());
 const scene=new T.Scene(),roomColor=backdrop.clone();scene.background=roomColor;scene.fog=new T.FogExp2(backdrop.clone(),.004);const camera=new T.OrthographicCamera(-20,20,20,-20,.1,160);const world=campus(scene);
 const nightBackdrop=new T.Color('#1e2432');
 const labels=document.createElement('div');labels.className='labels';el.append(labels);el.style.touchAction='none';const tags=stations.map((s,i)=>{const b=document.createElement('button');b.dataset.station=s.id;b.className='mapTag name-tag';b.hidden=true;b.setAttribute('aria-label','Inspect agent');b.innerHTML='<i></i><strong></strong><small></small><em></em>';b.addEventListener('click',e=>{if(e.detail===0)onPick(s.id);});labels.append(b);return b;});
 let w=1,h=1,angle=base,angleTo=base;const pitch=homePitch;let span=28,wanted=28,view='all',lastLow=!opts.low;const target=new T.Vector3(scenery.plinthBase.x,.65,scenery.plinthBase.z),look=target.clone();const dir=new T.Vector3(),proj=new T.Vector3();let lastClock=performance.now(),raf=0;
 // Frame the usable studio rather than the decorative plinth and its margins.
 // In portrait the base may crop at its edges; the desk and lounge stay in frame.
 function allSpan(){const x=bounds.right-bounds.left,z=bounds.front-bounds.back;
  const c=Math.abs(Math.cos(angleTo)),s=Math.abs(Math.sin(angleTo));
  return Math.max((s*x+c*z)*Math.sin(pitch)+3.15*Math.cos(pitch),(c*x+s*z)*1.015*h/w);
 }
 let fastPhone=false,qualityAfter=0,lastLight=-1,lastLabels=-Infinity;
 // Desktop multisampling costs more per pixel than the mobile render path.
 // Keep the drawing buffer near one megapixel; DOM labels stay sharp at CSS resolution.
 function setOpt(){const phone=mobileGraphics(),pixels=phone?1_320_000:1_000_000;
  const dpr=Math.min(window.devicePixelRatio||1,opts.low?1:fastPhone?.95:1.5,Math.sqrt(pixels/(w*h)),4096/Math.max(w,h));
  renderer.setDrawingBufferSize(w,h,dpr);
  const shadows=!phone&&!opts.low;if(shadows!==renderer.shadowMap.enabled){renderer.shadowMap.enabled=shadows;renderer.shadowMap.needsUpdate=shadows;}lastLow=opts.low;
 }
 function resize(){const r=el.getBoundingClientRect();if(r.width<2||r.height<2)return;w=r.width;h=r.height;setOpt();if(view==='all')wanted=allSpan();}new ResizeObserver(resize).observe(el);resize();span=wanted;
 const back=document.createElement('button');back.id='returnView';back.type='button';back.textContent='← Return';back.title='Return to previous camera (Esc)';back.hidden=true;el.after(back);
 let share:((canvas:HTMLCanvasElement)=>void)|undefined;
 let prior:{angle:number;pitch:number;at:T.Vector3;span:number;view:string}|null=null;
 function clearReturn(){prior=null;back.hidden=true;}
 function restore(){if(!prior)return;angleTo=prior.angle;target.copy(prior.at);view=prior.view;wanted=view==='all'?allSpan():prior.span;orbitDue=Infinity;snapAt=-Infinity;clearReturn();}back.onclick=()=>onPick(null);
 const snap45=(a:number)=>Math.round(a/(Math.PI/4))*Math.PI/4;
 let orbitDue=Infinity,snapFrom=0,snapAt=-Infinity;
 function settle(now:number){orbitDue=Infinity;snapFrom=angle;snapAt=now;angleTo=snap45(angleTo);if(view==='all')wanted=allSpan();}
 function turn(n:number,auto=false){if(!auto)onManual();snapAt=-Infinity;orbitDue=Infinity;angleTo=snap45(angleTo)+n*quarter/2;if(view==='all')wanted=allSpan();}
 function fit(manual=true){if(manual)onManual();clearReturn();view='all';target.set(scenery.plinthBase.x,.65,scenery.plinthBase.z);wanted=allSpan();}
 function select(id:string|null){if(id===null){chosen=null;restore();return;}const i=stations.findIndex(s=>s.id===id);if(i<0)return;onManual();prior??={angle:angleTo,pitch:pitch,at:target.clone(),span:wanted,view};back.hidden=false;chosen=id;
  const bearing=world.cast.faceBearing(i),face=bearing!==null;view=(face?'face:':'seat:')+id;
  // Seated artwork bearings are relative to the occupied seat, not the room.
  const yaw=world.cast.backYaw(i),desired=snap45(bearing===null?yaw+base:bearing+(world.cast.seated(i)?yaw:0));angleTo=angle+Math.atan2(Math.sin(desired-angle),Math.cos(desired-angle));
  wanted=face?Math.max(3.4,2.6*h/w):Math.max(6.9,9*h/w);const a=world.anchors[i];target.set(a.x,face?a.y-.52:a.y*.49,a.z);
 }
 function zoom(f:number,manual=true){if(manual)onManual();if(!prior)view='custom';wanted=limit(wanted*f,2.8,Math.max(55,allSpan()*1.7));}
 function pan(dx:number,dy:number){view='custom';const k=span/h;target.x=limit(target.x+(-dx*Math.cos(angle)-dy*Math.sin(angle)/Math.sin(pitch))*k,bounds.left,bounds.right);target.z=limit(target.z+(dx*Math.sin(angle)-dy*Math.cos(angle)/Math.sin(pitch))*k,bounds.back,bounds.front);}
 const active=new Map<number,{x:number;y:number}>();let multi=false,drag=false,right=false,touch=false,startX=0,startY=0;
 function pair(){const [a,b]=Array.from(active.values()),dx=b.x-a.x,dy=b.y-a.y;return {d:Math.hypot(dx,dy),angle:Math.atan2(dy,dx),x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
 let pressedStation:string|undefined;
 el.oncontextmenu=e=>e.preventDefault();
 // Capture on the common surface: a second finger may land on a projected label.
 el.onpointerdown=e=>{
  const finger=e.pointerType==='touch';
  if(e.pointerType==='mouse'&&e.button!==0&&e.button!==2||active.size&&(active.size>=2||!touch||!finger))return;
  onManual();el.setPointerCapture(e.pointerId);active.set(e.pointerId,{x:e.clientX,y:e.clientY});qualityAfter=performance.now()+650;
  if(active.size===1){pressedStation=(e.target as Element).closest<HTMLElement>('[data-station]')?.dataset.station;touch=finger;multi=false;right=e.button===2;drag=false;startX=e.clientX;startY=e.clientY;}
  else{multi=true;orbitDue=Infinity;snapAt=-Infinity;}
 };
 el.onpointermove=e=>{
  const prev=active.get(e.pointerId);if(!prev)return;const old=active.size===2?pair():null;
  active.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(old){
   const now=pair();if(now.d<8||old.d<8)return;
   const delta=now.angle-old.angle;
   // Screen Y grows down, so a positive finger delta is clockwise. Positive yaw turns the scene the same way.
   // Unwrap the ±π seam; keep the exact touch angle on release.
   angleTo+=Math.atan2(Math.sin(delta),Math.cos(delta));pan(now.x-old.x,now.y-old.y);zoom(old.d/now.d,false);return;
  }
  const passed=Math.hypot(e.clientX-startX,e.clientY-startY)>3;if(!drag&&!passed)return;
  const dx=e.clientX-(drag?prev.x:startX),dy=e.clientY-(drag?prev.y:startY);drag=true;
  if(touch||right)pan(dx,dy);
  else{orbitDue=performance.now()+400;snapAt=-Infinity;angleTo-=dx*2*Math.PI/w;if(view==='all')wanted=allSpan();}
 };
 function end(e:PointerEvent,cancel=false){if(!active.has(e.pointerId))return;if(!cancel&&!right&&!drag&&!multi&&Math.hypot(e.clientX-startX,e.clientY-startY)<=3){if(pressedStation)onPick(pressedStation);else{const b=canvas.getBoundingClientRect();const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-b.left)/w*2-1,1-(e.clientY-b.top)/h*2),camera);const hit=ray.intersectObjects([...world.cast.picks,...world.picks].filter(p=>p.visible))[0];onPick(hit?.object.userData.id??null);}}active.delete(e.pointerId);
  const other=active.values().next().value;if(other){startX=other.x;startY=other.y;drag=false;}
  else if(drag&&!right&&!touch)settle(performance.now());
 }el.onpointerup=e=>end(e);el.onpointercancel=e=>end(e,true);el.onlostpointercapture=e=>end(e,true);
 el.addEventListener('wheel',e=>{e.preventDefault();qualityAfter=performance.now()+650;zoom(Math.exp(limit(e.deltaY,-240,240)*.0018));},{passive:false});window.addEventListener('keydown',e=>{if(e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||document.querySelector('dialog[open]'))return;const k=e.key.toLowerCase();if(k==='escape'&&chosen!==null){e.preventDefault();onPick(null);}if(k==='e'||k==='q'){e.preventDefault();turn(k==='e'?1:-1);}});
 const recovery=document.createElement('p');recovery.className='glError';recovery.setAttribute('role','status');recovery.textContent='The 3D view is recovering. If it stays blank, reopen the office tab.';recovery.hidden=true;el.append(recovery);
 function frame(now:number){raf=requestAnimationFrame(frame);if(document.hidden||!el.clientWidth||!el.clientHeight)return;const dt=limit((now-lastClock)/1000,0,.25);lastClock=now;
 if(active.size&&drag||active.size===2)qualityAfter=now+650;
 const fast=mobileGraphics()&&now<qualityAfter;if(fast!==fastPhone||lastLow!==opts.low){fastPhone=fast;setOpt();}
 const snap=get(),k=1-Math.exp(-dt*8);
 if(now>=orbitDue)settle(now);
 if(Number.isFinite(snapAt)){const u=Math.min(1,(now-snapAt)/350);angle=snapFrom+(angleTo-snapFrom)*(u*u*(3-2*u));if(u>=1)snapAt=-Infinity;}else angle=T.MathUtils.lerp(angle,angleTo,k);
 world.update(now/1000,angle,snap,opts.particles,opts.low||fastPhone);
 if(view==='seat:'+chosen||view==='face:'+chosen){const p=world.anchors[stations.findIndex(s=>s.id===chosen)];target.set(p.x,view.startsWith('face:')?p.y-.52:p.y*.49,p.z);}
 look.lerp(target,k);span=T.MathUtils.lerp(span,wanted,k);// In a tight portrait, clip workstations in the intervening row, not the selected desk.
 camera.near=view.startsWith('face:')&&span<5?44.55:.1;camera.top=span/2;camera.bottom=-span/2;camera.right=span/2*w/h;camera.left=-camera.right;camera.updateProjectionMatrix();dir.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch));camera.position.copy(look).addScaledVector(dir,47);camera.lookAt(look);camera.updateMatrixWorld();
 world.sightlines(camera,now/1000);world.lod(view==='all'||span>18||fastPhone);
 if(lastLight!==world.lighting.daylight){lastLight=world.lighting.daylight;roomColor.copy(backdrop).lerp(nightBackdrop,1-lastLight);scene.fog!.color.copy(roomColor);}
 renderer.render(scene,camera);
 if(share){share(canvas);share=undefined;}
 // Projection labels are outside the drawing buffer. They do not need a layout pass every frame.
 if(now-lastLabels<30)return;lastLabels=now;
 const heads=world.anchors.map((a,i)=>{proj.copy(a).project(camera);const {actor,painted}=world.cast.subject(i),alpha=actor?.alpha??1;return {x:(proj.x+1)*w/2,y:(1-proj.y)*h/2,paint:painted&&alpha>0,alpha};});
 const used:{l:number;r:number;t:number;b:number}[]=[];for(const i of stations.map((_,i)=>i).sort((a,b)=>Number(stations[b].id===chosen)-Number(stations[a].id===chosen))){const tag=tags[i],r=snap.rows[i],{x,y,paint,alpha}=heads[i];tag.hidden=!paint||!r;if(!r)continue;
   tag.dataset.profile=r.id;tag.dataset.state=r.status;tag.dataset.clip=world.cast.subject(i).actor?.clip??'';
   const sample=world.cast.sample(i);tag.dataset.decoded=String(!!sample);tag.dataset.sampledClip=sample?.clip??'';tag.dataset.sector=sample?String(sample.sector):'';tag.dataset.view=sample?.view??'';tag.dataset.mirrored=String(!!sample?.mirror);tag.dataset.animFrame=sample?String(sample.frame):'';
   if(!paint)continue;tag.style.opacity=alpha<1?String(alpha):'';tag.classList.toggle('picked',chosen===stations[i].id);
   tag.setAttribute('aria-label','Inspect '+r.name);tag.querySelector('strong')!.textContent=r.name;
   tag.querySelector('small')!.textContent=statusLabel[r.status]+(r.last_active?' · '+duration(r.last_active):'');
   const width=tag.offsetWidth,height=tag.offsetHeight;let placed=false;
   // Prefer the vertical stack over the agent; on compact and phone views a
   // second row can project onto it. Try the nearest side slots before hiding.
   const gaps=[5,12,21,30,39],xSlots=view==='all'?[0,-.55,.55,-1,1,-1.5,1.5]:[0];
   placement:for(const offset of xSlots)for(const gap of gaps){
    const cx=x+width*offset,l=cx-width/2,r=l+width,b=y-gap,t=b-height;
    if(l<0||r>w||t<0||b>h||heads.some((p,j)=>i!==j&&p.paint&&p.x>=l-3&&p.x<=r+3&&p.y>=t-3&&p.y<=b+3)||used.some(q=>l<q.r+.8&&r>q.l-.8&&t<q.b+.8&&b>q.t-.8))continue;
    used.push({l,r,t,b});tag.style.transform=`translate(${cx.toFixed(1)}px,${b.toFixed(1)}px) translate(-50%,-100%)`;placed=true;break placement;
   }
   tag.hidden=!placed;}
 el.dataset.rotation=String(T.MathUtils.euclideanModulo(Math.round(angle/(quarter/2)),8));el.dataset.angle=(T.MathUtils.radToDeg(angle-base)).toFixed(2);el.dataset.pitch=T.MathUtils.radToDeg(pitch).toFixed(2);el.dataset.target=`${look.x.toFixed(2)},${look.z.toFixed(2)}`;el.dataset.span=span.toFixed(2);el.dataset.view=view;el.dataset.quality=fastPhone?'gesture':'full';el.dataset.frame=String(renderer.info.render.frame);
 }
 raf=requestAnimationFrame(frame);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(raf);recovery.hidden=false;});
 canvas.addEventListener('webglcontextrestored',()=>{world.cast.restoreAtlases();renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;setOpt();lastClock=performance.now();recovery.hidden=true;raf=requestAnimationFrame(frame);});
 return {turn,fit,select,zoom,highlight:(id:string|null)=>{chosen=id;},share:(f:typeof share)=>{share=f;}};
}
