import {CorpsPanel,type Operation,type FieldUnit} from "./Corps";
import {memo,useEffect,useRef,useState} from "react";
import frontier from "./frontiers.json";
import {allied,banner,type CoalitionState} from "./OperationsRoom";
import "./campaign.css";
type Dict<T>=Record<string,T>;
export const edges:Dict<Dict<number[]>>=frontier.edges;
export const coastal=new Set<string>(frontier.beaches);
export const pair=(a:string,b:string)=>[a,b].sort().join("|");
export type CommanderSkillKey="attack"|"defense"|"armor"|"logistics";
export type CommanderSkills=Record<CommanderSkillKey,number>;
export type ArmyCommander={id:string;name:string;trait:number;order:"reserve"|"defend"|"attack";target?:string;xp?:number;level?:number;skillPoints?:number;skills?:Partial<CommanderSkills>;battles?:number;wins?:number;losses?:number};
export type Railway={owner:string;from:string;to:string;level:number;hp:number;completed:number};
export type SupplyHub={owner:string;level:number;stock:number;capacity:number};
export type SupplyTrain={id:string;owner:string;slot:number;home:string;at:string;status:"idle"|"moving"|"disabled";capacity:number;hp:number;fuel:number;cargo:number;route?:string[];from?:string;to?:string;start?:number;due?:number;ready?:number;lastDelivery?:number;result?:string};
export type WorldAtlas=Dict<[string,number,number][]>;
export type Campaign={
 operations?:Dict<Operation>;
 stance:Dict<string>;deals:Dict<[string,string,number]>;cities:Dict<Dict<number>>;jobs:Dict<{owner:string;kind:string;start:number;due:number;act:string;n:number;from?:string;to?:string}>;
 stocks:Dict<Dict<number>>;wars:Dict<number>;peace:Dict<number>;offers:Dict<string>;trade:Dict<boolean>;
 subjects:Dict<string>;unrest:Dict<number>;policy:Dict<string>;designs:Dict<[number,number,number,string]>;
 leaders:Dict<[string,number]>;templates:Dict<[string,number,number,number]>;armies?:Dict<Dict<ArmyCommander>>;
 casualties?:Dict<{units:number;manpower:number}>;
 railways?:Dict<Railway>;hubs?:Dict<SupplyHub>;trains?:Dict<SupplyTrain>;
};
type State=CoalitionState & {field?:Dict<FieldUnit>;campaign?:Campaign;money?:number;fuel?:number;elapsed:number;zones?:Dict<[string|null,number,number?]>;wings?:Record<string,{hp:number;fuel:number;ready:number}>};
const owner=(r:State,n:string,i:number)=>r.zones?.[n+":"+i]?.[0]??r.board[n]?.[0]??n;
type Box={x:number;y:number;width:number;height:number};
type MapProps={countries:{name:string;path:string;id:string}[];room:State;selected:string;site:number;view:Box};
function tileKeys(view:Box){
 const {x,y,width,height}=view,keys=[];
 for(let i=Math.floor(x/50);i<=Math.floor((x+width)/50);i++)for(let j=Math.floor(y/50);j<=Math.floor((y+height)/50);j++)keys.push(i+"-"+j);
 return keys;
}
export const Borders=memo(function Borders({countries,room,selected,site,view}:MapProps){
 const [districts,set]=useState<Dict<number[][]>>({}),[index,list]=useState<string[]>([]),[tiles,update]=useState<Dict<string>>({});
 const keys=tileKeys(view).filter(k=>index.includes(k)).join(",");
 useEffect(()=>{
  fetch("/atlas/districts.json").then(r=>r.json()).then(set).catch(()=>set({}));
  fetch("/atlas/admin-index.json").then(r=>r.json()).then(list).catch(()=>list([]));
 },[]);
 useEffect(()=>{
  const ac=new AbortController();
  if(keys)for(const k of keys.split(","))if(!tiles[k])fetch("/atlas/admin-"+k+".json",{signal:ac.signal}).then(r=>r.json()).then(v=>update(o=>({...o,[k]:v}))).catch(()=>{});
  return ()=>ac.abort();
 },[keys]);
 const active=selected+":"+site;
 return <g>
  {countries.map(({name:n,path,id})=>{
   const focus=selected===n,local=room.board[n]?.[0]===room.me;
   if(view.width>230&&!focus&&!local&&!Object.keys(room.zones??{}).some(k=>k.startsWith(n+":")))return null;
   const code="land-clip-"+id;
   return <g key={id}><clipPath id={code}><path d={path} clipRule="evenodd"/></clipPath>
    <g clipPath={"url(#"+code+")"}>{[0,1,2,3,4].map(i=>{
     const k=n+":"+i,ring=districts[k];if(!ring)return null;
     const held=room.zones?.[k]?.[0],near=!!edges[active]?.[k],highlight=k===active;
     return <polygon key={k} data-place={n} data-city={i} data-district="1" points={ring.join(" ")}
      vectorEffect="non-scaling-stroke" stroke={highlight?"#ffe490":near?"#ffc265":"#e7e5d6"} strokeWidth={highlight?2.5:near?1.6:.95}
      fill={held?banner(room,held):highlight?"#ffe497":"transparent"} fillOpacity={held ? .56 : .19}
      style={{cursor:"pointer"}}/>;
    })}</g>
   </g>
  })}
  <g pointerEvents="none" fill="none" stroke="#132932" strokeOpacity=".84" strokeDasharray="4 2" strokeWidth="1.15">
   {keys.split(",").map(k=>tiles[k]&&<path key={k} vectorEffect="non-scaling-stroke" d={tiles[k]}/>)}
  </g>
 </g>
},(a,b)=>a.room===b.room&&a.site===b.site&&a.selected===b.selected&&a.countries===b.countries&&a.view.x===b.view.x&&a.view.y===b.view.y&&a.view.width===b.view.width);

