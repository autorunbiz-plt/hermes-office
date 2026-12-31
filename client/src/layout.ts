import {stations,type Station} from './data';
export interface Point {x:number;z:number}
export interface Rect {name:string;x:number;z:number;w:number;d:number}
export const point=(x:number,z:number):Point=>({x,z});
export const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.z-a.z);
const rect=(name:string,x:number,z:number,w:number,d:number):Rect=>({name,x,z,w,d});

// Commons frontage dimensions and workstation geometry retained; the walking floor ends at one studio.
export const bounds={left:-2.25,right:5.65,back:-.56,front:6.76};
export type PerimeterSide='north'|'east'|'west'|'south';
export const perimeter={north:-.76,east:5.88,west:-2.48,south:7.025};
export const perimeterSill=.14;
export const sideAxis=(edge:PerimeterSide)=>edge==='east'||edge==='west';
export const inward=(edge:PerimeterSide)=>edge==='north'||edge==='west'?1:-1;
export const rails:readonly [number,number,number,number,number,number][]=[];
export const plants=[[-1.88,6.21,.93],[-1.97,2.58,.96],[5.28,.02,.84],[4.57,6.62,.64],[5.19,3.52,.80]];
export const furniture={desk:{w:1.6,d:.75,top:.74},chair:{w:.6,d:.6,seat:.46,back:.95,offset:.56},monitor:{w:.62,h:.37,stand:.12},lamp:{h:.45},coffee:{top:1,w:1.8,d:.72},highTop:{top:1.05,d:.84}} as const;
export const deskWidth=furniture.desk.w,deskDepth=furniture.desk.d,chairOffset=furniture.chair.offset;
export const coffee=rect('coffee',.8,6.16,1.8,.72);
export const loungeSofa=rect('lounge sofa',5.04,5.32,.78,2.54);
export const sofaUpholstery={rest:.4,seatX:-.32,cushionX:-.095,spacing:.76,cushionW:.49,cushionD:.72,armD:.14};
const bays=(from:number,to:number,n:number)=>Array.from({length:n+1},(_,i)=>i===n?to:from+(to-from)*i/n);
interface WindowDetail {niche?:number;accent?:'clock'|'print'}
interface WindowBand extends WindowDetail {edge:PerimeterSide;stops:readonly number[];daylight:readonly number[]}
const windowBand=(edge:PerimeterSide,stops:readonly number[],daylight:readonly number[]=[],detail:WindowDetail={}):WindowBand=>({edge,stops,daylight,...detail});
const xMid=(perimeter.west+perimeter.east)/2,zMid=(perimeter.north+perimeter.south)/2;
export const scenery={
 commonsWall:rect('South frontage',xMid,perimeter.south,perimeter.east-perimeter.west,perimeterSill),
 plinthTop:rect('Plinth top',xMid,zMid,8.65,8.03),plinthBase:rect('Plinth base',xMid,zMid,8.85,8.18),
 windows:[
  windowBand('north',bays(perimeter.west,perimeter.east,4),[0,2]),
  windowBand('west',bays(perimeter.north,perimeter.south,4),[1,3],{accent:'clock'}),
  windowBand('east',bays(perimeter.north,perimeter.south,4),[1,2]),
 ],
 storage:[{...rect('Lounge storage',3.72,6.94,1.20,.34),plant:'trailing'}] as readonly (Rect&{plant:'trailing'|'snake'|'broad'|null})[],
 concourseTrimZ:[] as number[],coffeeSide:-1,
};
export const homeDecor={
 lamp:rect('Reading lamp',5.49,6.72,.24,.22),
 pendants:[-.56,.57].map(dx=>rect('Coffee pendant',coffee.x+dx,coffee.z+.13,.28,.28)),
 sofaThrows:[-1,1].map(side=>rect('Sofa throw pillow',loungeSofa.x+.13,loungeSofa.z+side*1.12,.35,.28)),
};
export const deskSide=(s:Station)=>Math.cos(s.yaw)<0?-1:1;
export function deskKeepsake(s:Station,i:number){
 if(i%4!==2&&i%4!==3)return null;const d=deskSide(s);
 return {...rect('Desk keepsake',s.x-d*.62,s.z-d*.18,.23,.24),kind:i%4===2?'plant':'frame'} as const;
}
export type WallClass='interiorH'|'interiorV'|PerimeterSide;
export function cutawayWalls(azimuth:number):Record<WallClass,boolean>{
 const x=Math.sin(azimuth),z=Math.cos(azimuth),threshold=.3;
 return {interiorH:Math.abs(z)>threshold,interiorV:Math.abs(x)>threshold,north:z < -threshold,east:x>threshold,west:x < -threshold,south:z>threshold};
}
export const highTops:Rect[]=[rect('High table',1.92,4.08,.84,.84)];
export const chairPullout=.34;
export const solids:Rect[]=[
 ...stations.flatMap(s=>[rect('desk:'+s.id,s.x,s.z,deskWidth,deskDepth),rect('chair:'+s.id,s.x,s.z+deskSide(s)*(chairOffset+chairPullout/2),furniture.chair.w,furniture.chair.d+chairPullout)]),
 ...plants.map(([x,z,s])=>rect('planter',x,z,.46*s,.46*s)),...highTops,coffee,loungeSofa,...scenery.storage,scenery.commonsWall,homeDecor.lamp,
];
export interface Dock {at:Point;approach:Point;backYaw:number;seatY:number;rest?:number}
export function deskDock(s:Station):Dock {
 const d=deskSide(s),at=point(s.x,s.z+d*chairOffset);
 return {at,approach:point(s.x+.89,s.z+d*(chairOffset+.18)),backYaw:Math.round(s.yaw/(Math.PI/4))*Math.PI/4,seatY:floorY(at)+furniture.chair.seat};
}
export const decks:readonly [number,number,number,number,string][]=[[1.7,3.10,8.01,7.48,'#b9bfc3']];
export const radius=.33;
export const sofaSeats:readonly Dock[]=[-1,0,1].map(i=>{
 const {x,z}=loungeSofa,seatZ=z+i*sofaUpholstery.spacing,at=point(x+sofaUpholstery.seatX,seatZ);
 return {at,approach:point(x-.82,seatZ),backYaw:Math.PI/2,seatY:floorY(at)+furniture.chair.seat,rest:sofaUpholstery.rest};
});
export const coffeeSpots=[point(.82,5.12),point(-.48,5.18),point(2.19,5.36),point(2.39,6.0)];
// Target at the edge of the walking surface, aligned with the open doorway.
export const roomExit=point(4.46,bounds.back);
export function floorY(p:Point){
 for(const [x,z,w,d] of decks)if(Math.abs(p.x-x)<=w/2&&Math.abs(p.z-z)<=d/2)return .109;
 return .004;
}
// Low inlays stand off the highest intersecting floor/metal trim, not on a coplanar face.
export function floorStrips(){
 const result:(Rect&{run:'window'|'commons';y:number;h:number})[]=[];
 const add=(run:typeof result[number]['run'],x:number,z:number,w:number,d:number)=>{
  let surface=0;
  for(const u of [-.5,0,.5])for(const v of [-.5,0,.5])surface=Math.max(surface,floorY({x:x+w*u,z:z+d*v}));
  const h=.014;result.push({...rect(`${run} inlay`,x,z,w,d),run,y:surface+.003+h/2,h});
 };
 const width=.055;
 for(const {edge,stops} of scenery.windows){
  const first=stops[0],last=stops[stops.length-1],length=last-first-.19,mid=(first+last)/2;
  const axis=perimeter[edge]+inward(edge)*.176;
  if(sideAxis(edge))add('window',axis,mid,width,length);else add('window',mid,axis,length,width);
 }
 // Break the south trim around the coffee millwork and planted cabinet.
 for(const [l,r] of [[perimeter.west+.15,-.67],[2.11,2.54],[4.44,perimeter.east-.15]])add('commons',(l+r)/2,scenery.commonsWall.z-.148,r-l,width);
 return result;
}
