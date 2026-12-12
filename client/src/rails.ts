// Only presentation preferences are stored. No identities, events, samples or timestamps.
const names={left:'My agents',right:'Inspector'} as const;
type Rail=keyof typeof names;
const rails=Object.keys(names) as Rail[];
const icons:Record<Rail,string>={left:'<circle cx="8" cy="7" r="2.6"/><path d="M3 17v-1a5 5 0 0 1 10 0v1M14 5a2.6 2.6 0 0 1 0 5m1 2a4 4 0 0 1 3 4v1"/>',right:'<rect x="2.5" y="4" width="15" height="12" rx="2"/><circle cx="7.4" cy="9" r="1.4"/><path d="M5 13q2.4-3 4.8 0M12 8h3m-3 3h3"/>'};
export function railToggle(k:Rail){return `<button type="button" id="toggle-${k}" class="railToggle" aria-controls="${k}Body"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg><span>${names[k]}</span><b aria-hidden="true"></b></button>`;}
export function installRails(main:HTMLElement){
 const phone=matchMedia('(max-width:760px)'),wide=matchMedia('(min-width:1101px)');
 const key=(k:Rail)=>'office.layout.v1.'+(phone.matches?'phone':wide.matches?'wide':'compact')+'.'+k;
 const saved=new Map<string,boolean>();
 function get(k:Rail){const id=key(k);if(saved.has(id))return saved.get(id)!;try{const v=localStorage.getItem(id);if(v==='1'||v==='0')return v==='1';}catch{/* storage disabled */}return wide.matches;}
 function store(k:Rail,open:boolean){const id=key(k);saved.set(id,open);try{localStorage.setItem(id,open?'1':'0');}catch{/* retain in memory */}}
 const button=(k:Rail)=>document.getElementById('toggle-'+k) as HTMLButtonElement;
 function render(){for(const k of rails){const open=get(k),b=button(k),label=(open?'Collapse ':'Expand ')+names[k];main.dataset[k]=open?'open':'closed';document.getElementById(k+'Body')!.hidden=!open;b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',label);b.title=label;}}
 function set(k:Rail,on:boolean){store(k,on);if(phone.matches&&on)store(k==='left'?'right':'left',false);render();}
 for(const k of rails)button(k).onclick=()=>set(k,!get(k));
 phone.addEventListener('change',render);wide.addEventListener('change',render);render();
 return {closeInspector(){set('right',false);},openInspector(){set('right',true);if(phone.matches)button('right').focus();}};
}
