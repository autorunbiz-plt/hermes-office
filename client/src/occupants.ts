import * as T from 'three';
import {Ambient} from './ambient';
import {actorCard} from './card';
import {Actor} from './movement';
import {stations,type Floor} from './data';
import {Navigation} from './navigation';
import {lookKey,soloArt} from './solo-art';
import {MobileAtlas,mobileGraphics} from './mobile-atlas';

export function occupants(scene:T.Scene,soft:T.Texture,anchors:T.Vector3[]){
 const mobile=mobileGraphics()?new MobileAtlas():undefined;
 const nav=new Navigation(),ambient=new Ambient(),picks:T.Mesh[]=[];
 const actors=stations.map(s=>new Actor(s,nav));
 const slots=stations.map(()=>({id:'',key:'',card:null as ReturnType<typeof actorCard>,painted:false}));
 const textures=new Map<string,Promise<T.Texture<{width:number;height:number}>>>();
 const loader=new T.TextureLoader();
 const waiting:(()=>void)[]=[];let loading=0;
 function pump(){while(loading<3&&waiting.length){loading++;waiting.shift()!();}}
 function load(url:string){
  if(!textures.has(url))textures.set(url,new Promise<T.Texture<{width:number;height:number}>>((resolve,reject)=>{
   waiting.push(()=>{void loader.loadAsync(url).then(resolve,e=>{textures.delete(url);reject(e);}).finally(()=>{loading--;pump();});});
   pump();
  }));
  return textures.get(url)!;
 }
 let last:number|undefined;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 return {picks,homes:actors.map(a=>a.home.at),
  faceBearing(i:number){return slots[i].card?.faceBearing(actors[i].clip,actors[i].seated)??null;},
  seated(i:number){return actors[i].seated;},
  backYaw(i:number){return actors[i].backYaw;},
  deskClip(i:number){return actors[i].atDesk?actors[i].clip:null;},
  sample(i:number){return slots[i].painted?slots[i].card?.sample:null;},
  subject(i:number){return {actor:actors[i],painted:slots[i].painted};},
  restoreAtlases(){mobile?.clear();for(const slot of slots)slot.card?.restoreAtlases();},
  update(t:number,azimuth:number,floor:Floor){
   const dt=last===undefined?0:Math.min(.25,t-last);last=t;
   stations.forEach((station,i)=>{
    const r=floor.rows[i],slot=slots[i],id=r?.id??'',key=r?lookKey(r,i):'';
    const arriving=slot.id!==id;
    if(arriving||slot.key!==key){
     if(slot.card){const p=picks.indexOf(slot.card.card);if(p>=0)picks.splice(p,1);slot.card.dispose();slot.card=null;}
     if(arriving){ambient.forget(slot.id);actors[i]=new Actor(station,nav);}
     slot.id=id;slot.key=key;
     if(r)void soloArt(r,i).then(art=>{
      if(slot.id!==id||slot.key!==key||!art)return;
      const card=actorCard(scene,art,soft,mobile?url=>loader.loadAsync(url):load,mobile);if(!card)return;
      card.card.userData.id=station.id;picks.push(card.card);slot.card=card;
     });
    }
    const a=actors[i],goal=r?ambient.goal(r,i,t):null;
    if(arriving&&goal?.place==='ambient')Object.assign(a.position,goal.dock?.approach??goal.to);
    a.advance(goal,dt,actors);
    slot.painted=slot.card?.update(a,azimuth,t,reduced.matches)??false;
    if(slot.painted&&slot.card)anchors[i].copy(slot.card.head);
    else anchors[i].set(a.anchor.x,a.y+1.5,a.anchor.z);
   });
  },
 };
}
