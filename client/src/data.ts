export type Status='working'|'idle'|'offline'|'unknown';
export const statusLabel:Record<Status,string>={working:'Working',idle:'Idle',offline:'Offline',unknown:'Status unknown'};
export interface Agent {id:string;name:string;status:Status;model:string|null;last_active:number|null;look:string|null;look_revision?:string|null}
export interface Floor {rows:Agent[];extra:number}
export interface Station {id:string;x:number;z:number;yaw:number}
export const stations:readonly Station[]=[
 {id:'desk-1',x:.94,z:1.18,yaw:0},
 {id:'desk-2',x:-1.24,z:1.18,yaw:0},
 {id:'desk-3',x:3.12,z:1.18,yaw:0},
 {id:'desk-4',x:-1.23,z:3.64,yaw:0},
];
export function duration(at:number){
 const age=Math.max(0,Date.now()/1000-at);
 if(age<60)return `${Math.floor(age)}s`;
 if(age<3600)return `${Math.floor(age/60)}m`;
 if(age<86400)return `${Math.floor(age/3600)}h`;
 return `${Math.floor(age/86400)}d`;
}
export interface Look {id:string;name:string;design:string;available:boolean}
let available:Look[]=[];
export function starterCatalog(looks:Look[]){available=looks.filter(l=>l.available&&/^[a-z0-9-]+$/.test(l.id));}
export function starterLook(i:number){return available[i%available.length]??null;}
