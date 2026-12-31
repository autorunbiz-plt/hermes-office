import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {stations,type Floor} from './data';
import {rails,plants,furniture,deskSide,chairOffset,deskWidth,deskDepth,coffee,loungeSofa,sofaUpholstery,decks,highTops,floorY,floorStrips,scenery,bounds,cutawayWalls,perimeter,perimeterSill,sideAxis,inward,deskKeepsake,homeDecor,roomExit,type WallClass} from './layout';
import {occupants} from './occupants';
import {localClockLighting,type ClockLighting} from './lighting';
const lum=(c:{r:number;g:number;b:number})=>.2126*c.r+.7152*c.g+.0722*c.b;
const frame='#f4f4f2', ink='#364049', cyan='#77e7f7', wood='#cbb99b';
export function campus(scene:T.Scene){
 const cube=new T.BoxGeometry(), cylinder=new T.CylinderGeometry(.5,.5,1,12), leaf=new T.SphereGeometry(.5,6,4), taper=new T.CylinderGeometry(.5,.39,1,10);
 const shell=new T.MeshStandardMaterial({roughness:.56,metalness:.08});const satin=new T.MeshStandardMaterial({roughness:.86});const luminous=new T.MeshBasicMaterial();const glass=new T.MeshPhysicalMaterial({color:0xc5d0d6,roughness:.58,transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide});
 const coated=new T.MeshStandardMaterial({roughness:.36,metalness:.08});
 const fabric=new T.MeshStandardMaterial({roughness:1});
 // The close-up backrest reads as woven fabric without alpha holes that change sprite occlusion.
 const meshBack=fabric.clone();
 meshBack.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 weave;').replace('#include <begin_vertex>','#include <begin_vertex>\nweave=uv;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 weave;').replace('#include <color_fragment>',`#include <color_fragment>
   vec2 threads=weave*vec2(38.,44.);vec2 filterWidth=fwidth(threads);
   float crosshatch=sin(threads.x*6.2832)*sin(threads.y*6.2832);
   diffuseColor.rgb*=.98+.21*crosshatch*(1.-smoothstep(.18,.48,max(filterWidth.x,filterWidth.y)));`);
 };
 const cushion=satin.clone();cushion.depthWrite=false; // cushion is behind the leg layer; the separately drawn backrest still writes depth
 type Batches=Map<T.BufferGeometry,Map<T.Material,{matrix:T.Matrix4;color:T.Color}[]>>;
 const fixed:Batches=new Map(),walls=new Map<WallClass,{root:T.Group;batches:Batches}>();let batches=fixed;
 const plantGroups:{root:T.Group;batches:Batches;box:T.Box3}[]=[];
 function wallBatch(key:WallClass,draw:(root:T.Group)=>void){
  let entry=walls.get(key);if(!entry){const root=new T.Group();root.name=key;scene.add(root);walls.set(key,entry={root,batches:new Map()});}
  batches=entry.batches;draw(entry.root);batches=fixed;
 }
 const keycaps=new T.BoxGeometry();const item=new T.Object3D(),detailMeshes:T.InstancedMesh[]=[];
 function form(geo:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,c:string,rx=0,ry=0,rz=0,glow=0){item.position.set(x,y,z);item.scale.set(w,h,d);item.rotation.set(rx,ry,rz);item.updateMatrix();if(!batches.has(geo))batches.set(geo,new Map());const by=batches.get(geo)!;if(!by.has(mat))by.set(mat,[]);const color=new T.Color(c);if(mat===luminous)color.multiplyScalar(glow?glow/lum(color):1.7);by.get(mat)!.push({matrix:item.matrix.clone(),color});}
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,mat:T.Material=shell)=>form(cube,mat,x,y,z,w,h,d,c);
 const bevels=new Map<string,T.BufferGeometry>();
 function round(x:number,y:number,z:number,w:number,h:number,d:number,radius:number,c:string,mat:T.Material=satin,ry=0){
  const key=[w,h,d,radius].join('/');let geo=bevels.get(key);
  if(!geo){geo=new RoundedBoxGeometry(w,h,d,1,radius);bevels.set(key,geo);}
  form(geo,mat,x,y,z,1,1,1,c,0,ry);
 }
 const cyl=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,mat:T.Material=shell)=>form(cylinder,mat,x,y,z,w,h,d,c);
 const neon=(x:number,y:number,z:number,w:number,h:number,d:number,c:string)=>box(x,y,z,w,h,d,c,luminous);
 // HDR targets are linear luminance, not arbitrary sRGB multipliers; indicator LEDs remain below bloom.
 const light=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,power:number)=>form(cube,luminous,x,y,z,w,h,d,c,0,0,0,power);
 const led='#9cced6',railGlow=1.42,warm='#ffcb8e',sky='#ffecd0';
 const grad=document.createElement('canvas');grad.width=grad.height=64;const g=grad.getContext('2d')!;const f=g.createRadialGradient(32,32,0,32,32,32);f.addColorStop(0,'#fff');f.addColorStop(.4,'#ffffffc0');f.addColorStop(1,'#fff0');g.fillStyle=f;g.fillRect(0,0,64,64);const soft=new T.CanvasTexture(grad);const plane=new T.PlaneGeometry(1,1);const pools:Record<string,T.Material>={};function pool(x:number,y:number,z:number,w:number,d:number,col:string,op:number,batched=false){const key=col+op;const mat=pools[key]??=new T.MeshBasicMaterial({map:soft,color:col,transparent:true,opacity:op,depthWrite:false,blending:col==='#000000'?T.NormalBlending:T.AdditiveBlending});if(batched){form(plane,mat,x,y,z,w,d,1,'#ffffff',-Math.PI/2);return;}const m=new T.Mesh(plane,mat);m.rotation.x=-Math.PI/2;m.scale.set(w,d,1);m.position.set(x,y,z);scene.add(m);}
 // All grounded furniture shares one procedural contact-shadow batch, including in low mode.
 const contactMat=new T.MeshBasicMaterial({map:soft,transparent:true,opacity:.43,depthWrite:false,toneMapped:false});
 const contact=(x:number,y:number,z:number,w:number,d:number)=>form(plane,contactMat,x,y+.004,z,w,d,1,'#1a1918',-Math.PI/2);
 // A shared soft spill decal replaces extra lights and their shadow cost.
 const washMat=new T.MeshBasicMaterial({map:soft,transparent:true,opacity:.17,depthWrite:false,toneMapped:false});
 const underDesk=(x:number,y:number,z:number)=>form(plane,washMat,x,y+.005,z,1.67,.79,1,'#76eafa',-Math.PI/2);
 // Raised service plinth, exposed fascias, utility grilles and a central unobstructed concourse.
 const slab=scenery.plinthTop,base=scenery.plinthBase;
 round(base.x,-.57,base.z,base.w,1.06,base.d,.17,'#33363c',shell);
 round(slab.x,-.081,slab.z,slab.w,.122,slab.d,.046,'#5b5f65',satin);
 for(let x=Math.ceil(bounds.left);x<bounds.right;x++)box(x,-.009,slab.z,.010,.013,slab.d-.55,'#c2c7cc');
 for(let z=Math.ceil(bounds.back);z<bounds.front;z++)box(slab.x,-.009,z,slab.w-.30,.013,.010,'#c2c7cc');
 function deck(x:number,z:number,w:number,d:number,c:string){box(x,.031,z,w,.09,d,'#c2c8ce');box(x,.085,z,w-.12,.025,d-.12,'#'+new T.Color(c).lerp(new T.Color('#dce0e4'),.49).getHexString());}
 for(const [x,z,w,d,color] of decks){
  deck(x,z,w,d,color);
  for(let dx=-Math.floor(w/2);dx<=Math.floor(w/2);dx++)box(x+dx,.100,z,.012,.005,d-.13,'#bfc3c4',satin);
  for(let dz=-Math.floor(d/2);dz<=Math.floor(d/2);dz++)box(x,.100,z+dz,w-.13,.005,.012,'#bfc3c4',satin);
 }
 for(const z of scenery.concourseTrimZ)box(slab.x,.012,z,slab.w-.58,.024,.1,'#a3acb4');
 for(const {x,y,z,w,h,d} of floorStrips()){
  // Thin aluminum channel seats the diffuser; the raised top face has its own depth.
  box(x,y-.027,z,w+.016,.05,d+.022,'#a3acb4',satin);
  light(x,y,z,w,h,d,cyan,1.88);
 }
 // Segmented glass dividers: front gaps are intentional access points.
 function rail(x1:number,z1:number,x2:number,z2:number,height:number){
  const horiz=z1===z2,len=Math.abs(horiz?x2-x1:z2-z1),w=horiz?len:.07,d=horiz?.07:len,x=(x1+x2)/2,z=(z1+z2)/2,wall=height>1.6,y=wall?.2:.11;
  box(x,wall?.17:.16,z,w+.09,wall?.17:.10,d+.09,frame);
  wallBatch(horiz?'interiorH':'interiorV',()=>{
   box(x,y+height/2,z,w,height,d,'#ffffff',glass);
   form(cube,luminous,x,y+height+(wall?.02:0),z,horiz?len+.03:.035,.02,horiz?.035:len+.03,led,0,0,0,railGlow);
   const n=Math.ceil(len/2.65);for(let i=0;i<=n;i++){const u=i/n;box(x1+(x2-x1)*u,y+height/2+(wall?.02:0),z1+(z2-z1)*u,.075,height+(wall?.08:0),.075,frame);}
  });
 }
 // The divider ends meet the new exterior glazing only beyond the walking envelope.
 for(const [x,z,X,Z,,h] of rails){
  rail(x<bounds.left?perimeter.west:x,z<bounds.back?perimeter.north:z,
       X>bounds.right?perimeter.east:X,Z>bounds.front?perimeter.south:Z,h);
 }
 // Each run shares a perimeter batch. Only near edges cut away; floor light stays put.
 const windowGlass=new T.MeshBasicMaterial({transparent:true,opacity:.31,depthWrite:false,toneMapped:false});
 const daylightGlass=new T.MeshBasicMaterial({transparent:true,opacity:.67,depthWrite:false,toneMapped:false});
 type Pane=(u:number,y:number,w:number,h:number,d:number,c:string,mat?:T.Material,inset?:number,glow?:number)=>void;
 const sillY=.085,sillHeight=.208;
 const mullions=new Set<string>();
 function windowBand({edge,stops,daylight,niche,accent}:typeof scenery.windows[number],band:number){
  const side=sideAxis(edge),axis=perimeter[edge],dir=inward(edge);
  const pane:Pane=(u,v,w,h,d,c,m=satin,inset=0,glow=0)=>form(cube,m,side?axis+dir*inset:u,v,side?u:axis+dir*inset,side?d:w,h,side?w:d,c,0,0,0,glow);
  const first=stops[0],last=stops[stops.length-1],mid=(first+last)/2;
  wallBatch(edge,()=>{
   pane(mid,3.04,last-first,.075,.14,'#f9f9f7');
   for(const stop of stops){
    const key=`${edge}/${stop}`;if(mullions.has(key))continue;mullions.add(key);
    pane(stop,1.59,.070,2.91,.115,'#fafaf8');
   }
   for(let i=0;i<stops.length-1;i++){
    const start=stops[i],end=stops[i+1],u=(start+end)/2,step=end-start;
    const raised=i===niche,sill=raised?1.19:.39,sun=daylight.includes(i);
   if(edge==='north'&&i===stops.length-2){
    const x=roomExit.x,left=x-.58,right=x+.58;
    for(const [l,r] of [[start,left],[right,end]])if(r>l)pane((l+r)/2,1.515,r-l,2.93,.09,'#d8d9d6');
    pane(x,2.66,1.16,.64,.15,frame);pane(x,1.22,1.08,2.25,.045,'#273143',satin,-.07);
    pane(x,2.25,1.20,.10,.21,frame,satin,.04);
    for(const jamb of [left,right])pane(jamb,1.18,.09,2.26,.22,frame,satin,.04);
    continue;
   }
    if(!raised)pane(u,.275,step-.07,.176,.09,'#ebece8');
    pane(u,sill,step,.06,.15,frame);
    pane(u,(3.02+sill)/2,step-.07,3.02-sill-.03,.024,sun?'#fff8eb':'#dceff5',sun?daylightGlass:windowGlass);
    if(sun){
    pane(u,2.67,step-.083,.60,.038,'#ded4c1',satin,.047);
    for(let j=0;j<6;j++)pane(u,2.42+j*.092,step-.10,.014,.013,'#d1c5b1',satin,.071);
   }
   if(sun)pane(u,2.964,step-.16,.055,.028,sky,luminous,.091,1.68);
   }
   // A wordless clock and one landscape relief on the two far edges at the opening bearing.
   if(accent==='clock'){
    const u=(stops[1]+stops[2])/2,y=2.19,x=axis+.11;
    pane(u,y,.27,.28,.126,wood,satin,.063);
    form(cylinder,satin,x,y,u,.66,.081,.66,wood,0,0,Math.PI/2);
    form(cylinder,satin,x+.047,y,u,.56,.020,.56,'#f7f0e3',0,0,Math.PI/2);
    for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])form(cube,satin,x+.06,y+.22*Math.cos(a),u+.22*Math.sin(a),.008,.040,.018,ink,a);
    for(const [a,h] of [[-.98,.15],[.54,.20]])form(cube,satin,x+.065,y+h/2*Math.cos(a),u+h/2*Math.sin(a),.012,h,.020,ink,a);
   }
   if(accent==='print'){
    const u=(stops[2]+stops[3])/2,y=1.91;
    pane(u,y,1.06,.88,.12,'#645042',satin,.049);
    pane(u,y,.98,.80,.013,'#f4ecde',satin,.113);
    pane(u,y-.028,.80,.58,.009,'#d7c2a9',satin,.124);
    pane(u-.15,y-.13,.50,.19,.010,'#879b8c',satin,.132);
    pane(u+.19,y+.018,.40,.24,.011,'#a77c66',satin,.140);
    pane(u+.025,y-.246,.74,.066,.011,'#637e78',satin,.148);
   }
  });
  for(let i=0;i<stops.length-1;i++){
   const lo=stops[i],hi=stops[i+1],u=(lo+hi)/2,step=hi-lo;
   if(i!==niche)pane(u,sillY,step,sillHeight,perimeterSill,frame);
   if(!daylight.includes(i))continue;
   const px=side?axis+dir*2.05:u,pz=side?u:axis+dir*2.12;
   pool(px,floorY({x:px,z:pz})+.011,pz,side?4.40:step*1.30,side?step*1.30:4.45,'#ffce89',.42,true);
  }
 }
 // One shared five-panel curve for each screen and its matching shallow housing.
 const bend=(x:number)=>.16*x*x;
 const bendGeometry=<G extends T.BufferGeometry>(geometry:G)=>{const p=geometry.getAttribute('position');for(let j=0;j<p.count;j++)p.setZ(j,p.getZ(j)+bend(p.getX(j)));geometry.computeVertexNormals();return geometry;};
 const mw=.84,mh=.278,stand=furniture.monitor.stand;
 const screenGeo=bendGeometry(new T.PlaneGeometry(mw-.024,mh-.026,7,1));
 const screenCase=bendGeometry(new T.BoxGeometry(mw,mh,.034,7,1,1));
 const screens:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[]=[];const picks:T.Mesh[]=[];const anchors:T.Vector3[]=[];
 const screenFrag=`varying vec2 u; uniform float tick,seq,on;uniform vec3 hue;void main(){
 vec2 p=u;float y=p.y*13.+tick*.85;float dash=step(.22,fract(p.x*24.+floor(y)*.31+seq));float line=step(.76,fract(y));
 float sidebar=step(p.x,.13)*.38;float wave=.54+.13*sin(14.*p.x+seq+tick*2.2);float graph=(1.-smoothstep(.012,.039,abs(p.y-wave)))*step(.34,p.x);
 float grid=step(.94,fract(p.x*12.))*.07+step(.94,fract(p.y*8.))*.07;float pulse=.91+.09*sin(tick*1.8+seq);
 vec3 c=hue*(.036+sidebar*.34+grid*.47+dash*line*.17+graph*.31)*pulse;
 // Soft reflected window across the display glass; preserve the status graphics and hue above.
 float band=(p.x-.23-(p.y-.5)*.31)*4.3;float reflection=.024*exp(-band*band);
 gl_FragColor=vec4(mix(vec3(.012,.016,.020),c,on)+vec3(.88,.95,1.)*reflection,1.);}`;
 // Build each workstation in its own local coordinates; rotation covers the props and shader face as well as the chair.
 const worldBox=box,worldCyl=cyl,worldNeon=neon,worldPool=pool,worldForm=form,worldRound=round;
 stations.forEach((s,i)=>{
 const d=deskSide(s),c='#73dfd3',y=floorY(s),top=y+furniture.desk.top;
 const px=(x:number)=>s.x+d*x,pz=(z:number)=>s.z+d*z;
 const box=(x:number,y:number,z:number,w:number,h:number,l:number,c:string,m?:T.Material)=>worldBox(px(x),y,pz(z),w,h,l,c,m);
 const cyl=(x:number,y:number,z:number,w:number,h:number,l:number,c:string,m?:T.Material)=>worldCyl(px(x),y,pz(z),w,h,l,c,m);
 const neon=(x:number,y:number,z:number,w:number,h:number,l:number,c:string)=>worldNeon(px(x),y,pz(z),w,h,l,c);
 const form=(g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,w:number,h:number,l:number,c:string,rx=0,ry=0,rz=0,glow=0)=>worldForm(g,m,px(x),y,pz(z),w,h,l,c,rx,ry+s.yaw,rz,glow);
 const round=(x:number,y:number,z:number,w:number,h:number,l:number,r:number,c:string,m?:T.Material)=>worldRound(px(x),y,pz(z),w,h,l,r,c,m,s.yaw);
 const pool=(x:number,y:number,z:number,w:number,l:number,c:string,op:number)=>worldPool(px(x),y,pz(z),w,l,c,op);
 const x=0,z=0,cz=chairOffset,py=floorY({x:s.x,z:pz(cz)});
 contact(s.x,y,s.z,1.86,1.04);contact(s.x,py,pz(cz),.83,.79);underDesk(s.x,y,pz(.065));
 for(const dx of [-.67,.67])for(const dz of [-.26,.26])contact(px(dx),y,pz(dz),.24,.24);
 // Desk top and chair are measured relative to their occupied deck, not the basement origin.
 round(x,top-.051,z,deskWidth,.102,deskDepth,.035,'#fafaf8');
 // Thin rails and four legs use the original desk rectangle with nothing added to a walk lane.
 for(const dx of [-.67,.67]){
  box(x+dx,top-.119,z,.048,.054,.56,frame);
  for(const dz of [-.26,.26])box(x+dx,y+.32,z+dz,.044,.64,.044,'#d8dcde');
 }
 if(i%3===0){box(x-.55,y+.19,z-.058,.206,.36,.35,'#282b30');box(x-.55,y+.235,z+.12,.13,.18,.014,'#373e43');neon(x-.605,y+.312,z+.13,.014,.013,.008,cyan);}
 const mz=z-.195,my=top+stand+mh/2;
 round(x,top+.011,mz-.007,.30,.022,.163,.010,'#242629',coated);
 form(cylinder,coated,x,top+.074,mz-.032,.046,.13,.046,'#555a5e',-.22);
 round(x,my-.079,mz-.039,.077,.102,.036,.014,'#32363a',coated);
 form(screenCase,coated,x,my,mz,1,1,1,'#16191d');neon(x+.385,my-.131,mz+.023+bend(.385),.010,.009,.006,c);
 const sm=new T.ShaderMaterial({uniforms:{tick:{value:0},seq:{value:i*.72},on:{value:1},hue:{value:new T.Color(c).multiplyScalar(1.4)}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:screenFrag});const screen=new T.Mesh(screenGeo,sm);screen.position.set(px(x),my+.002,pz(mz+.0185));screen.rotation.y=s.yaw;scene.add(screen);screens.push(screen);
 box(x,top+.008,z+.235,.46,.016,.143,'#33373d');for(let r=0;r<3;r++)for(let k=0;k<10;k++)form(keycaps,shell,x-.181+k*.04,top+.018,z+.196+r*.034,.032,.004,.024,'#626a70');box(x+.337,top+.004,z+.218,.17,.008,.19,'#676c72');form(leaf,satin,x+.337,top+.019,z+.221,.071,.035,.112,'#33373c');
 const ch=furniture.chair;
 cyl(x,py+.134,cz,.101,.17,.101,'#34383b');cyl(x,py+.282,cz,.061,.203,.061,'#62676a',coated);
 for(let k=0;k<5;k++){
  const a=k*Math.PI*.4,sin=Math.sin(a),cos=Math.cos(a);
  worldRound(px(x+sin*.108),py+.064,pz(cz+cos*.108),.049,.052,.255,.015,'#747b80',shell,a+s.yaw);
  for(const t of [-.018,.018])form(cylinder,satin,x+sin*.248+t*cos,py+.032,cz+cos*.248-t*sin,.064,.027,.064,'#242829',0,a,Math.PI/2);
 }
 round(x,py+ch.seat-.036,cz,.53,.072,.49,.035,'#949a9e',cushion);
 round(x,py+.724,cz+.251,.45,.452,.084,.04,'#a6acb0');
 round(x,py+.741,cz+.273,.383,.341,.049,.023,'#80888d',meshBack);
 round(x,py+.608,cz+.221,.351,.078,.048,.022,'#aab1b5');
 for(const dx of [-.258,.258]){box(x+dx,py+.509,cz,.031,.131,.047,'#888f94');round(x+dx,py+.582,cz,.062,.030,.211,.014,'#737b80');}
 // The same three tiny accessories are rotated through the desks, never crowding the keyboard.
 if(i%4===0){
  const lx=x-.616,lz=z-.18,lh=furniture.lamp.h;
  cyl(lx,top+.014,lz,.19,.028,.19,'#555c60');cyl(lx,top+(lh-.085)/2,lz,.025,lh-.085,.025,'#646b70');
  box(lx+.066,top+lh-.045,lz,.16,.025,.028,'#9aa2a8');
  form(taper,shell,lx+.135,top+lh-.051,lz,.145,.096,.145,frame,Math.PI);
  form(cylinder,luminous,lx+.135,top+lh-.099,lz,.104,.008,.104,warm,0,0,0,1.51);
  pool(lx+.14,top+.002,lz,.53,.52,'#fff1d7',.05);
 }else if(i%4===1){
  box(x-.585,top+.010,z+.075,.21,.018,.25,'#596b67');box(x-.585,top+.004,z+.075,.198,.008,.229,'#f5eee1');
  box(x-.534,top+.023,z+.065,.014,.009,.197,'#33363a');
 }else if(i%4===2){
  const mx=x+.61,mz=z-.06;cyl(mx,top+.058,mz,.091,.116,.091,'#ede9df',satin);
  cyl(mx,top+.115,mz,.07,.007,.07,'#59483c');box(mx+.056,top+.067,mz,.028,.039,.018,'#ede9df');
 }
 const hit=new T.Mesh(new T.BoxGeometry(1.68,1.46,1.26),new T.MeshBasicMaterial({visible:false}));hit.position.set(px(x),y+.73,pz(z+.22));hit.userData.id=s.id;scene.add(hit);picks.push(hit);anchors.push(new T.Vector3(s.x,y+1.55,s.z));
 });
 // Three low-poly silhouettes share static instance batches: broad split leaves, snake leaves, and trailing vines.
 const foliage=new T.MeshStandardMaterial({roughness:.89,side:T.DoubleSide});
 function leafGeometry(sections:readonly (readonly [number,number,number])[]){
  const vertices:number[]=[],triangles:number[]=[];
  sections.forEach(([h,r,w],i)=>{
   vertices.push(-w,h,r,0,h+.028,r+.012,w,h,r);
   if(i){const p=(i-1)*3,q=p+3;triangles.push(p,q,q+1,p,q+1,p+1,p+1,q+1,q+2,p+1,q+2,p+2);}
  });
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setIndex(triangles);geo.computeVertexNormals();return geo;
 }
 const split=leafGeometry([[.15,.065,.012],[.32,.12,.075],[.39,.16,.166],[.47,.20,.074],[.56,.25,.19],[.64,.29,.078],[.72,.36,.155],[.80,.41,.072],[.87,.46,0]]);
 const snake=leafGeometry([[0,0,.026],[.25,.024,.064],[.51,.072,.064],[.73,.12,.045],[1,.137,0]]);
 const vine=leafGeometry([[0,0,.006],[.09,.045,.041],[.17,.11,.065],[.24,.15,.049],[.33,.188,0]]);
 const drape=leafGeometry([[0,0,.01],[.060,.08,.032],[.055,.158,.047],[-.024,.226,.049],[-.138,.30,.027],[-.24,.35,0]]);
 const greens=['#286d45','#408b52','#317c47','#4a9956'];
 // One open, lathed ceramic shell. The old body cap, rim cap and soil all ended at the same Y.
 // Identical radial segmentation plus recessed soil gives every floor/cabinet pot a real lip.
 const potGeo=new T.LatheGeometry([[0,0],[.39,0],[.484,.88],[.5,.91],[.5,1],[.432,1],[.425,.70]].map(([r,y])=>new T.Vector2(r,y)),12);
 // An uncapped annular rim above a separate, recessed opaque disc, aligned to the same 12 sides.
 const soilY=.86,soilGeo=new T.CircleGeometry(.435,12);soilGeo.rotateZ(Math.PI/2);soilGeo.rotateX(-Math.PI/2);
 type Plant='snake'|'broad'|'trailing';
 function planter(x:number,y:number,z:number,s:number,kind:Plant,index:number){
  const pot=(kind==='trailing'?.25:.30)*s,color=kind==='snake'?'#e7e8e4':'#f9f7ef',base=y+pot*soilY;
  form(potGeo,satin,x,y,z,.453*s,pot,.453*s,color);
  form(soilGeo,shell,x,base,z,.453*s,1,.453*s,'#42423a');contact(x,y,z,.60*s,.58*s);
  for(let i=0;i<(kind==='snake'?8:10);i++){
   const a=(index+i)*2.399963,H=s*(.49+(i%4)*.105),dx=Math.sin(a),dz=Math.cos(a),c=greens[(i+index)%4];
   if(kind==='snake')form(snake,foliage,x+dx*.078*s,base-.004*s,z+dz*.078*s,1.05*s,H,.82*s,c,0,a);
   else if(kind==='trailing')form(vine,foliage,x+dx*.072*s,base-.004*s,z+dz*.072*s,s,H,s,c,0,a);
   else{
    form(split,foliage,x,base,z,.82*s,H,.70*s,c,0,a);
    form(cylinder,satin,x+dx*H*.059,base+H*.093,z+dz*H*.059,.009,H*.22,.009,'#63834e',.46,a);
   }
  }
  // Four distinct stems arch over the lip and drape down; no duplicate leaf transforms.
  if(kind==='trailing')for(let i=0;i<4;i++){
   const u=i-1.5;
   form(drape,foliage,x+u*.083*s,y+pot+.013*s,z-.099*s,s,(1.18+.13*i)*s,(1.24+.09*i)*s,greens[(i+index)%4],0,Math.PI+u*.35);
  }
 }
 plants.forEach(([x,z,s],i)=>{
  const root=new T.Group(),y=floorY({x,z}),p={root,batches:new Map(),box:new T.Box3(new T.Vector3(x-.33*s,y,z-.33*s),new T.Vector3(x+.33*s,y+1.19*s,z+.33*s))};
  scene.add(root);plantGroups.push(p);batches=p.batches;planter(x,y,z,s,i%3===1?'snake':'broad',i);batches=fixed;
 });
 stations.forEach((s,i)=>{
  const prop=deskKeepsake(s,i);if(!prop)return;
  const {x,z,kind}=prop,y=floorY(s)+furniture.desk.top,d=deskSide(s);
  if(kind==='plant')planter(x,y,z,.31,i%3===0?'broad':'snake',i);
  else{
   box(x,y+.009,z,.20,.018,.15,wood,satin);
   box(x,y+.114,z,.20,.20,.028,wood,satin);
   box(x,y+.117,z+d*.016,.169,.16,.009,'#f8f2e8',satin);
   box(x,y+.096,z+d*.023,.131,.064,.009,'#789387',satin);
   box(x+.032,y+.153,z+d*.023,.037,.034,.009,'#be896d',satin);
  }
 });
 scenery.windows.forEach(windowBand);
 // South coffee frontage: pale window joinery flanks a pale-oak feature wall. It all cuts away together.
 {
  const {x,z,w,d}=scenery.commonsWall,edges=[x-w/2,-.62,2.22,3.06,4.38,x+w/2];
  // Skip the cabinet niche in the low sill: existing cabinet, top and plants are not moved.
  for(const [l,r] of [[edges[0],edges[3]],[edges[4],edges[5]]])box((l+r)/2,sillY,z,r-l,sillHeight,d,frame,satin);
  wallBatch('south',()=>{
   for(const u of [edges[0],edges[5]])box(u,1.585,z,.07,2.858,.115,frame,satin);
   box(x,3.04,z,w,.075,d,'#f9f9f7',satin);
   for(const edge of edges.slice(1,-1))box(edge,1.585,z,.058,2.858,.108,frame,satin);
   for(const i of [0,2,3,4]){
    const a=edges[i],b=edges[i+1],cx=(a+b)/2,width=b-a,base=i===3?1.16:.83,sun=i===0||i===4;
    // A raised sill creates a niche over the planted cabinet rather than running through it.
    if(i!==3)box(cx,(base+.16)/2,z,width-.050,base-.16,.10,'#ebebe5',satin);
    box(cx,base,z,width-.045,.060,.133,frame,satin);
    box(cx,(3+base)/2,z,width-.060,3-base-.044,.024,sun?'#fff8eb':'#dceff5',sun?daylightGlass:windowGlass);
    if(sun)light(cx,2.964,z-.090,width-.16,.055,.028,sky,1.68);
   }
   const cx=coffee.x,feature=edges[2]-edges[1];
   box(cx,1.584,z,feature-.053,2.857,d-.008,'#ddd0b9',satin);
   for(let i=-9;i<=9;i++)box(cx+i*.139,1.588,z-.080,.073,2.821,.040,i%3===0?'#cdb693':'#d9c5a5',satin);
   // Matted, wordless abstract prints: linen, ink, terracotta and sage.
   for(const [i,ax,ay,aw,ah] of [[0,cx-.80,2.28,.72,.94],[1,cx-.03,2.41,.58,.68]]){
    box(ax,ay,z-.119,aw,ah,.046,'#554a3d',satin);
    box(ax,ay,z-.146,aw-.065,ah-.065,.010,'#f9f1e3',satin);
    box(ax,ay-.079,z-.155,aw*.63,ah*.39,.009,i?'#92a496':'#b47f63',satin);
    form(cylinder,satin,ax+aw*.069,ay+.116,z-.164,aw*.40,.009,aw*.40,i?'#d8ab76':'#6a807a',Math.PI/2);
    form(cube,satin,ax-aw*.12,ay-.075,z-.169,aw*.058,ah*.44,.010,'#42575a',0,0,-.51);
   }
   const sx=cx+.52,sy=1.61;
   box(sx,sy,z-.151,1.30,.074,.266,'#ddc8a7',satin);
   light(sx,sy-.041,z-.198,1.18,.019,.032,warm,1.69);
   cyl(sx-.27,sy+.115,z-.173,.116,.163,.116,'#f4f2ea',satin);
   cyl(sx-.10,sy+.096,z-.149,.133,.127,.133,'#9dafa3',satin);
   planter(sx+.375,sy+.037,z-.168,.33,'snake',2);
   for(const {x:px,z:pz,w} of homeDecor.pendants){
    box(px,2.98,(z+pz)/2,.035,.038,z-pz,'#53534e',satin);
    cyl(px,2.78,pz,.021,.39,.021,'#53534e',satin);
    form(taper,satin,px,2.52,pz,w,.18,w,'#d4ba91',Math.PI);
    form(cylinder,luminous,px,2.425,pz,w*.79,.014,w*.79,warm,0,0,0,1.76);
   }
  });
 }
 for(const p of highTops){const y=floorY(p),top=y+furniture.highTop.top;
  cyl(p.x,y+.025,p.z,.23,.05,.23,'#555e64');cyl(p.x,y+.51,p.z,.091,.96,.091,'#707a80');
  round(p.x,top-.027,p.z,p.w,.054,p.d,.024,wood);contact(p.x,y,p.z,1.03,.83);
  // Stool caps, feet, and poles stay inside the table's existing clearance rectangle.
  for(const side of [-1,1]){const sx=p.x+side*.249;
   cyl(sx,y+.665,p.z,.30,.055,.30,'#3c4247',satin);cyl(sx,y+.33,p.z,.048,.64,.048,'#545d63');cyl(sx,y+.025,p.z,.27,.05,.27,'#41494f');
  }
 }
 {const {x,z,w,d}=coffee,y=floorY(coffee),top=y+furniture.coffee.top,front=scenery.coffeeSide;
  contact(x,y,z,w+.2,d+.22);round(x,y+.47,z,w-.08,.94,d-.065,.026,wood);round(x,top-.029,z,w,.058,d,.025,'#dfcbb1');
  light(x,top-.064,z+front*.335,w-.16,.018,.026,warm,1.62);
  for(const dx of [-.55,0,.55]){box(x+dx,y+.45,z+front*.337,.53,.79,.032,'#d8c4aa',satin);box(x+dx+.15,y+.72,z+front*.357,.11,.016,.005,'#626668');}
  box(x-.48,top+.126,z-front*.115,.35,.252,.32,'#3f464c');box(x-.48,top+.179,z+front*.051,.31,.065,.035,'#9ba3a9');
  for(let i=0;i<3;i++)cyl(x+.36+i*.10,top+.041,z-front*.05,.069,.082,.069,'#e0caaa');
 }
 {
  const {x,z,w,d}=loungeSofa,y=floorY(loungeSofa);
  contact(x,y,z,w+.24,d+.22);
  for(const dz of [-d*.42,d*.42])box(x,y+.056,z+dz,w-.12,.105,.102,'#3a3d40');
  const {spacing,cushionX,cushionW,cushionD,armD}=sofaUpholstery,seat=furniture.chair.seat;
  for(const dz of [-spacing,0,spacing]){
   round(x+.082,y+.261,z+dz,w-.23,.29,cushionD,.050,'#a0a4a6',fabric);
   // The front lip is slim and the plinth sits back so seated sprite feet stay in front.
   round(x+cushionX,y+seat-.034,z+dz,cushionW,.068,cushionD,.032,'#d0d2d1',cushion);
   round(x+w/2-.159,y+seat+.107,z+dz,.155,.292,cushionD,.056,'#c2c6c6',fabric);
  }
  round(x+w/2-.061,y+.459,z,.122,.559,d,.058,'#afb4b6',fabric);
  for(const dz of [-d/2+armD/2,d/2-armD/2])round(x,y+.362,z+dz,w,.492,armD,.067,'#b9bdbe',fabric);
 // Put the throws on the arms, not on the three registered seat pins.
 const throwGeo=new RoundedBoxGeometry(1,1,1,1,.22);
 for(const [i,p] of homeDecor.sofaThrows.entries())form(throwGeo,fabric,p.x,y+.685,p.z,.29,.23,p.d,i?'#879e8d':'#cab498',0,0,-.28);
 box(x-.19,y+.625,z+1.193,.31,.035,.149,'#c19a7c',satin);
 box(x-.19,y+.535,z+1.260,.31,.175,.017,'#c19a7c',satin);
 for(const dx of [-.095,.095])box(x-.19+dx,y+.644,z+1.190,.015,.005,.130,'#e4c7ac',satin);
 }
 // Pale drawers and planted storage along the service ledge.
 for(const {x,z,w,d,plant} of scenery.storage){
  const y=floorY({x,z}),h=.565,finish=plant==='broad'?'#dfcbb1':'#f8f7f2';
  if(!plant){
   round(x,y+h/2,z,w-.018,h,d,.02,finish);
   for(const dy of [.175,.385]){box(x+w/2-.015,y+dy,z,.028,.189,d-.048,finish,satin);box(x+w/2+.001,y+dy+.053,z,.012,.014,.16,'#949895');}
  }else{
   round(x,y+h/2,z+.010,w,h,d-.020,.02,finish);
   for(const dy of [.175,.385]){box(x,y+dy,z-d/2+.018,w-.044,.189,.028,finish,satin);box(x,y+dy+.053,z-d/2+.007,.16,.014,.012,'#949895');}
   planter(x-.24,y+h,z-(plant==='trailing'?.067:0),.53,plant,1);
   planter(x+.28,y+h,z+.015,.35,plant==='snake'?'broad':'snake',2);
  }
  contact(x,y,z,w+.1,d+.10);
 }
 // A reading lamp by the end arm and a low oak bookcase behind the Tower desks.
 {
  const {x,z,w,d}=homeDecor.lamp,y=floorY({x,z});
  cyl(x,y+.018,z,w,.036,d,'#6c6458',satin);
  cyl(x,y+.73,z,.025,1.45,.025,'#856c4c',satin);
  form(taper,shell,x,y+1.48,z,w,.22,d,'#dbcaad',Math.PI);
  form(cylinder,luminous,x,y+1.367,z,w*.81,.009,d*.81,warm,0,0,0,1.73);
 }
 // Batch opaque repeat parts, including keys and foliage; render transparent rail segments after opaques.
 function mount(group:Batches,parent:T.Object3D,stable:boolean){
  const baked=new Map<T.MeshStandardMaterial,T.BufferGeometry[]>();
  for(const [geo,groups] of group)for(const [mat,arr] of groups){
   const solid=mat===shell||mat===satin||mat===fabric||mat===coated;
   // Small, unique bevels each take a draw call even in an InstancedMesh.
   // Bake those once; keep true repeats, transparency and custom shaders instanced.
   if(solid&&mat instanceof T.MeshStandardMaterial&&!geo.index&&geo!==keycaps&&arr.length<=8){
    const meshes=baked.get(mat)??[];baked.set(mat,meshes);
    for(const {matrix,color} of arr){
     const part=geo.clone().applyMatrix4(matrix),count=part.getAttribute('position').count;
     const colors=new Float32Array(count*3);for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
     part.setAttribute('color',new T.BufferAttribute(colors,3));meshes.push(part);
    }
    continue;
   }
   const mesh=new T.InstancedMesh(geo,mat,arr.length);arr.forEach((p,i)=>{mesh.setMatrixAt(i,p.matrix);mesh.setColorAt(i,p.color);});
   mesh.castShadow=stable&&geo!==keycaps&&solid;mesh.receiveShadow=mat!==luminous&&mat!==glass&&mat!==contactMat;
   if(mat===contactMat)mesh.renderOrder=-1;if(mat===washMat)mesh.renderOrder=-.5;if(geo===keycaps)detailMeshes.push(mesh);parent.add(mesh);
  }
  for(const [base,parts] of baked){
   const geometry=mergeGeometries(parts);for(const part of parts)part.dispose();
   if(!geometry)throw Error('Cannot build office furniture');
   const material=base.clone();material.vertexColors=true;const mesh=new T.Mesh(geometry,material);
   mesh.castShadow=stable;mesh.receiveShadow=true;parent.add(mesh);
  }
 }
 mount(fixed,scene,true);for(const {root,batches} of walls.values())mount(batches,root,false);for(const {root,batches} of plantGroups)mount(batches,root,false);
 const wallBoxes=new Map([...walls].map(([name,{root}])=>[name,new T.Box3().setFromObject(root)]));
 const ray=new T.Ray(),hit=new T.Vector3(),aim=new T.Vector3(),toward=new T.Vector3(),testBox=new T.Box3(),lastBlock=new WeakMap<T.Group,number>();
 const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({color:0x171717,opacity:.21,depthWrite:false}));ground.rotation.x=-Math.PI/2;ground.position.y=-1.112;ground.receiveShadow=true;ground.renderOrder=-2;scene.add(ground);
 const hemisphere=new T.HemisphereLight(0xfafafa,0xb1afa9,1.73);scene.add(hemisphere);const key=new T.DirectionalLight(0xfffbf3,1.29);key.position.set(-11,22,-14);key.castShadow=true;Object.assign(key.shadow.camera,{left:-22,right:22,top:20,bottom:-20,near:1,far:65});key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.04;key.shadow.bias=-.0004;scene.add(key);const edge=new T.DirectionalLight(0xf4f7ff,.60);edge.position.set(9,10,13);scene.add(edge);
 const lighting:ClockLighting=localClockLighting(new Date());
 const lampPool=new T.MeshBasicMaterial({map:soft,color:0xffab63,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
 const lampBatches:Batches=new Map();batches=lampBatches;
 for(const [x,z,w,d] of [[5.03,6.19,2.18,2.10],[.80,5.48,2.8,2.33],[.5,2.34,4.7,2.65]])form(plane,lampPool,x,floorY({x,z})+.003,z,w,d,1,'#ffffff',-Math.PI/2);
 mount(lampBatches,scene,false);batches=fixed;
 const warmKey=new T.Color(0xffc17d),nightSky=new T.Color(0x849bd8),nightGlass=new T.Color(0x6378ab);
 const applyLighting=(clock:ClockLighting)=>{Object.assign(lighting,clock);const night=1-clock.daylight;key.intensity=clock.key;key.color.set(0xfffbf3).lerp(warmKey,clock.warmth*.54);hemisphere.intensity=clock.hemisphere;hemisphere.color.set(0xfafafa).lerp(nightSky,night*.63);edge.intensity=clock.edge;windowGlass.color.set(0xffffff).lerp(nightGlass,night*.88);daylightGlass.color.copy(windowGlass.color);daylightGlass.opacity=.67-.38*night;lampPool.opacity=.20*night;};
 applyLighting(lighting);
 const pos=new Float32Array(146*3);for(let i=0;i<146;i++){pos[i*3]=Math.sin(i*91.36)*(slab.w/2-.5);pos[i*3+1]=.58+(i%35)*.09;pos[i*3+2]=slab.z+Math.sin(i*37.87)*(slab.d/2-.5);}const dustG=new T.BufferGeometry();dustG.setAttribute('position',new T.BufferAttribute(pos,3));const dust=new T.Points(dustG,new T.PointsMaterial({size:.046,map:soft,transparent:true,opacity:.14,color:'#c6ccd1',depthWrite:false}));scene.add(dust);
 const cast=occupants(scene,soft,anchors);picks.push(...cast.picks);
 let nextLight=0;
 return {picks,anchors,cast,lighting,lod(far:boolean){for(const mesh of detailMeshes)mesh.visible=!far;},sightlines(camera:T.OrthographicCamera,time:number){
  camera.getWorldDirection(toward);const cut=cutawayWalls(Math.atan2(-toward.x,-toward.z));ray.direction.copy(toward);
  function visible(root:T.Group,box:T.Box3){
   testBox.copy(box).expandByScalar(root.visible?.015:.06);
   const blocked=anchors.some((p,i)=>{
    if(!cast.subject(i).painted)return false;
    for(const down of [0,.22]){
     aim.copy(p);aim.y-=down;ray.origin.copy(aim).addScaledVector(toward,-7);
     if(ray.intersectBox(testBox,hit)&&hit.distanceToSquared(ray.origin)<6.91**2)return true;
    }
    return false;
   });
   if(blocked){lastBlock.set(root,time);return false;}
   return time-(lastBlock.get(root)??-Infinity)>.16;
  }
  for(const [key,{root}] of walls)root.visible=!cut[key]&&visible(root,wallBoxes.get(key)!);
  for(const {root,box} of plantGroups)root.visible=visible(root,box);
 },update(t:number,a:number,snap:Floor,particles:boolean,low:boolean){if(t>=nextLight){nextLight=t+1;applyLighting(localClockLighting(new Date()));}dust.visible=particles&&!low;dust.position.y=Math.sin(t*.2)*.12;cast.update(t,a,snap);screens.forEach((screenMesh,i)=>{
 const r=snap.rows[i];
 const desk=cast.deskClip(i),working=desk==='work';
 const alert=desk==='alert'&&!working,screen=screenMesh.material.uniforms;
 screen.tick.value=working?t:0;
 screen.on.value=working?1:alert ? .72 : !r||r.status==='offline' ? 0 : .16;
 screen.hue.value.set(alert?'#ff836e':'#73dfd3').multiplyScalar(1.4);
 });}};
}
