export interface ClockLighting {
  hour:number;
  daylight:number;
  key:number;
  hemisphere:number;
  edge:number;
  warmth:number;
}

/** Smooth local civil-time daylight curve: dawn 06:00, dusk 18:00. */
export function localClockLighting(date:Date):ClockLighting {
  const hour=date.getHours()+date.getMinutes()/60+date.getSeconds()/3600;
  const daylight=Math.max(0,Math.sin(Math.PI*(hour-6)/12));
  return {hour,daylight,key:.42+1.18*daylight,hemisphere:.88+.78*daylight,edge:.30+.30*daylight,warmth:Math.max(0,1-daylight)};
}