const builds:Dict<[string,number,string]>={
 factory:["کارخانه",18,"۴ اعتبار روزانه"],power:["نیروگاه",12,"۴ سوخت روزانه"],farm:["مزرعه",10,"۳ نیروی انسانی روزانه"],
 city:["توسعه شهر",20,"۲ اعتبار روزانه"],industry:["منطقه صنعتی",22,"۴ فولاد و ۱ آلومینیوم"],road:["زیرساخت",9,"کاهش زمان ساخت و حرکت"],
 fort:["استحکامات",14,"۸ کاهش آسیب در هر دور"],airbase:["پدافند هوایی",18,"۶ کاهش آسیب بمباران"],dockyard:["کارگاه بندر",24,"۳ ساعت ساخت سریع‌تر"],
 hub:["سوپلای هاب",24,"انبار ۳۰ واحد تدارکات؛ هر سطح +۳۰ ظرفیت"],tax:["مالیات",8,"۳ اعتبار و ۱ نارضایتی"],security:["امنیت",8,"۲ کاهش نارضایتی"]
};
const roles:Dict<string>={rifle:"پیاده",tank:"تانک",at:"ضدتانک",guns:"توپخانه",mechanized:"مکانیزه",aa:"ضدهوایی",jet:"جنگنده",ship:"کشتی"};
const mats:Dict<string>={oil:"سوخت",steel:"فولاد",coal:"زغال‌سنگ",aluminum:"آلومینیوم",manpower:"نیروی انسانی",supply:"تدارکات"};
const rule:Dict<string>={integrate:"ادغام",autonomy:"خودمختاری",extract:"بهره‌برداری"};
const tabs=["جبهه و دیپلماسی","ساخت‌وساز","ارتش و طراحی","اقتصاد","اداره سرزمین‌ها","راه‌آهن و تدارکات","سپاه و عملیات"];
type Props={room:State;selected:string;site:number;title:(n:string,i:number)=>string;name:(n:string)=>string;now:number;busy:boolean;note:string;
 send:(action:string,target?:string,value?:number,city?:number,origin?:string,xy?:[number,number])=>Promise<boolean|undefined>;
 locate:(n:string,i:number,route?:string[])=>void;close:()=>void;initial:number;apply:(n:number,a:number,b:number)=>void};
