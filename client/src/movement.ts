import {type Station} from './data';
import {deskDock,distance,floorY,type Point,type Dock} from './layout';
import {clear,type Navigation} from './navigation';

export type Clip='work'|'idle'|'walk'|'alert'|'lounge'|'talk';
export type Place='desk'|'ambient';
export interface Intent {place:Place;clip:Exclude<Clip,'walk'>;slot:number;to?:Point;exit?:Point;face?:Point;dock?:Dock;speaking?:boolean;reaction?:{at:number;then:'work'|'idle'}}
export const speed=1.65;
export class Actor {
 readonly home; position:Point; clip:Clip|null=null; clipTime=0; backYaw=0; y=0; blocked=false;
 private goal:Intent|null=null; private path:Point[]=[]; private next=0; private trafficWait=0;
 private reactionAt:number|undefined; private reactionTime=0;
 readonly idlePhase:number;
 constructor(readonly station:Station,private nav:Navigation){this.home=deskDock(station);this.position={...this.home.approach};
  this.idlePhase=(Array.from(station.id).reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),0)>>>0)%401/100;
 }
 // position is ALWAYS a free-floor footpoint. The seat transform is an authored pose swap at its own dock.
 private dock(goal:Intent|null){return goal?.place==='desk'?this.home:goal?.dock;}
 private get occupiedDock(){return this.clip!==null&&this.next===this.path.length?this.dock(this.goal):undefined;}
 get seated(){return !!this.occupiedDock;}
 get seatRest(){return this.occupiedDock?.rest??0;}
 get atDesk(){return this.occupiedDock===this.home;}
 get anchor():Point {return this.occupiedDock?.at??this.position;}
 recallPhase:0|1|2=0;alpha=1;
 private pose(clip:Clip|null){if(this.clip!==clip){this.clip=clip;this.clipTime=0;}}
 private passAside(peers:readonly Actor[]):Point|null {
  // Two walkers at the centre of a narrow aisle can each block the other's
  // entire detour. Make a locally clear step to the right before replanning.
  const p=this.position,next=this.path[this.next],goal=this.path.at(-1);if(!next||!goal)return null;
  // If the destination itself is reserved, keep waiting until it is released.
  if(peers.some(o=>distance(goal,o.anchor)<.67))return null;
  const peer=peers.filter(o=>distance(p,o.anchor)<.95&&distance(next,o.anchor)<distance(p,next)+.25)
   .sort((a,b)=>distance(p,a.anchor)-distance(p,b.anchor))[0];
  if(!peer)return null;
  const d=distance(p,peer.anchor);if(d<.01)return null;
  const nx=(p.z-peer.anchor.z)/d,nz=(peer.anchor.x-p.x)/d;
  for(const side of [1,-1])for(const length of [.43,.31,.21]){
   const q={x:p.x+side*nx*length,z:p.z+side*nz*length};
   if(!clear(p,q)||!clear(q,next)||!peers.every(o=>{
    const dx=o.anchor.x-p.x,dz=o.anchor.z-p.z,along=Math.max(0,Math.min(length,dx*nx*side+dz*nz*side));
    return Math.hypot(dx-nx*side*along,dz-nz*side*along)>=Math.min(.67,distance(p,o.anchor))-1e-8;
   }))continue;
   return q;
  }
  return null;
 }
 advance(goal:Intent|null,dt:number,traffic:readonly (Actor|undefined)[]=[]){
  dt=Math.max(0,Math.min(.25,dt));
  if(!goal){this.pose(null);this.goal=null;this.next=this.path.length=0;this.blocked=false;this.recallPhase=0;this.alpha=1;Object.assign(this.position,this.home.approach);return;}
  // Reserve the approach before swapping a seated pose onto the walking floor.
  if(this.seated&&this.occupiedDock!==this.dock(goal)&&traffic.some(o=>o&&o!==this&&o.clip&&distance(this.position,o.anchor)<.68)){this.clipTime+=dt;return;}
  if(!this.goal||goal.place!==this.goal.place||goal.slot!==this.goal.slot){
   const to=goal.exit??this.dock(goal)?.approach??goal.to??this.home.approach;
   const path=this.nav.route(this.position,to);this.blocked=!path;this.path=path??[];this.next=0;this.trafficWait=0;
  }
  this.goal=goal;if(this.blocked){this.pose(null);return;}const budget=speed*dt;
  const x=this.position.x,z=this.position.z,socialSeat=goal.dock?.at;
  while(this.next<this.path.length){const p=this.path[this.next],d=distance(this.position,p);
   // The pose cut moves the rendered anchor off the walking floor. Reserve both points.
   if(socialSeat&&this.next===this.path.length-1&&budget>=d&&traffic.some(o=>o&&o!==this&&o.clip&&distance(socialSeat,o.anchor)<.67))break;
   if(d<1e-8){this.next++;continue;}if(!budget)break;
   const dx=p.x-this.position.x,dz=p.z-this.position.z;this.backYaw=Math.atan2(-dx,-dz);
   const next={x:this.position.x+dx*Math.min(budget,d)/d,z:this.position.z+dz*Math.min(budget,d)/d};
   const peers=traffic.filter((o):o is Actor=>!!o&&o!==this&&!!o.clip);const safe=(q:Point)=>peers.every(o=>distance(q,o.anchor)>=.67||distance(q,o.anchor)>distance(this.position,o.anchor)+.00001);
   if(!safe(next)){
    // First take a full detour. If both walkers are in the centre of a narrow
    // aisle, step aside on a verified segment, then retry from the new lane.
    this.trafficWait+=dt;
    if(this.trafficWait>=.45){
     this.trafficWait=0;const detour=this.nav.trafficRoute(this.position,this.path[this.path.length-1],peers.map(q=>q.anchor));
     if(detour?.length){this.path=detour;this.next=0;}
     else{const side=this.passAside(peers);if(side)this.path.splice(this.next,0,side);}
    }
    break;
   }
   this.trafficWait=0;
   if(budget<d){this.position.x+=dx*budget/d;this.position.z+=dz*budget/d;break;}
   // Render the corner itself, even after a long frame. A chord across two safe edges can clip a rail end.
   Object.assign(this.position,p);this.next++;break;
  }
  if(this.next<this.path.length){this.pose(Math.hypot(this.position.x-x,this.position.z-z)>1e-8?'walk':'idle');this.y=floorY(this.position);}
  else if(goal.exit){this.pose(null);this.y=floorY(this.position);}
  else {
   const r=goal.reaction;
   if(r&&this.reactionAt!==r.at){this.reactionAt=r.at;this.reactionTime=0;}
   // A live alert gets one short reaction after reaching the desk. The badge
   // persists, but the avatar returns to typing or seated idle.
   this.pose(r&&this.reactionTime>=1.6?r.then:goal.clip);
   if(r&&this.clip==='alert')this.reactionTime+=dt;
   const dock=this.dock(goal);this.y=dock?.seatY??floorY(this.position);
   this.backYaw=dock?.backYaw??(goal.face?Math.atan2(this.position.x-goal.face.x,this.position.z-goal.face.z):this.home.backYaw);
  }
  this.clipTime+=dt;
 }
}
