import * as T from 'three';
import {authored,direction,sampleAtlas,sampleActor,transition,validateAtlas,weight,type ClipAtlas,type Pose,type View} from './atlas';
import type {Actor,Clip} from './movement';
import {seatCalibration} from './seating';import {geometry,idleBreath,type Entry} from './registration';
import {floorY} from './layout';
import {MobileAtlas} from './mobile-atlas';

export interface ArtSlot {portrait:string|null;clips:Partial<Record<Clip,ClipAtlas>>;entries:Partial<Record<Clip,Partial<Record<View,Entry>>>>;mirrors:Partial<Record<Clip,Partial<Record<View,boolean>>>>}
export function safeArt(path:string){const u=new URL(path,location.href);if(u.origin!==location.origin||!/^\/(?:starters\/[a-z0-9-]+|custom\/custom-[a-f0-9]{20})\/[a-z0-9-]+\.webp$/.test(u.pathname)||u.search||u.hash)throw Error('Only local art is supported');return u.pathname;}

type Strip=T.Texture<{width:number;height:number}>;
// Both samples share one upright plane and one cutout/depth decision, including during a fade.
// Unassociated RGB is recovered after mixing in premultiplied linear space (no dark transparent rims).
function surface(){
 const material=new T.MeshBasicMaterial({alphaTest:.38,depthTest:true,depthWrite:true,toneMapped:false});
 const uniforms={oldStrip:{value:null as Strip|null},oldCell:{value:new T.Vector4()},newCell:{value:new T.Vector4()},viewMix:{value:1},verticalPin:{value:new T.Vector2(.5,.5)},recallAlpha:{value:1}};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',`#include <map_pars_fragment>
   uniform sampler2D oldStrip;
   uniform vec4 oldCell, newCell;
   uniform vec2 verticalPin;
   uniform float viewMix, recallAlpha;
   vec4 cell(sampler2D strip, vec4 transform, vec2 uv) {
    float x=uv.x*transform.x+transform.y;
    float y=uv.y<verticalPin.x?uv.y/verticalPin.x*verticalPin.y:verticalPin.y+(uv.y-verticalPin.x)/(1.-verticalPin.x)*(1.-verticalPin.y);
    vec4 c=texture2D(strip,vec2(transform.w+clamp(x,0.,1.)*transform.z,y));
    c.a*=step(0.,x)*step(x,1.);
    return vec4(c.rgb*c.a,c.a);
   }`).replace('#include <map_fragment>',`
   vec4 ink=cell(map,newCell,vMapUv);
   if(viewMix<1.) ink=mix(cell(oldStrip,oldCell,vMapUv),ink,viewMix);
   diffuseColor*=vec4(ink.rgb/max(ink.a,0.00001),ink.a);`).replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   if(recallAlpha<1.){
    if(recallAlpha<=0.) discard;
    #ifdef OPAQUE
     // A stable grid on the card, independent of atlas cell, mirror and screen movement.
     vec2 block=floor(vMapUv*vec2(28.,32.));
     float noise=fract(sin(dot(block,vec2(127.1,311.7)))*43758.5453);
     // Bias the cutout toward the feet so the face stays readable a little longer.
     if(mix(noise,1.-(block.y+.5)/32.,.4)>=recallAlpha) discard;
    #else
     // Reduced motion: blend the same silhouette after its normal atlas cutout.
     diffuseColor.a=recallAlpha;
    #endif
   }`);
 };
 return {material,uniforms};
}
export function actorCard(scene:T.Scene,slot:ArtSlot|undefined,soft:T.Texture,load:(url:string)=>Promise<Strip>=url=>new T.TextureLoader().loadAsync(url),mobile?:MobileAtlas){
 if(!slot||!Object.values(slot.clips).some(p=>Object.keys(p.views).length))return null;
 const root=new T.Group(),plane=new T.PlaneGeometry(1,1),{material,uniforms}=surface();
 const card=new T.Mesh(plane,material),shadow=new T.Mesh(plane,new T.MeshBasicMaterial({map:soft,color:0x080c18,transparent:true,opacity:.35,depthWrite:false}));
 card.renderOrder=2;material.polygonOffset=true;material.polygonOffsetFactor=-1;material.polygonOffsetUnits=-1;shadow.rotation.x=-Math.PI/2;root.add(card);scene.add(root,shadow);root.visible=card.visible=shadow.visible=false;
 let paintedSample:ReturnType<typeof sampleActor>=null;const head=new T.Vector3();let feet=0;const {entries,mirrors}=slot;
 const maps=new Map<Clip,Partial<Record<View,Strip>>>(),poses=new Map<Clip,Partial<Record<Pose,ClipAtlas>>>();
 const manifest=new Map<Clip,ClipAtlas>(),pending=new Set<string>(),failed=new Set<string>();let generation=0,disposed=false;
 function prepare(clip:Clip,p:ClipAtlas){
  try{validateAtlas(clip,p);}catch{console.warn('Office: invalid '+clip+' manifest');return;}
  maps.set(clip,{});poses.set(clip,{});manifest.set(clip,p);
  if(!mobile)for(const view of authored)request(clip,view);
 }
 function request(clip:Clip,view:View){
  const p=manifest.get(clip),path=p?.views[view],pose=entries[clip]?.[view]?.pose;
  if(!p||!path||(pose!=='SEATED'&&pose!=='STANDING'))return;
  const ready=maps.get(clip)!,byPose=poses.get(clip)!,key=clip+'/'+view,epoch=generation;
  if(ready[view]||pending.has(key)||failed.has(key))return;pending.add(key);
   const job=async()=>{let t:Strip|undefined;try{
    if(disposed||epoch!==generation)return;
    t=await load(safeArt(path));
    if(disposed||epoch!==generation){if(mobile)t.dispose();return;}
    if(t.image.width!==p.frames*p.frameWidth||t.image.height!==p.frameHeight)throw Error('Unexpected atlas dimensions');
    t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=t.magFilter=T.LinearFilter;
    if(mobile){const compact=mobile.add(t.image,Math.max(1,Math.floor(t.image.width/2)),Math.max(1,Math.floor(t.image.height/2)),()=>{if(ready[view]===compact){delete ready[view];delete byPose[pose]?.views[view];}});t.dispose();if(!compact)return;ready[view]=compact;}
    else ready[view]=t;
    (byPose[pose]??={...p,views:{}}).views[view]=path;
   }catch{t?.dispose();if(!disposed&&epoch===generation){failed.add(key);console.warn('Office: unusable '+clip+' '+view+' strip');}}finally{if(epoch===generation)pending.delete(key);}};
   if(mobile)mobile.enqueue(job);else void job();
 }
 for(const [clip,p] of Object.entries(slot.clips))prepare(clip as Clip,p);
 let fade:ReturnType<typeof transition>=null,previous:Clip|null=null;
 function hide(){mobile?.use(card);paintedSample=null;fade=null;root.visible=card.visible=shadow.visible=false;return false;}
 return {root,card,shadow,head,dispose(){disposed=true;mobile?.use(card);if(mobile)for(const ready of maps.values())for(const t of Object.values(ready))mobile.remove(t);scene.remove(root,shadow);plane.dispose();material.dispose();shadow.material.dispose();},restoreAtlases(){if(mobile){generation++;pending.clear();hide();material.map=null;uniforms.oldStrip.value=null;}},get sample(){return paintedSample;},get feet(){return feet;},faceBearing(clip:Clip|null,seated:boolean){
 const loaded=clip&&maps.get(clip);return !loaded?null:loaded['front-three-quarter']?3*Math.PI/4:loaded.front?Math.PI-Math.PI/18:null;
 },update(a:Actor,azimuth:number,now=performance.now()/1000,reducedMotion=false){
  const requested=a.clip;if(!requested){mobile?.use(card);return hide();}
  if(mobile){
   const look=(clip:Clip,pose:Pose)=>{const p=manifest.get(clip);if(!p)return;const views:ClipAtlas['views']={};for(const v of authored)if(entries[clip]?.[v]?.pose===pose&&!failed.has(clip+'/'+v)&&p.views[v])views[v]=p.views[v];return {...p,views};};
   const desired=sampleActor(requested,a.seated,azimuth,a.backYaw,a.clipTime,look);
   if(desired)request(desired.clip,desired.view);
   // Warm the next standing pose while seated, so a status change doesn't show a vacant seat.
   for(const clip of ['walk','idle'] as const){const p=look(clip,'STANDING');if(p){const next=sampleAtlas(p,azimuth,a.backYaw,0);if(next)request(clip,next.view);}}
  }
  uniforms.recallAlpha.value=a.alpha;const blend=reducedMotion&&a.alpha<1;
  if(material.transparent!==blend){material.transparent=blend;material.needsUpdate=true;}
  const sample=sampleActor(requested,a.seated,azimuth,a.backYaw,a.clipTime,(clip,pose)=>poses.get(clip)?.[pose]);
  if(!sample)return hide();
  const c=sample.clip,p=slot.clips[c]!,ready=maps.get(c)!;
  if(c!==previous){previous=c;fade=null;}
  fade=transition(fade,sample.sector,now)!;
  const prev=direction(fade.from),canBlend=!!ready[prev.view],old=canBlend?prev:{...sample};old.mirror=old.mirror!==(!!mirrors[c]?.[old.view]);sample.mirror=sample.mirror!==(!!mirrors[c]?.[sample.view]);const oldPivot=old.mirror?1-p.pivot[0]:p.pivot[0],newPivot=sample.mirror?1-p.pivot[0]:p.pivot[0];
  // Union of the two registered cards. An off-centre painted pivot stays on its seat/foot even across a flip.
  const left=-Math.max(oldPivot,newPivot),extent=1-Math.min(oldPivot,newPivot)-left;
  const inset=.5/(p.frames*p.frameWidth),span=1/p.frames-2*inset,origin=sample.frame/p.frames+inset;
  function cell(u:T.Vector4,pivot:number,mirror:boolean){u.set(extent,left+pivot,mirror?-span:span,origin+(mirror?span:0));}
  cell(uniforms.oldCell.value,oldPivot,old.mirror);cell(uniforms.newCell.value,newPivot,sample.mirror);
  material.map=ready[sample.view]!;// Only blend matching registrations.
  const src=entries[c]?.[old.view],dst=entries[c]![sample.view]!,from=src?.f[sample.frame],to=dst.f[sample.frame];uniforms.viewMix.value=canBlend&&from&&src&&src.pose===dst.pose&&Math.abs(from[0]-to[0])<3&&Math.abs(from[1]-to[1])<3&&Math.abs((src.seat??from[1])-(dst.seat??to[1]))<3?weight(fade,now):1;
  if(mobile){const live=ready[sample.view],prior=ready[old.view];if(live)mobile.use(card,...(uniforms.viewMix.value<1&&prior?[live,prior]:[live]));}
  uniforms.oldStrip.value=uniforms.viewMix.value<1?ready[old.view]!:ready[sample.view]!;
  const entry=dst,sitting=entry.pose==='SEATED',cal=seatCalibration,at=sitting?a.anchor:a.position;
  const g=geometry(entry,sample.frame,sitting?a.y:null,floorY(at),requested==='idle'?idleBreath(now+a.idlePhase):1);
  // Slide toward the backrest only as the camera comes round behind; front and side views keep the lip pin.
  const rest=sitting?(a.seatRest??0)*Math.min(1,Math.max(0,1.42*Math.cos(azimuth-a.backYaw))):0;
  const w=g.sx*p.frameWidth,upper=g.pin*g.sy,lower=(p.frameHeight-g.pin)*g.leg,h=upper+lower;
  uniforms.verticalPin.value.set(T.MathUtils.clamp(lower/h,.00001,.99999),T.MathUtils.clamp((p.frameHeight-g.pin)/p.frameHeight,.00001,.99999));root.position.set(at.x+(sitting?cal.x+Math.sin(azimuth)*cal.camera+Math.sin(a.backYaw)*rest:0),g.base,at.z+(sitting?-cal.z+Math.cos(azimuth)*cal.camera+Math.cos(a.backYaw)*rest:0));root.rotation.y=azimuth;
  card.scale.set(w*extent,h,1);card.position.set((left+extent/2)*w,(upper-lower)/2,0);const hx=((sample.mirror?p.frameWidth-g.headX:g.headX)/p.frameWidth-newPivot)*w;
  head.set(root.position.x+Math.cos(azimuth)*hx,g.head,root.position.z-Math.sin(azimuth)*hx);feet=g.feet;
  shadow.position.set(at.x,floorY(at)+.004,at.z);shadow.scale.set(.78,.53,1);shadow.material.opacity=.35*a.alpha;root.visible=card.visible=shadow.visible=true;paintedSample=sample;return true;
 }};
}
