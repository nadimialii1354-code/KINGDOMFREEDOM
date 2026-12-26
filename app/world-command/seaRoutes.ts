import data from "./waterways.json";
type Point=[number,number];
const graph:number[][]=data.graph,nodes=data.nodes as Point[],roots:Record<string,number>=data.roots;
export const waterPoint=(key:string|number):Point|undefined=>nodes[roots[key]];
type Voyage={points:Point[];length:number;path:string};
const cache=new Map<string,Voyage|null>();
const length=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function route(from:string|number,to:string|number):Voyage|null{
 const key=from+"|"+to;
 if(cache.has(key))return cache.get(key)!;
 const a=roots[from],b=roots[to];
 if(a===undefined||b===undefined)return null;
 const cost=new Float64Array(nodes.length).fill(Infinity),prev=new Int32Array(nodes.length).fill(-1);
 const open=new Set([a]);cost[a]=0;
 while(open.size){
  let u=-1,best=Infinity;
  for(const n of open){
   const f=cost[n]+length(nodes[n],nodes[b]);
   if(f<best){best=f;u=n}
  }
  if(u===b)break;
  open.delete(u);
  for(const v of graph[u]){
   const c=cost[u]+length(nodes[u],nodes[v]);
   if(c<cost[v]){cost[v]=c;prev[v]=u;open.add(v)}
  }
 }
 if(cache.size>240)cache.clear();
 if(!Number.isFinite(cost[b])){cache.set(key,null);return null}
 const points:Point[]=[];
 for(let i=b;i!==-1;i=prev[i])points.push(nodes[i]);
 points.reverse();
 const value={points,length:cost[b],path:"M"+points.join("L")};
 cache.set(key,value);return value;
}
export function sailAt(v:Voyage,f:number){
 let remaining=v.length*Math.max(0,Math.min(1,f));
 for(let i=1;i<v.points.length;i++){
  const a=v.points[i-1],b=v.points[i],d=length(a,b);
  if(remaining<=d||i===v.points.length-1){
   const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.min(1,remaining/(d||1));
   return {x:a[0]+dx*t,y:a[1]+dy*t,dx,dy};
  }
  remaining-=d;
 }
 return {x:v.points[0][0],y:v.points[0][1],dx:1,dy:0};
}
export function departure(s:{port:string;fromZone?:number;x:number;y:number}){
 if(s.fromZone!==undefined)return s.fromZone<0?s.port:s.fromZone;
 // Existing matches before v40 only recorded the source coordinates.
 let best=Infinity,from=s.port;
 for(const key of [s.port,...Object.keys(roots).filter(k=>/^\d+$/.test(k))]){
  const pos=waterPoint(key);if(!pos)continue;
  const d=length(pos,[s.x,s.y]);if(d<best){from=key;best=d}
 }
 return from;
}
