// Ship space is bow +X, port +Y, up +Z. All assets share a 10-unit hull.
type V=[number,number,number];
type Face=[V,V,V,number];
const cache=new Map<string,Face[]>();
function mesh(kind:string) {
 const saved=cache.get(kind);if(saved)return saved;
 const faces:Face[]=[];
 const deck=0x566876,steel=0x98a9af,edge=0xd6ded5,dark=0x283c49,glass=0x174559,red=0xb54c36,gold=0xf4b442;
 function quad(a:V,b:V,c:V,d:V,k:number){faces.push([a,b,c,k],[a,c,d,k])}
 function section(points:[number,number][],z:number,h:number,k:number,top=k,taper=1){
   const cx=points.reduce((v,p)=>v+p[0],0)/points.length,cy=points.reduce((v,p)=>v+p[1],0)/points.length;
   const a:V[]=points.map(([x,y])=>[x,y,z]),b:V[]=points.map(([x,y])=>[cx+(x-cx)*taper,cy+(y-cy)*taper,z+h]);
   for(let i=0;i<a.length;i++){
    const j=(i+1)%a.length;
    quad(a[i],a[j],b[j],b[i],k);
    faces.push([[cx,cy,z+h],b[i],b[j],top]);
   }
 }
 function box(x:number,y:number,z:number,l:number,w:number,h:number,k:number,top=k,taper=1){
  section([[x-l/2,y-w/2],[x+l/2,y-w/2],[x+l/2,y+w/2],[x-l/2,y+w/2]],z,h,k,top,taper)
 }
 function disk(x:number,y:number,z:number,r:number,h:number,k:number,top=k,taper=1){
  section(Array.from({length:16},(_,i)=>[x+r*Math.cos(i*Math.PI/8),y+r*Math.sin(i*Math.PI/8)] as [number,number]),z,h,k,top,taper)
 }
 function mast(x:number,y:number,z:number){
   disk(x,y,z,.068,1.16,deck,edge,.55);box(x,y,z+.7,.08,.8,.05,steel);
   box(x,y,z+1.09,.12,.62,.16,edge);box(x,y,z+1.12,.14,.58,.08,dark);
   disk(x,y,z+1.25,.045,.08,red)
 }
 function bridge(x:number,y:number,z:number,w:number){
   box(x,y,z,1.22,w,.57,steel,deck,.8);
   box(x,y,z+.57,1.14,w+.12,.09,edge);
   box(x,y,z+.66,1,w,.23,glass,glass,1.04);
   for(let i=-2;i<=2;i++)box(x+.515,y+i*w*.219,z+.65,.05,.036,.25,edge);
   box(x,y,z+.89,1.12,w+.11,.08,edge,deck);mast(x-.16,y,z+.97)
 }
 if(kind==="radio"){
   box(0,0,-2.6,5,2.55,5.8,0x43584c,0x72816a);
   box(0,-1.31,.9,4,.18,1.8,dark);box(0,-1.42,.9,3.65,.08,1.44,0x329489);
   for(let i=0;i<9;i++)box(i*.38-1.5,-1.5,.4,.19,.08,.24+Math.abs(Math.cos(i*.9))*.78,0xaaffbf);
   for(let i=0;i<6;i++)box(0,-1.32,-2+i*.31,3.8,.18,.14,0x142127);
   disk(-1.58,0,3.2,.22,.45,0x1a2e37);disk(-1.58,0,3.6,.11,2.6,dark);
   disk(1.4,0,3.2,.53,.56,dark,steel);disk(0,0,3.2,.32,.36,gold)
 } else if(kind==="sub"){
   const rings=[[-5,.04],[-4.3,.28],[-3,.57],[-1,.73],[2.5,.71],[3.8,.59],[4.55,.4],[4.85,.08]];
   const point=(i:number,j:number):V=>[rings[i][0],rings[i][1]*Math.cos(j*Math.PI/12),.09+rings[i][1]*Math.sin(j*Math.PI/12)];
   for(let i=0;i<rings.length-1;i++)for(let j=0;j<12;j++)quad(point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j),j===1||j===10?deck:0x344952);
   box(.17,0,.7,1.39,.52,1.04,deck,dark,.68);box(.3,0,1.21,.45,2.51,.09,deck);
   box(-4.23,0,.22,.67,2.02,.09,deck);box(-4.23,0,.15,.89,.12,.84,deck,steel,.51);
   for(let i=0;i<3;i++)disk(i*.27-.18,0,1.65,.044,.84-i*.17,steel,red);
   box(-.1,0,2.44,.21,.105,.09,0x1a2e37);box(.39,0,1.48,.52,.468,.12,edge)
 } else {
   const width=kind==="carrier"?1.26:kind==="cargo"?1.15:.91;
   const hull:[number,number][]=[[-4.9,-.6],[-4.1,-width],[2.55,-width],[4.12,-width*.65],[5.1,0],[4.12,width*.65],[2.55,width],[-4.1,width],[-4.9,.6]];
   section(hull,0,.24,red,red,1.02);
   section(hull,.21,.65,kind==="cargo"?0x315369:steel,deck,1.04);
   if(kind==="carrier"){
    section([[-5,-1.41],[3.81,-1.41],[5.1,-.91],[5.1,1.09],[4.3,1.49],[-5,1.49]],.84,.27,steel,0x435865);
    for(const y of [-1.25,.27,1.32])box(-.12,y,1.12,9.45,.048,.02,edge);
    for(let i=-4;i<=4;i++)box(i,-.5,1.12,.53,.06,.02,gold);
    for(let i=0;i<6;i++)box(-4.5+i*.17,-.5,1.12,.07,1.21,.02,edge);
    bridge(-.72,.93,1.11,.75);
    for(const x of [-3.9,-2.59,1.2,2.58,3.91]){
      box(x,.8,1.18,1,.135,.12,edge);box(x-.14,.8,1.19,.27,.83,.068,steel);
      box(x-.38,.8,1.25,.21,.06,.22,edge);box(x+.18,.8,1.27,.21,.11,.08,glass)
    }
   }else if(kind==="cargo"){
    bridge(-3.26,0,1.14,1.63);box(-3.25,0,.86,1.91,1.9,.37,edge);
    box(-4.03,0,1.22,.43,.57,1.1,red,dark);
    for(let i=0;i<4;i++)for(let j=0;j<3;j++)for(let k=0;k<(i===3?1:2);k++){
      const x=-1.48+i*1.37,y=(j-1)*.66,z=.86+k*.54;
      box(x,y,z,1.31,.62,.51,[0x2f8290,0xc75c40,0xcd9144,0x6f889a][(i+j+2*k)%4]);
      for(const d of [-.59,.59])box(x+d,y,z+.01,.046,.64,.51,deck)
    }
   }else{
    bridge(.72,0,.86,1.3);box(-.88,0,.86,1.71,1.33,.47,deck,steel);
    for(const x of [-1.29,-.59]){
     disk(x,0,1.3,.34,.82,steel,dark,.8);disk(x,0,2.02,.3,.16,0x1a2e37)
    }
    for(const x of [-3.54,-2.34,2.01,3.34]){
     const dir=Math.sign(x),z=Math.abs(x)<3?1.19:.88;
     disk(x,0,.86,.51,z-.8,deck);
     box(x,0,z,.86,.93,.45,steel,edge,.71);
     for(const y of [-.155,.155])box(x+dir*.81,y,z+.31,1.15,.077,.094,dark)
    }
    for(let i=-4;i<=4;i++)for(const d of [-1,1])box(i*.79,d*.955,.68,.124,.026,.09,0x1a2e37);
   }
 }
 cache.set(kind,faces);return faces;
}
export function project(kind:string,yaw:number,tilt:number,size:number){
 const pixels=new Uint8ClampedArray(size*size*4),depth=new Float32Array(size*size).fill(-100);
 const c=Math.cos(yaw),s=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt),scale=size/11.6;
 const view=([x,y,z]:V):V=>{
  const f=x*s+y*c,up=z-(kind==="radio"?1.8:1);
  return [size*.5+scale*(x*c-y*s),size*.5-scale*(up*ct+f*st),up*st-f*ct]
 };
 for(const [p,q,r,color] of mesh(kind)){
  const [x,y,z]=view(p),[x1,y1,z1]=view(q),[x2,y2,z2]=view(r);
  const a=x1-x,b=y1-y,d=x2-x,e=y2-y,k=z1-z,l=z2-z,area=a*e-b*d;
  if(Math.abs(area)<.001)continue;
  const nx=b*l-k*e,ny=k*d-a*l;
  const shade=.57+.66*Math.max(0,Math.sign(area)*(-.39*nx-.65*ny+.64*area)/Math.hypot(nx,ny,area));
  const red=(color>>16)*shade,green=((color>>8)&255)*shade,blue=(color&255)*shade;
  const lo=Math.max(0,Math.floor(Math.min(x,x1,x2))),hi=Math.min(size-1,Math.ceil(Math.max(x,x1,x2)));
  const bottom=Math.min(size-1,Math.ceil(Math.max(y,y1,y2)));
  for(let j=Math.max(0,Math.floor(Math.min(y,y1,y2)));j<=bottom;j++)for(let i=lo;i<=hi;i++){
    const u=((i-x)*e-(j-y)*d)/area,v=((j-y)*a-(i-x)*b)/area;
    if(u<0||v<0||u+v>1)continue;
    const index=j*size+i,h=z+u*k+v*l;
    if(depth[index]>=h)continue;
    depth[index]=h;
    pixels.set([red,green,blue,255],4*index)
  }
 }
 return pixels;
}
