import {bounds,distance,point,radius,solids,type Point} from './layout';

// Keep numerical noise on a grid tangent outside the certified clearance corridor.
const pad=radius+1e-7;
const boxes=solids.map(({x,z,w,d})=>({l:x-w/2-pad,r:x+w/2+pad,b:z-d/2-pad,f:z+d/2+pad}));
const inside=(p:Point)=>p.x>=bounds.left&&p.x<=bounds.right&&p.z>=bounds.back&&p.z<=bounds.front;
// Slab intersection of the entire segment against expanded closed footprints; sampling endpoints alone cuts corners.
export function clear(a:Point,b:Point):boolean {
 if(!inside(a)||!inside(b))return false;
 const dx=b.x-a.x,dz=b.z-a.z;
 for(const q of boxes){
  if(Math.max(a.x,b.x)<q.l||Math.min(a.x,b.x)>q.r||Math.max(a.z,b.z)<q.b||Math.min(a.z,b.z)>q.f)continue;
  const t1=dx?(q.l-a.x)/dx:-Infinity,t2=dx?(q.r-a.x)/dx:Infinity;
  const t3=dz?(q.b-a.z)/dz:-Infinity,t4=dz?(q.f-a.z)/dz:Infinity;
  if(Math.max(0,Math.min(t1,t2),Math.min(t3,t4))<=Math.min(1,Math.max(t1,t2),Math.max(t3,t4)))return false;
 }
 return true;
}
const cell=.1;
export class Navigation {
 private nx=Math.floor((bounds.right-bounds.left)/cell)+1;
 private nz=Math.floor((bounds.front-bounds.back)/cell)+1;
 private nodes:Point[]=[];
 private valid=new Uint8Array(this.nx*this.nz);
 private edges:number[][]=[];
 private trees=new Map<number,Int32Array>();
 constructor(){
  for(let z=0;z<this.nz;z++)for(let x=0;x<this.nx;x++){
   const p=point(bounds.left+x*cell,bounds.back+z*cell),i=this.nodes.push(p)-1;this.edges.push([]);
   if(!clear(p,p))continue;this.valid[i]=1;
   for(const j of [x?i-1:-1,z?i-this.nx:-1])if(this.valid[j]&&clear(this.nodes[j],p)){this.edges[i].push(j);this.edges[j].push(i);}
  }
 }
 private attach(p:Point,accept:(q:Point)=>boolean=()=>true){
  const x=Math.round((p.x-bounds.left)/cell),z=Math.round((p.z-bounds.back)/cell);let id=-1,best=Infinity;
  for(let k=Math.max(0,z-2);k<=Math.min(this.nz-1,z+2);k++)for(let h=Math.max(0,x-2);h<=Math.min(this.nx-1,x+2);h++){
   const i=k*this.nx+h;if(!this.valid[i])continue;const q=this.nodes[i],d=distance(p,q);if(d<best&&clear(p,q)&&accept(q)){best=d;id=i;}
  }return id;
 }
 // Reverse unit-cost flow fields are reusable across agents and interrupted requests to a fixed dock.
 private tree(goal:number){let tree=this.trees.get(goal);if(tree)return tree;
  tree=new Int32Array(this.nodes.length).fill(-1);tree[goal]=goal;const queue=[goal];
  for(let i=0;i<queue.length;i++)for(const n of this.edges[queue[i]])if(tree[n]===-1){tree[n]=queue[i];queue.push(n);}
  if(this.trees.size>=32)this.trees.clear();this.trees.set(goal,tree);return tree;
 }
 route(from:Point,to:Point){return this.leg(from,to);}
 // Short-lived detour over the same verified clearance grid. Treat current peer footpoints as obstacles.
 trafficRoute(from:Point,to:Point,others:Point[]):Point[]|null {
  const occupied=others.map(o=>({o,r2:Math.min(.71,distance(from,o))**2}));
  const peerClear=(p:Point,q:Point)=>{
   const dx=q.x-p.x,dz=q.z-p.z,len2=dx*dx+dz*dz;
   return occupied.every(({o,r2})=>{
    const ox=o.x-p.x,oz=o.z-p.z,u=len2?Math.min(1,Math.max(0,(ox*dx+oz*dz)/len2)):0;
    return (ox-u*dx)**2+(oz-u*dz)**2>=r2-1e-12;
   });
  };
  const segment=(p:Point,q:Point)=>clear(p,q)&&peerClear(p,q);
  if(!peerClear(to,to))return null;
  // Don't reattach through the very peer that forced the detour.
  const a=this.attach(from,q=>segment(from,q)),b=this.attach(to,q=>segment(q,to));if(a<0||b<0)return null;
  const prev=new Int32Array(this.nodes.length).fill(-1),queue=[a];prev[a]=a;
  for(let k=0;k<queue.length&&prev[b]<0;k++)for(const v of this.edges[queue[k]])if(prev[v]===-1&&peerClear(this.nodes[queue[k]],this.nodes[v])){prev[v]=queue[k];queue.push(v);}if(prev[b]<0)return null;
  const rev=[to];for(let i=b;i!==a;i=prev[i])rev.push(this.nodes[i]);rev.push(this.nodes[a]);rev.reverse();
  const out=[];let p=from;for(let j=0;j<rev.length;){let k=j;while(k+1<rev.length&&segment(p,rev[k+1]))k++;if(!segment(p,rev[k]))return null;p=rev[k];out.push(p);j=k+1;}return out;
 }
 private leg(from:Point,to:Point):Point[]|null {
  if(clear(from,to))return [to];const start=this.attach(from),goal=this.attach(to);if(start<0||goal<0)return null;
  const tree=this.tree(goal);if(tree[start]<0)return null;
  const steps=[];for(let i=start;;i=tree[i]){steps.push(this.nodes[i]);if(i===goal)break;}steps.push(to);
  const path:Point[]=[];let p=from,i=0;
  while(i<steps.length){let j=i;while(j+1<steps.length&&clear(p,steps[j+1]))j++;p=steps[j];path.push(p);i=j+1;}
  return path;
 }
}
