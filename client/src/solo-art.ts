import {authored,type View,type ClipAtlas} from './atlas';
import {type Clip} from './movement';
import {type ArtSlot,safeArt} from './card';
import {starterLook,type Agent} from './data';

const frameCount={idle:1,talk:1,alert:1,work:2,walk:4,lounge:1} as const;
const fps={idle:1,talk:1,alert:1,work:2,walk:6,lounge:1};
const pending=new Map<string,Promise<ArtSlot|null>>();
interface Frame {pose:'STANDING'|'SEATED';top:number;bottom:number;seat_y:number|null;head_x?:number}
interface Strip {file:string;mirrored?:boolean;frames:Frame[]}
const bounded=(n:unknown,min:number,max:number):n is number=>Number.isInteger(n)&&Number(n)>=min&&Number(n)<=max;

// Convert local per-strip registers into the directional atlas data consumed by the scene.
async function load(id:string,revision?:string|null):Promise<ArtSlot|null>{
 const custom=/^custom-[a-f0-9]{20}$/.test(id);
 const root=`/${custom?'custom':'starters'}/${id}`;
 const response=await fetch(`${root}/manifest.json`,{cache:'no-store'});if(!response.ok)return null;
 const manifest=await response.json() as {clips?:Partial<Record<Clip,Partial<Record<View,Strip>>>>};
 const slot:ArtSlot={portrait:null,clips:{},entries:{},mirrors:{}};
 for(const clip of Object.keys(frameCount) as Clip[]){
  const views:ClipAtlas['views']={},entries:NonNullable<ArtSlot['entries'][Clip]>={},mirrors:NonNullable<ArtSlot['mirrors'][Clip]>={};
  // Reuse a held seated frame at the sofa if a custom pack has no authored lounge pose.
  const strips=manifest.clips?.[clip];
  for(const view of authored){
   const s=strips?.[view],count=frameCount[clip],seated=clip==='work'||clip==='lounge';
   if(!s||typeof s.file!=='string'||!Array.isArray(s.frames)||s.frames.length!==count)continue;
   if(!s.frames.every(f=>f&&f.pose===(seated?'SEATED':'STANDING')&&bounded(f.top,0,447)&&bounded(f.bottom,f.top+1,448)&&(seated?bounded(f.seat_y,f.top+1,f.bottom-1):f.seat_y===null)))continue;
   let url:string;try{url=safeArt(`${root}/${s.file}`);}catch{continue;}
   views[view]=url;mirrors[view]=s.mirrored===true;
   const seat=seated?s.frames[0].seat_y:null;
   entries[view]={pose:s.frames[0].pose,seat,s:1,f:s.frames.map(f=>[f.top,f.bottom,bounded(f.head_x,0,384)?f.head_x:192,f.seat_y??-1])};
  }
  if(Object.keys(views).length){
   slot.clips[clip]={views,frames:frameCount[clip],fps:fps[clip],frameWidth:384,frameHeight:448,height:1.72,pivot:[.5,0]};
   slot.entries[clip]=entries;slot.mirrors[clip]=mirrors;
  }
 }
 if(!Object.keys(slot.clips).length)return null;
 slot.portrait=slot.clips.idle?.views.front??null;
 return slot;
}
function get(id:string,revision?:string|null){
 const key=`${id}/${revision??''}`;
 if(!pending.has(key)){
  if(pending.size>=32)pending.delete(pending.keys().next().value!);
  pending.set(key,load(id,revision).catch(()=>null));
 }
 return pending.get(key)!;
}
export function lookKey(row:Agent,i:number){return `${row.look??starterLook(i)?.id??''}/${row.look_revision??''}`;}
export async function soloArt(row:Agent,i:number){
 const fallback=starterLook(i)?.id;
 const choice=row.look&&/^(?:[a-z0-9-]+|custom-[a-f0-9]{20})$/.test(row.look)?row.look:fallback;
 return (choice?await get(choice,row.look_revision):null)??(fallback&&fallback!==choice?await get(fallback):null);
}
