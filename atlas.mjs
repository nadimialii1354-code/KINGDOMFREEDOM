import {mkdirSync,writeFileSync} from 'node:fs';
import {inflateRawSync} from 'node:zlib';
const dir='public/atlas';
mkdirSync(dir,{recursive:true});
const write=(name,data)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(data));
async function get(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(35000)});
 if(!r.ok)throw Error(String(r.status));
 return Buffer.from(await r.arrayBuffer());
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
  const row=[f[1],Math.round((lon+180)*1e5/3)/1e4,Math.round((90-lat)*1e5/3)/1e4,pop,f[7]==='PPLC'?1:0,f[8]];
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
 console.log('Atlas names',map.objects.countries.geometries.map(g=>g.properties.name).join('|'));
}
await Promise.all([cities(),atlas()]);
