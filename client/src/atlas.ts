import type {Clip} from './movement';

// +Z is the actor's back. Increasing relative azimuth orbits toward local +X.
export const authored=['back','rear-three-quarter','side','front-three-quarter','front'] as const;
export type View=typeof authored[number];
export interface ClipAtlas {
 views:Partial<Record<View,string>>; // One independently approved, phase-aligned horizontal strip per entry.
 fallbacks?:Partial<Record<View,View>>; // Only named exhausted directions, never fabricated art.
 frames:number; fps:number; frameWidth:number; frameHeight:number;
 height:number; pivot:[number,number]; // world height and normalized per-cell pivot, from bottom left
}
export function validateAtlas(clip:Clip,p:ClipAtlas){
 const positive=(v:number)=>Number.isFinite(v)&&v>0,integer=(v:number)=>Number.isSafeInteger(v)&&v>0;
 const entries=Object.entries(p.views);
 if(!integer(p.frames)||p.frames<(clip==='walk'?4:clip==='work'?2:1)||!integer(p.frameWidth)||!integer(p.frameHeight)||!positive(p.fps)||!positive(p.height)||p.pivot.length!==2||!p.pivot.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
    entries.some(([k,v])=>!authored.includes(k as View)||!v)||new Set(Object.values(p.views)).size!==entries.length)throw Error('Invalid '+clip+' atlas metadata');
}
export function direction(sector:number){return {view:authored[Math.min(sector,8-sector)],mirror:sector>4};}
function sectorAt(azimuth:number,backYaw:number){
 // Nearest octant; the positive-angle sector owns a boundary. Reduce before rounding.
 const units=((azimuth-backYaw)/(Math.PI/4))%8;
 return (Math.floor(units+.5+8*Number.EPSILON)+8)%8;
}
export function sampleAtlas(p:ClipAtlas,azimuth:number,backYaw:number,elapsed:number){
 const units=((azimuth-backYaw)/(Math.PI/4))%8;
 const sector=sectorAt(azimuth,backYaw),{view,mirror}=direction(sector);
 const frame=Math.floor(Math.max(0,elapsed)*p.fps)%p.frames;
 if(p.views[view])return {sector,view,mirror,frame};
 // Check adjacent octants in order of true circular distance. Prefer the requested side on ties.
 const order=Array.from({length:8},(_,i)=>i).sort((a,b)=>{
  const d=(n:number)=>Math.abs(((n-units+20)%8+8)%8-4);
  return d(a)-d(b)||Number(direction(b).mirror===mirror)-Number(direction(a).mirror===mirror)||a-b;
 });
 for(const i of order){const v=direction(i);if(p.views[v.view])return {sector:i,...v,frame};}return null;
}

// Prefer the closest registered bearing; ordered candidates break ties (e.g. seated before standing).
export function samplePose(candidates:readonly {clip:Clip;atlas:ClipAtlas;elapsed:number}[],azimuth:number,backYaw:number){
 const target=sectorAt(azimuth,backYaw);let best:(NonNullable<ReturnType<typeof sampleAtlas>>&{clip:Clip})|null=null,gap=Infinity;
 for(const {clip,atlas,elapsed} of candidates){const s=sampleAtlas(atlas,azimuth,backYaw,elapsed);if(!s)continue;
  const d=Math.abs(s.sector-target),steps=Math.min(d,8-d);
  if(steps<gap){best={...s,clip};gap=steps;if(!steps)break;}
 }
 return best;
}

export function related(c:Clip,moving:boolean):Clip[]{switch(c){case 'idle':return ['talk'];case 'work':return ['idle'];case 'walk':return moving?[]:['idle','work'];default:return ['idle','work'];}}
export type Pose='SEATED'|'STANDING';
export function sampleActor(requested:Clip,seated:boolean,azimuth:number,backYaw:number,elapsed:number,get:(clip:Clip,pose:Pose)=>ClipAtlas|undefined){
 const poses:Pose[]=seated?['SEATED','STANDING']:['STANDING'];
 const candidates=(clip:Clip,prefs:Pose[])=>prefs.flatMap(pose=>{
  const atlas=get(clip,pose);if(!atlas)return [];
  // A held neutral pose breathes in the renderer. An alert can gesture once, not loop a flash.
  const time=requested==='idle'||clip==='idle'?0:clip==='alert'?Math.min(elapsed,(atlas.frames-.5)/atlas.fps):elapsed;
  return [{clip,atlas,elapsed:time}];
 });
 // At a chair, a nearby seated angle of the requested action beats an exact standing angle.
 // Standing art is still available if no seated strip of that action has loaded.
 if(seated){const sample=samplePose(candidates(requested,['SEATED']),azimuth,backYaw);if(sample)return sample;
  if(requested==='lounge')return samplePose(candidates('work',['SEATED']).map(a=>({...a,elapsed:0})),azimuth,backYaw); }
 // For standing idle, use neutral art of the same character rather than suggesting desk work.
 if(requested==='idle')return samplePose([...candidates('idle',poses),...candidates('talk',['STANDING'])],azimuth,backYaw);
 // Never show a walking cycle as a fallback for an actor that is not moving.
 for(const clip of new Set([requested,...related(requested,requested==='walk'),'idle','talk'] as Clip[])){
  const sample=samplePose(candidates(clip,poses),azimuth,backYaw);if(sample)return sample;
 }
 return null;
}
export const fadeSeconds=.12;
type Fade={from:number;to:number;start:number};
export const weight=(s:Fade,now:number)=>s.from===s.to?1:Math.min(1,Math.max(0,(now-s.start)/fadeSeconds));
// Only decoded directions of the SAME clip may participate. Null clears all history immediately.
export function transition(s:Fade|null,target:number|null,now:number):Fade|null {
 if(target===null)return null;
 if(!s)return {from:target,to:target,start:now};
 const w=weight(s,now);
 if(target===s.to)return w===1&&s.from!==target?{from:target,to:target,start:now}:s;
 if(target===s.from&&w<1)return {from:s.to,to:target,start:now-(1-w)*fadeSeconds};
 return {from:w>=.5?s.to:s.from,to:target,start:now};
}