import * as T from 'three';

export const mobileAtlasBudget=96_000_000;
export const mobileGraphics=()=>matchMedia('(max-width:760px), (pointer:coarse) and (hover:none) and (max-width:1024px)').matches;
export type AtlasTexture=T.Texture<{width:number;height:number}>;
const rgbaMipBytes=(w:number,h:number)=>{let n=0;do{n+=4*w*h;if(w===1&&h===1)return n;w=Math.max(1,w>>1);h=Math.max(1,h>>1);}while(true);};

/** Mobile-only decoded texture residency. Pinned strips are never evicted. */
export class MobileAtlas {
 private bytes=0;
 private entries=new Map<AtlasTexture,{bytes:number;drop:()=>void}>();
 private inUse=new Map<object,AtlasTexture[]>();
 private queue:(()=>Promise<void>)[]=[];
 private busy=0;
 get residentBytes(){return this.bytes;}
 get residentCount(){return this.entries.size;}
 enqueue(job:()=>Promise<void>){this.queue.push(job);this.pump();}
 private pump(){while(this.busy<3&&this.queue.length){this.busy++;void this.queue.shift()!().finally(()=>{this.busy--;this.pump();});}}
 use(owner:object,...strips:AtlasTexture[]){
  if(strips.length)this.inUse.set(owner,strips);else this.inUse.delete(owner);
  for(const t of strips){const e=this.entries.get(t);if(e){this.entries.delete(t);this.entries.set(t,e);}}
 }
 clear(){for(const t of [...this.entries.keys()])this.drop(t);this.inUse.clear();}
 remove(t:AtlasTexture){this.drop(t);}
 private drop(t:AtlasTexture){const e=this.entries.get(t);if(e){this.entries.delete(t);this.bytes-=e.bytes;t.dispose();e.drop();}}
 add(image:CanvasImageSource|{width:number;height:number},width:number,height:number,drop:()=>void,mipmaps=false):AtlasTexture|null{
  const bytes=mipmaps?rgbaMipBytes(width,height):4*width*height;
  if(bytes>mobileAtlasBudget)return null;
  if(this.bytes+bytes>mobileAtlasBudget){const pinned=new Set([...this.inUse.values()].flat());for(const t of this.entries.keys()){if(!pinned.has(t))this.drop(t);if(this.bytes+bytes<=mobileAtlasBudget)break;}}
  if(this.bytes+bytes>mobileAtlasBudget)return null;
  const scratch=document.createElement('canvas');scratch.width=width;scratch.height=height;
  const g=scratch.getContext('2d');if(!g)throw Error('Cannot resize mobile atlas');g.imageSmoothingQuality='high';g.drawImage(image as CanvasImageSource,0,0,width,height);
  const t=new T.CanvasTexture(scratch);t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=mipmaps;t.minFilter=mipmaps?T.LinearMipmapLinearFilter:T.LinearFilter;t.magFilter=T.LinearFilter;
  const free=()=>{scratch.width=scratch.height=0;t.onUpdate=null;};t.onUpdate=free;
  this.entries.set(t,{bytes,drop:()=>{free();drop();}});this.bytes+=bytes;return t;
 }
}