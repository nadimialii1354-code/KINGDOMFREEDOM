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
const codes=(await get("https://download.geonames.org/export/dump/countryInfo.txt")).toString().split("\n").filter(s=>s&&!s.startsWith("#")).map(s=>s.split("\t"));
const byNumber=new Map(codes.map(row=>[Number(row[2]),row[0]]));
const read=name=>JSON.parse(readFileSync(dir+"/"+name+".json","utf8"));
const objectives={};
const all=read("index").flatMap(read);
const overrides={"N. Cyprus":"CY","Kosovo":"XK","Somaliland":"SO","W. Sahara":"EH"};
for(const g of read("map").objects.countries.geometries){
 const n=g.properties.name,code=overrides[n]||byNumber.get(Number(g.id));
 if(!code)continue;
 const rows=all.filter(r=>r[5]===code).sort((a,b)=>b[4]-a[4]||b[3]-a[3]);
 const selected=[];
 for(const r of rows){
  if(n==="N. Cyprus"&&r[2]>182.7||n==="Cyprus"&&r[2]<182.7)continue;
  if(n==="Somaliland"&&r[2]>273||n==="Somalia"&&r[2]<273)continue;
  if(selected.some(v=>Math.hypot(v[1]-r[1],v[2]-r[2])<1.05||v[0]===r[0]))continue;
  selected.push([r[0],+r[1].toFixed(3),+r[2].toFixed(3)]);
  if(selected.length===5)break;
 }
 if(selected.length)objectives[n]=selected;
}
write("cities-v1",objectives);
console.log("Strategic cities",Object.keys(objectives).length,Object.values(objectives).flat().length,objectives.Iran);
