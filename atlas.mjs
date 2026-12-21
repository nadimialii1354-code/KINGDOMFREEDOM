import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
const dir='public/atlas';
mkdirSync(dir,{recursive:true});
const write=(name,data)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(data));
async function get(url){
 const cache='.next/cache/atlas-v1';
 mkdirSync(cache,{recursive:true});
 const file=cache+'/'+url.split('/').pop();
 if(existsSync(file))return readFileSync(file);
 const r=await fetch(url,{signal:AbortSignal.timeout(35000)});
 if(!r.ok)throw Error(String(r.status));
 const data=Buffer.from(await r.arrayBuffer());
 if(data.length>500000)writeFileSync(file,data);
 return data;
}
async function cities(){
 const b=await get('https://download.geonames.org/export/dump/cities500.zip');
 const i=b.indexOf(Buffer.from('PK\x03\x04'));
 const start=i+30+b.readUInt16LE(i+26)+b.readUInt16LE(i+28);
 const raw=inflateRawSync(b.subarray(start),{maxOutputLength:250000000}).toString();
 const tiles=new Map();
 let total=0;
 for(const line of raw.split('\n')){
  const f=line.split('\t');if(f.length<18)continue;
  const lon=Number(f[5]),lat=Number(f[4]),pop=Number(f[14]);
  const local=f[8]==='IR'?f[3].split(',').find(n=>/^[آ-ی ‌]+$/.test(n)):null;
  const row=[local||f[1],Math.round((lon+180)*1e5/3)/1e4,Math.round((90-lat)*1e5/3)/1e4,pop,f[7]==='PPLC'?1:0,f[8]];
  const key=Math.floor(row[1]/50)+'-'+Math.floor(row[2]/50);
  if(!tiles.has(key))tiles.set(key,[]);
  tiles.get(key).push(row);total++;
 }
 if(total<100000)throw Error('City data incomplete');
 const major=[];
 for(const [key,rows] of tiles){
  rows.sort((a,b)=>b[4]-a[4]||b[3]-a[3]);
  write(key,rows);major.push(...rows.filter(r=>r[4]||r[3]>=100000));
 }
 write('major',major.sort((a,b)=>b[4]-a[4]||b[3]-a[3]));
 write('index',Array.from(tiles.keys()));
 console.log('Geonames cities:',total,tiles.size);
}
async function atlas(){
 const map=JSON.parse(await get('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json'));
 write('map',map);
 const names=map.objects.countries.geometries.map(g=>g.properties.name);
 console.log('Atlas tail',names.slice(195).join('|'));
}
await Promise.all([cities(),atlas()]);
async function relief(){
 const zip=await get("https://naturalearth.s3.amazonaws.com/50m_raster/SR_50M.zip");
 const end=zip.lastIndexOf(Buffer.from("PK\x05\x06"));
 let p=zip.readUInt32LE(end+16);
 while(zip.readUInt32LE(p)===0x02014b50){
  const n=zip.readUInt16LE(p+28),name=zip.toString("utf8",p+46,p+46+n);
  if(/\.tif$/i.test(name)&&!name.includes("__MACOSX")){
   const head=zip.readUInt32LE(p+42),start=head+30+zip.readUInt16LE(head+26)+zip.readUInt16LE(head+28);
   const packed=zip.subarray(start,start+zip.readUInt32LE(p+20));
   const image=zip.readUInt16LE(p+10)===8?inflateRawSync(packed,{maxOutputLength:280000000}):packed;
   const sharp=(await import("sharp")).default;
   await sharp(image).resize(8192,4096,{fit:"fill"}).greyscale().linear(1.6,-85).webp({quality:88}).toFile(dir+"/relief.webp");
   console.log("Relief prepared",name);return;
  }
  p+=46+n+zip.readUInt16LE(p+30)+zip.readUInt16LE(p+32);
 }
 throw Error("No relief image");
}
async function rivers(){
 const data=JSON.parse(await get("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson"));
 const paths=["","",""];
 for(const f of data.features){
  const g=f.geometry;if(!g)continue;
  const level=f.properties.scalerank<=3?0:f.properties.scalerank<=5?1:2;
  for(const line of g.type==="LineString"?[g.coordinates]:g.coordinates){
   paths[level]+=line.map(([x,y],i)=>(i?"L":"M")+((x+180)*10/3).toFixed(3)+" "+((90-y)*10/3).toFixed(3)).join("");
  }
 }
 write("rivers",paths);console.log("Rivers prepared",paths.map(p=>p.length));
}
await Promise.all([relief(),rivers()]);
// One coastal staging point on the main polygon, plus border connectivity.
const world=JSON.parse(readFileSync(dir+'/map.json','utf8')), citiesByName=JSON.parse(readFileSync(dir+'/objectives-v1.json','utf8'));
const names=world.objects.countries.geometries;
const inland=new Set("Afghanistan|Andorra|Armenia|Austria|Azerbaijan|Belarus|Bhutan|Bolivia|Botswana|Burkina Faso|Burundi|Central African Rep.|Chad|Czechia|eSwatini|Ethiopia|Hungary|Kazakhstan|Kosovo|Kyrgyzstan|Laos|Lesotho|Liechtenstein|Luxembourg|Macedonia|Malawi|Mali|Moldova|Mongolia|Nepal|Niger|Paraguay|Rwanda|San Marino|Serbia|Slovakia|S. Sudan|Switzerland|Tajikistan|Turkmenistan|Uganda|Uzbekistan|Vatican|Zambia|Zimbabwe|Siachen Glacier|Antarctica|Palestine".split("|"));
const arcs=world.arcs.map(line=>{let x=0,y=0;return line.map(([a,b])=>[(180+world.transform.translate[0]+(x+=a)*world.transform.scale[0])*10/3,(90-world.transform.translate[1]-(y+=b)*world.transform.scale[1])*10/3]);});
const idx=x=>x<0?~x:x;
const owners=new Map(),adj={},out={};
for(const g of names){
 const n=g.properties.name;adj[n]=new Set();
 for(const j of g.arcs.flat(3)){
  const a=idx(j),v=owners.get(a)||new Set();
  for(const other of v)if(n!==other){adj[n].add(other);adj[other].add(n);}
  v.add(n);owners.set(a,v);
 }
}
for(const g of names){
 const n=g.properties.name;
 const home=citiesByName[n]?.[0];
 const rings=(g.type==='Polygon'?[g.arcs]:g.arcs).map(p=>p[0]);
 const ports=rings.flatMap(r=>r.filter(j=>owners.get(idx(j)).size===1).flatMap(j=>arcs[idx(j)]));
 const candidates=ports.filter(([x,y])=>!(n==='Iran'&&y<194)&&!(n==='Russia'&&x>735&&x<765&&y>139&&y<168));
 const loc=home?candidates.sort(([x,y],[a,b])=>(x-home[1])**2+(y-home[2])**2-(a-home[1])**2-(b-home[2])**2)[0]:candidates[0];
 const visited=new Set([n]);for(const v of visited)for(const w of adj[v])visited.add(w);
 out[n]=[[...visited].sort()[0],...((inland.has(n)||!loc)?[]:loc.map(x=>+x.toFixed(3)))];
}
write('coastal-bases',out);
console.log("Naval bases",Object.values(out).filter(p=>p.length===3).length,out.Iran,out.Germany);
