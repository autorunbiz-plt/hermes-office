import assert from 'node:assert/strict';
import {Ambient} from '../src/ambient';
import {stations,type Agent} from '../src/data';
import {distance,roomExit} from '../src/layout';
import {localClockLighting} from '../src/lighting';
import {Actor} from '../src/movement';
import {Navigation} from '../src/navigation';

const clock=(h:number,m=0,s=0)=>localClockLighting(new Date(2026,11,31,h,m,s));
assert.equal(clock(2).daylight,0);
assert.equal(clock(12).daylight,1);
assert.equal(clock(23).daylight,0);
assert.ok(clock(7).daylight<clock(8).daylight);
assert.ok(clock(16).daylight>clock(17).daylight);
assert.ok(clock(6,0,1).daylight-clock(5,59,59).daylight<.001);
assert.ok(clock(17,59,59).daylight-clock(18,0,1).daylight<.001);
for(const [i,station] of stations.entries()){
 for(const status of ['working','idle'] as const){
  const ambient=new Ambient(),actor=new Actor(station,new Navigation());
  const row:Agent={id:'example',name:'Example',status:'offline',model:null,last_active:null,look:'hoodie'};
  const initial=ambient.goal(row,i,0);
  assert.ok(initial&&!initial.exit);
  const online=ambient.goal({...row,status},i,0);
  for(let j=0;j<600;j++)actor.advance(online,1/60);
  assert.notEqual(actor.clip,null);
  const offline=ambient.goal(row,i,11);
  assert.deepEqual(offline?.exit,roomExit);
  let walked=false;
  for(let j=0;j<1200;j++){
   actor.advance(offline,1/60);
   walked||=actor.clip==='walk';
   if(actor.clip===null)break;
  }
  assert.ok(walked,`${station.id} from ${status}: never walked`);
  assert.equal(actor.clip,null);
  assert.ok(distance(actor.position,roomExit)<1e-6,`${station.id} from ${status}: did not reach the door`);
 }
}
console.log('Local dawn/dusk and eight station-to-door paths passed.');
