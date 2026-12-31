import {type Agent,stations} from './data';
import {coffee,coffeeSpots,deskDock,roomExit,sofaSeats} from './layout';
import {type Intent} from './movement';

// Stable per-agent idle slots; stagger coffee breaks to leave the aisle free.
export class Ambient {
 private started=new Map<string,number>();
 private online=new Set<string>();
 forget(id:string){this.started.delete(id);this.online.delete(id);}
 goal(row:Agent,i:number,now:number):Intent|null {
  if(row.status==='working'||row.status==='idle')this.online.add(row.id);
  if(row.status!=='idle'){
   this.started.delete(row.id);
   if(row.status==='working')return {place:'desk',clip:'work',slot:0};
   if(row.status==='offline')return {place:'ambient',clip:'idle',slot:100+i,to:deskDock(stations[i]).approach,exit:this.online.has(row.id)?roomExit:undefined,face:coffee};
   return null;
  }
  if(!this.started.has(row.id))this.started.set(row.id,now);
  const age=now-this.started.get(row.id)!;
  if(i<3&&(age+4*i)%68<50)return {place:'ambient',clip:'lounge',slot:i,dock:sofaSeats[i===1?1:i===0?0:2]};
  return {place:'ambient',clip:'idle',slot:i+4,to:coffeeSpots[i],face:coffee};
 }
}
