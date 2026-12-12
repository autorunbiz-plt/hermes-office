import {type Agent} from './data';
import {coffee,coffeeSpots,sofaSeats} from './layout';
import {type Intent} from './movement';

// Stable per-agent idle slots; stagger coffee breaks to leave the aisle free.
export class Ambient {
 private started=new Map<string,number>();
 goal(row:Agent,i:number,now:number):Intent|null {
  if(row.status!=='idle'){
   this.started.delete(row.id);
   if(row.status==='working')return {place:'desk',clip:'work',slot:0};
   if(row.status==='offline')return {place:'desk',clip:'idle',slot:0};
   return null;
  }
  if(!this.started.has(row.id))this.started.set(row.id,now);
  const age=now-this.started.get(row.id)!;
  if(i<3&&(age+4*i)%68<50)return {place:'ambient',clip:'lounge',slot:i,dock:sofaSeats[i===1?1:i===0?0:2]};
  return {place:'ambient',clip:'idle',slot:i+4,to:coffeeSpots[i],face:coffee};
 }
}