export function CampaignPanel({room:r,selected:n,site:i,title,name,now,busy,note,send,locate,close,initial,apply}:Props){
 const c=r.campaign!,p=r.me,k=n+":"+i,foe=owner(r,n,i),own=p===foe,key=pair(p,foe),time=c.wars[key],job=c.jobs[k],city=c.cities[k]??{};
 const menu=useRef<HTMLElement>(null);
 const [tab,go]=useState(initial),[unit,choose]=useState("rifle"),[count,setCount]=useState(2),[qty,setQty]=useState(5);
 const [label,setLabel]=useState("تیپ یکم"),[points,setPoints]=useState([3,3,2]),[leader,appoint]=useState(0);
 const [formation,edit]=useState([10,2,1]);
 const [good,setGood]=useState("steel"),[railDestination,setRailDestination]=useState(""),[trainSlot,setTrainSlot]=useState(1),[cargoAmount,setCargoAmount]=useState(10);
 useEffect(()=>{menu.current?.querySelector("button[aria-pressed=true]")?.scrollIntoView({block:"nearest",inline:"nearest"})},[tab]);
 const deal=c.deals[key];
 const saved=c.templates[p],stats=c.designs[p+":"+unit],pointsUsed=points.reduce((a,b)=>a+b,0);
 const names=unit==="ship"?["توپ عرشه","زره بدنه","پیشران"]:unit==="jet"?["تسلیحات","محافظت","موتور"]:unit==="tank"?["توپ اصلی","زره","موتور"]:["تجهیزات حمله","حفاظت","تحرک"];
 const stocks=c.stocks[p]??{},railways=c.railways??{},hubs=c.hubs??{},trains=c.trains??{},unitCash=unit==="rifle"?2:unit==="tank"?5:3,unitSteel=unit==="rifle"?1:unit==="tank"?4:2;
 const unitFuel=unit==="tank"?2:unit==="mechanized"?1:0,unitAluminum=unit==="aa"?1:0;
 const trainCash=unitCash*count,trainSteel=unitSteel*count,trainFuel=unitFuel*count,trainAluminum=unitAluminum*count;
 const canTrain=(r.money??0)>=trainCash&&(stocks.manpower??0)>=count&&(stocks.steel??0)>=trainSteel&&(stocks.aluminum??0)>=trainAluminum&&(r.fuel??0)>=trainFuel;
 const freeWingSlots=[4,5,6].filter(slot=>!r.wings?.[p+":"+slot]).length,jetMax=Math.max(1,Math.min(3,freeWingSlots)),jetCount=Math.min(count,jetMax);
 const jetCash=22*jetCount,jetManpower=3*jetCount,jetSteel=4*jetCount,jetAluminum=3*jetCount,jetFuel=5*jetCount;
 const canBuildJets=freeWingSlots>=jetCount&&(city.factory??0)>=1&&(r.money??0)>=jetCash&&(stocks.manpower??0)>=jetManpower&&(stocks.steel??0)>=jetSteel&&(stocks.aluminum??0)>=jetAluminum&&(r.fuel??0)>=jetFuel;
 const disabled=busy||!!r.winner||!!c.subjects[p];
 const localTrains=Object.values(trains).filter(t=>t.owner===p&&t.at===k&&t.status==="idle");
 const selectedTrain=localTrains.find(t=>t.slot===trainSlot)??localTrains[0];
 const connectedRail=Object.values(railways).some(v=>v.owner===p&&v.level>0&&(v.from===k||v.to===k));
 const myTrains=Object.values(trains).filter(t=>t.owner===p&&t.status!=="disabled");
 const railOpen=(s:string)=>{const [q,j]=s.split(":");const nation=owner(r,q,+j);return nation===p||allied(r,p,nation)};
 const reachable=(from:string,to:string)=>{
  const queue=[from],seen=new Set([from]);
  for(let head=0;head<queue.length;head++){
   const current=queue[head];if(current===to)return true;
   for(const line of Object.values(railways)){
    if(line.owner!==p||line.level<1||!railOpen(line.from)||!railOpen(line.to))continue;
    const next=line.from===current?line.to:line.to===current?line.from:"";
    if(next&&!seen.has(next)){seen.add(next);queue.push(next);}
   }
  }
  return false;
 };
 const destinations=Object.entries(hubs).filter(([key,h])=>key!==k&&h.owner===p&&owner(r,key.split(":")[0],+key.split(":")[1])===p&&reachable(k,key));
 const selectedDestination=destinations.some(([key])=>key===railDestination)?railDestination:(destinations[0]?.[0]??"");
 const destinationHub=hubs[selectedDestination];
 const routeLength=selectedDestination?(()=>{const queue=[k],distance=new Map<string,number>([[k,0]]);for(let head=0;head<queue.length;head++){const current=queue[head];if(current===selectedDestination)return distance.get(current)??0;for(const line of Object.values(railways)){if(line.owner!==p||line.level<1||!railOpen(line.from)||!railOpen(line.to))continue;const next=line.from===current?line.to:line.to===current?line.from:"";if(next&&!distance.has(next)){distance.set(next,(distance.get(current)??0)+1);queue.push(next);}}}return 0;})():0;
 const dispatchFuel=Math.max(1,Math.ceil(routeLength/2));
 const canBuildTrain=own&&!disabled&&!job&&hubs[k]?.owner===p&&connectedRail&&myTrains.length<12&&(r.money??0)>=18&&(stocks.steel??0)>=6&&(stocks.coal??0)>=4&&(r.fuel??0)>=2;
 const canDispatch=!!selectedTrain&&!!destinationHub&&cargoAmount>=0&&cargoAmount<=30&&(hubs[k]?.stock??0)>=cargoAmount&&(destinationHub.capacity-destinationHub.stock)>=cargoAmount&&(r.fuel??0)>=dispatchFuel&&selectedTrain.fuel>=dispatchFuel&&!disabled;
 const at=(s:string,route?:string[])=>{const [q,j]=s.split(":");locate(q,+j,route);close()};
 return <div className="ops-shade" onClick={close}><section dir="rtl" className="strategy40" role="dialog" aria-label="مدیریت کشور" onClick={e=>e.stopPropagation()}>
 <header><div><small>{name(p)}　 /　 روز {r.turn}</small><h2>{title(n,i)} · {name(n)}</h2></div><b>◈ {r.money} اعتبار　⛽ {r.fuel}</b><button onClick={close}>بستن ×</button></header>
 <nav ref={menu}>{tabs.map((t,j)=><button key={t} aria-pressed={tab===j} onClick={()=>go(j)}>{t}</button>)}</nav>
 <article>
 {tab===6&&<CorpsPanel plans={c.operations??{}} armies={c.armies?.[p]??{}} units={r.field??{}} edges={edges}
  owner={s=>{const [q,j]=s.split(":");return owner(r,q,+j)}} player={p} selected={k} nation={name} alliedTo={q=>allied(r,p,q)} war={q=>c.wars[pair(p,q)]} peace={q=>c.peace[pair(p,q)]??0}
  place={s=>{const [q,j]=s.split(":");return title(q,+j)+" · "+name(q)}} locate={at} ammo={stocks.ammo??24}
  fuel={r.fuel??0} now={now} disabled={disabled} garrison={r.board[p]?.[1]??0} send={send}/>}
 {tab===0&&<>
  <h3>{c.subjects[n]?"دولت تابع "+name(c.subjects[n]):own?"در کنترل شما":allied(r,p,foe)?"متحد":time===undefined?"صلح با "+name(foe):now<time?"آغاز جنگ تا "+Math.ceil(time-now)+" ساعت":"در جنگ با "+name(foe)}</h3>
  {!own&&!allied(r,p,foe)&&<div className="line40">
   {time===undefined?<button disabled={disabled||c.peace[key]>now} onClick={()=>send("declare",foe)}>اعلام جنگ · ۲۴ ساعت آماده‌سازی</button>:<button disabled={disabled} onClick={()=>send("truce",foe)}>{c.offers[key]===foe+":truce"?"پذیرش صلح":"پیشنهاد صلح"}</button>}
   {time===undefined&&r.players.includes(foe)&&(["tradepact","alliance"] as const).map(t=><button key={t} disabled={disabled||t==="tradepact"&&c.trade[key]} onClick={()=>send(t,foe)}>{c.offers[key]===foe+":"+t?"پذیرش ":"درخواست "}{t==="tradepact"?"تجارت":"اتحاد"}</button>)}
  </div>}
  {c.offers[key]&&<p>پیشنهاد {name(c.offers[key].split(":")[0])} در انتظار پاسخ طرف مقابل است.</p>}
  {c.peace[key]>now&&<p>آتش‌بس تا {Math.ceil(c.peace[key]-now)} ساعت دیگر</p>}
  <p>در «کنترل مستقیم»، یگان را به ناحیهٔ خودی کنار هدف برسان و «استقرار پشت مرز» را بزن. پس از شمارش معکوس، با راست‌کلیک روی ناحیهٔ هم‌مرز حمله کن. برای پیشروی بعدی از پادگان شهر فتح‌شده فرمان بده.</p>
  <div className="line40"><b>شیوهٔ نبرد زمینی</b>{[["rush","تهاجم سریع"],["balanced","متعادل"],["careful","محتاطانه"]].map(([a,b])=><button key={a} aria-pressed={(c.stance[p]??"balanced")===a} disabled={disabled} onClick={()=>send("stance",a)}>{b}</button>)}</div>
  <small>تهاجم سریع ۲۵٪ ضربه و تلفات بیشتر دارد. حالت محتاطانه ضربه را ۱۶٪ و تلفات را ۲۵٪ کم می‌کند.</small>
  {coastal.has(k)&&<b>⚓ این ناحیه ساحلی است و امکان پیاده‌سازی دارد.</b>}
  <h3>شهرهای هم‌مرز با {title(n,i)}</h3>
  <div className="grid40">{Object.keys(edges[k]??{}).map(q=>{const [country,j]=q.split(":");return <button key={q} onClick={()=>at(q)}>{title(country,+j)}<small>{name(country)} · {name(owner(r,country,+j))}</small></button>})}</div>
  <p>★ برای تصرف پایتخت در کشورهای چندشهری ابتدا یک شهر دیگر را بگیر. اگر تنها ورودی کشور پایتخت باشد، حملهٔ مستقیم مجاز است.</p>
  <h3>جنگ‌ها و مهلت‌ها</h3>
  {Object.entries(c.wars).map(([q,v])=><div key={q}>{q.split("|").map(name).join(" / ")} · {v<=now?"جنگ فعال":Math.ceil(v-now)+" ساعت"}</div>)}
 </>}
 {tab===1&&<>
  <h3>{own?"ساخت در "+title(n,i):"یک شهر تحت کنترل خود انتخاب کن"}</h3>
  <p>پروژه‌های عادی ۴ فولاد و ۲ زغال‌سنگ مصرف می‌کنند؛ سوپلای هاب به ۸ فولاد و ۴ زغال‌سنگ نیاز دارد. هر شهر یک صف مشترک ساخت دارد.</p>
  <div className="grid40">{Object.entries(builds).map(([t,[text,cost,desc]])=>{
    const lvl=city[t]??0,price=cost+lvl*5,steelNeed=t==="hub"?8+lvl*2:4,coalNeed=t==="hub"?4+lvl:2;
    return <button key={t} disabled={!own||disabled||!!job||lvl>=3||price>(r.money??0)||(stocks.steel??0)<steelNeed||(stocks.coal??0)<coalNeed||t==="dockyard"&&!coastal.has(k)} onClick={()=>send("construct",t,1,i,n)}>
      {text} · {lvl}/۳<small>{desc}</small><strong>{lvl===3?"تکمیل":price+" اعتبار · "+Math.max(3,price-(city.road??0)*2)+" ساعت"}</strong>
    </button>})}</div>
 </>}
 {tab===2&&<>
  <div className="line40">{Object.entries(roles).map(([t,v])=><button key={t} aria-pressed={unit===t} onClick={()=>{choose(t);const z=c.designs[p+":"+t];setLabel(z?.[3]??v+" ۱");setPoints(z?z.slice(0,3) as number[]:[3,3,2])}}>{v}</button>)}</div>
  <div className="split40"><div><h3>طراحی {roles[unit]} · {pointsUsed}/۸</h3>
  <input aria-label="نام طرح" value={label} maxLength={25} onChange={e=>setLabel(e.target.value)}/>
  {names.map((t,j)=><label key={t}>{t} · {points[j]}<input aria-label={t} type="range" min={0} max={5} value={points[j]} onChange={e=>setPoints(points.map((x,h)=>h===j?+e.target.value:x))}/></label>)}
  <button disabled={disabled||!label.trim()||pointsUsed>8} onClick={()=>send("design",unit,points[0],0,label,[points[1],points[2]])}>ثبت طرح · {pointsUsed} اعتبار{["ship","jet"].includes(unit)?" + ۳ آلومینیوم":""}</button>
  <p>{stats?"طرح فعال "+stats[3]+" · "+stats.slice(0,3).join(" / "):"تجهیزات استاندارد"}</p>
  </div><div><h3>{unit==="ship"?"ساخت در ناوگان":unit==="jet"?"تجهیز اسکادران‌ها":"آموزش در "+title(n,i)}</h3>
  {unit==="ship"?<p>طرح روی شناورهای جدید اعمال می‌شود. در ناوگان نوع کشتی را انتخاب کن.</p>:unit==="jet"?<>
   <label>تعداد اسکادران · {jetCount}<input aria-label="تعداد اسکادران" type="range" min={1} max={jetMax} value={jetCount} onChange={e=>setCount(+e.target.value)}/></label>
   <button disabled={disabled||!own||!canBuildJets} onClick={()=>send("aircraft","jet",jetCount,i,n)}>ساخت اسکادران · {jetCash} اعتبار</button>
   <small>هزینه: {jetCash} اعتبار + {jetManpower} نیروی انسانی + {jetSteel} فولاد + {jetAluminum} آلومینیوم + {jetFuel} سوخت</small>
   <small>{(city.factory??0)>=1?"کارخانهٔ فعال است.":"برای تولید جنگنده ابتدا در این شهر کارخانه بساز."} · {freeWingSlots} جایگاه آزاد</small>
   <p>اسکادران پس از ۱۲ ساعت آمادهٔ پرواز می‌شود؛ طرح ثبت‌شده روی آن اعمال خواهد شد.</p>
  </>:<>
   <label>تعداد · {count}<input aria-label="تعداد آموزش" type="range" min={1} max={8} value={count} onChange={e=>setCount(+e.target.value)}/></label>
   <button disabled={disabled||!own||!!job||!canTrain} onClick={()=>send("train",unit,count,i,n)}>آموزش · {trainCash} اعتبار</button>
   <small>هزینه: {trainCash} اعتبار + {count} نیروی انسانی + {trainSteel} فولاد{trainFuel>0&&" + "+trainFuel+" سوخت"}{trainAluminum>0&&" + "+trainAluminum+" آلومینیوم"}</small>
   <p>یگان‌ها پس از پایان آموزش در شهر مستقر می‌شوند؛ هزینه پول و منابع کشور همان لحظه از موجودی کسر می‌شود.</p>
  </>}
  <select value={leader} aria-label="تخصص فرمانده" onChange={e=>appoint(+e.target.value)}><option value="0">تهاجم</option><option value="1">دفاع</option><option value="2">تدارکات</option></select>
  <button disabled={disabled} onClick={()=>send("commander",label,leader)}>انتصاب «{label}» · ۴ اعتبار</button>
  {c.leaders[p]&&<p>فرمانده · {c.leaders[p][0]}</p>}
  </div></div>
  <h3>الگوی لشکر · {formation[0]-formation[1]-formation[2]} پیاده</h3>
  <div className="grid40">{["کل نیرو","زرهی","توپخانه"].map((t,j)=><label key={t}>{t} · {formation[j]}<input type="range" min={j?0:1} max={j?6:30} value={formation[j]} onChange={e=>edit(formation.map((x,h)=>h===j?+e.target.value:x))}/></label>)}</div>
  <button disabled={disabled||formation[0]<=formation[1]+formation[2]} onClick={()=>send("template",label,formation[0],0,p,[formation[1],formation[2]])}>ذخیره الگو</button>
  {saved&&<button onClick={()=>{apply(saved[1],saved[2],saved[3]);close()}}>استفاده از {saved[0]} در ستاد</button>}
 </>}
 {tab===3&&<>
  <h3>بازار و ذخایر</h3><label>حجم معامله · {qty}<input type="range" min={1} max={20} value={qty} onChange={e=>setQty(+e.target.value)}/></label>
  {Object.entries(mats).filter(([t])=>t!=="supply").map(([t,v])=><div key={t} className="line40"><b>{v} · {t==="oil"?r.fuel:c.stocks[p][t]}</b>
  <button disabled={disabled} onClick={()=>send("market",t,qty)}>خرید · {qty*(t==="manpower"?3:2)}</button>
  {t!=="manpower"&&<button disabled={disabled} onClick={()=>send("market",t,-qty)}>فروش · {qty}</button>}</div>)}
  {c.trade[key]&&!r.bots?.includes(foe)&&<><h3>معامله با {name(foe)}</h3>
  {deal?<div className="line40"><b>{(deal[0]===p?1:-1)*deal[2]>0?"واردات":"صادرات"} {Math.abs(deal[2])} {mats[deal[1]]} · {Math.abs(deal[2])} اعتبار</b>
    {deal[0]!==p&&<button disabled={disabled} onClick={()=>send("accept",deal[1],deal[2],0,foe)}>پذیرش معامله</button>}
    <button disabled={disabled} onClick={()=>send("canceldeal","",0,0,foe)}>لغو معامله</button></div>:
    <div className="line40"><select value={good} aria-label="کالای معامله" onChange={e=>setGood(e.target.value)}>{Object.entries(mats).filter(([a])=>a!=="manpower").map(([a,b])=><option key={a} value={a}>{b}</option>)}</select>
     <button disabled={disabled} onClick={()=>send("offer",good,qty,0,foe)}>درخواست واردات {qty}</button><button disabled={disabled} onClick={()=>send("offer",good,-qty,0,foe)}>پیشنهاد صادرات {qty}</button></div>}</>}
  <p>هر پیمان تجاری روزانه ۳ اعتبار برای طرفین دارد.</p>
  {Object.keys(c.trade).filter(k=>k.split("|").includes(p)).map(k=><button key={k} onClick={()=>at(k.split("|").find(q=>q!==p)+":0")}>{k.split("|").map(name).join(" / ")}{c.deals[k]?" · معاملهٔ باز":""}</button>)}
 </>}
 {tab===4&&<>
  <h3>کشورهای تسلیم‌شده</h3>
  {!Object.keys(c.subjects).length&&<p>هنوز کشوری تسلیم نشده است.</p>}
  {Object.entries(c.subjects).map(([q,lord])=><button key={q} onClick={()=>at(q+":0")}>{name(q)} · تابع {name(lord)}</button>)}
  <h3>سیاست داخلی و مالیات</h3><p>بهره‌برداری درآمد و نارضایتی را افزایش می‌دهد. نارضایتی از ۶۰ به بالا درآمد را کم می‌کند. برای تغییر مالیات و امنیت از ساخت‌وساز استفاده کن.</p>
  {Object.entries(r.board).filter(([,v])=>v[0]===p).map(([q])=><div className="line40" key={q}><button onClick={()=>at(q+":0")}>{name(q)} · نارضایتی {c.unrest[q]??0}٪</button>
  <select aria-label={"سیاست "+q} disabled={disabled} value={c.policy[q]??"integrate"} onChange={e=>send("policy",e.target.value,0,0,q)}>{Object.entries(rule).map(([a,b])=><option key={a} value={a}>{b}</option>)}</select></div>)}
 </>}
 {tab===5&&<>
  <div className="rail-panel-head">
   <div><h3>شبکهٔ راه‌آهن و تدارکات</h3><p>ریل را میان شهرهای هم‌مرز بساز؛ قطارها محمولهٔ تدارکات را به سوپلای هاب جبهه می‌رسانند.</p></div>
   <div className="rail-stock-pill"><b>{stocks.supply??60}</b><small>ذخیرهٔ ملی تدارکات</small></div>
  </div>
  <div className="rail-hub-summary">
   <div className="rail-hub-icon"><span>▥</span></div>
   <div><b>{title(n,i)}</b><small>{hubs[k]?.owner===p?"سوپلای هاب سطح "+hubs[k].level:"در این شهر سوپلای هاب ندارید"}</small></div>
   <strong>{hubs[k]?.stock??0}/{hubs[k]?.capacity??0}</strong>
  </div>
  <h3>ساخت و ارتقای ریل از این شهر</h3>
  <div className="rail-neighbor-grid">
   {Object.keys(edges[k]??{}).filter(target=>{const [country,idx]=target.split(":");const held=owner(r,country,Number(idx));return held===p||allied(r,p,held);}).map(target=>{
    const level=railways[pair(k,target)]?.level??0,price=12+level*8,steelNeed=6+level*3,coalNeed=3+level;
    return <button key={target} disabled={!own||disabled||!!job||level>=3||(r.money??0)<price||(stocks.steel??0)<steelNeed||(stocks.coal??0)<coalNeed}
      onClick={()=>send("rail",target,1,i,n)}>
      <b>{level===0?"＋ ساخت ریل":"↗ ارتقای ریل"}</b><span>{title(target.split(":")[0],Number(target.split(":")[1]))}</span>
      <small>سطح {level}/۳ → {Math.min(3,level+1)} · {price} اعتبار · {steelNeed} فولاد · {coalNeed} زغال</small>
      <em>{level>=3?"حداکثر سطح":(8+level*4)+" ساعت ساخت"}</em>
    </button>;
   })}
   {!Object.keys(edges[k]??{}).length&&<small>اطلاعات همسایگی این شهر در نقشه موجود نیست.</small>}
  </div>
  <h3>قطارها و ایستگاه</h3>
  <div className="rail-production-row">
   <div><b>تولید قطار تدارکاتی</b><small>ظرفیت ۳۰ واحد · ۱۰۰ سوخت قطار · حداکثر ۱۲ قطار</small></div>
   <button disabled={!canBuildTrain} onClick={()=>send("trainset","train",1,i,n)}>ساخت قطار · ۱۸ اعتبار</button>
  </div>
  <div className="rail-train-list">
   {myTrains.map(train=><div className="rail-train-row" key={train.id}>
    <span className="rail-mini-train">▰</span><div><b>قطار شمارهٔ {train.slot}</b><small>{train.status==="moving"?"در مسیر "+title((train.to??"").split(":")[0],Number((train.to??"").split(":")[1])):train.status==="idle"?"ایستگاه "+title(train.at.split(":")[0],Number(train.at.split(":")[1])):"از کار افتاده"}</small></div>
    <strong>{train.status==="moving"?Math.max(0,Math.ceil((train.due??now)-now))+" ساعت":train.fuel+" سوخت"}</strong>
   </div>)}
   {!myTrains.length&&<small>هنوز قطاری تولید نشده است. ابتدا سوپلای هاب و حداقل یک مسیر ریلی بساز.</small>}
  </div>
  <h3>اعزام محمولهٔ تدارکات</h3>
  <div className="rail-dispatch-box">
   <label>قطار آماده در {title(n,i)}
    <select value={selectedTrain?.slot??""} onChange={e=>setTrainSlot(Number(e.target.value))}>
     {localTrains.map(train=><option key={train.id} value={train.slot}>قطار {train.slot} · ظرفیت {train.capacity} · سوخت {train.fuel}</option>)}
    </select>
   </label>
   <label>مقصد سوپلای هاب
    <select value={selectedDestination} onChange={e=>setRailDestination(e.target.value)}>
     {destinations.map(([key,hub])=><option key={key} value={key}>{title(key.split(":")[0],Number(key.split(":")[1]))} · موجودی {hub.stock}/{hub.capacity}</option>)}
    </select>
   </label>
   <label>مقدار تدارکات · {cargoAmount}
    <input type="range" min={0} max={30} value={cargoAmount} onChange={e=>setCargoAmount(Number(e.target.value))}/>
   </label>
   <button disabled={!canDispatch||!own} onClick={()=>send("dispatch",selectedDestination,cargoAmount,i,n,[selectedTrain!.slot,0])}>اعزام قطار و ارسال تدارکات</button>
   <small>{selectedTrain?"سوخت موردنیاز مسیر: "+dispatchFuel+" · زمان تقریبی: "+routeLength*4+" ساعت":"قطار آماده‌ای در این شهر وجود ندارد."} محموله پس از رسیدن به هاب مقصد به ذخیرهٔ جبهه اضافه می‌شود.</small>
  </div>
  <h3>شبکهٔ فعال کشور</h3>
  <div className="rail-network-list">
   {Object.entries(railways).filter(([,line])=>line.owner===p).map(([key,line])=><div key={key}><b>{title(line.from.split(":")[0],Number(line.from.split(":")[1]))} ↔ {title(line.to.split(":")[0],Number(line.to.split(":")[1]))}</b><small>سطح {line.level}/۳ · سلامت {line.hp}%</small></div>)}
   {!Object.values(railways).some(line=>line.owner===p)&&<small>هنوز مسیر ریلی ساخته نشده است.</small>}
  </div>
 </>}
 {Object.entries(c.jobs).filter(([,v])=>v.owner===p).map(([q,v])=><div className="line40" key={q}><button onClick={()=>at(q)}>{title(q.split(":")[0],+q.split(":")[1])} · {builds[v.kind]?.[0]??roles[v.kind]}</button><progress max={v.due-v.start} value={Math.max(0,now-v.start)}/>{Math.max(0,Math.ceil(v.due-now))} ساعت</div>)}
 </article>
 <footer><span>{Object.entries(c.stocks[p]??{}).map(([a,b])=>(a==="ammo"?"مهمات":mats[a])+" "+b).join("　")}</span><b role="status">{busy?"در حال ثبت…":note}</b></footer>
 </section></div>
}
