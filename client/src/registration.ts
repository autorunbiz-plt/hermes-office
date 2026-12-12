export type Entry={pose:string;seat:number|null;s:number;f:number[][]};
export const standingHeight=1.72;
// One four-second cycle, with no per-frame changes to the painted cell.
export const idleBreath=(seconds:number)=>1+.007*Math.sin(seconds*Math.PI/2);
export function geometry(e:Entry,frame:number,seatY:number|null,floor:number,breath=1){
 const [top,bottom,headX]=e.f[frame%e.f.length];const sitting=e.pose==='SEATED';if(sitting&&seatY===null)throw Error('Seated pose without furniture');
 const pin=sitting?(e.f[frame%e.f.length][3]??e.seat!):bottom,base=sitting?seatY!:floor;
 // Use one source-pixel scale for X and Y. Only the lower part of a seated pose
 // may compress vertically to fit between the real cushion and the floor.
 const scale=sitting?Math.min(.85/Math.max(1,pin-top),Math.max(.68/Math.max(1,pin-top),1.34/(bottom-top))):standingHeight/(bottom-top);
 const sy=scale*breath,leg=sitting?Math.min(scale,Math.max(.001,base-floor)/Math.max(1,bottom-pin)):sy;
 return {sx:sy,sy,leg,pin,base,headX,top,head:base+(pin-top)*sy,feet:base+(pin-bottom)*leg};
}
