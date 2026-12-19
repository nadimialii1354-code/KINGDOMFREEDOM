"use client";

import { useEffect, useMemo, useState } from "react";
import "./world-command.css";

type Nation = "germany" | "allies" | "ussr" | "neutral";
type Province = { id: string; name: string; owner: Nation; x: number; y: number; path: string; industry: number; manpower: number; troops: number };
const nationNames: Record<Nation, string> = { germany: "آلمان", allies: "متفقین", ussr: "شوروی", neutral: "بی‌طرف" };
const initial: Province[] = [
 {id:"nor",name:"نروژ",owner:"neutral",x:230,y:90,path:"M210 20 L275 32 L292 96 L255 130 L220 100 Z",industry:1,manpower:2,troops:2},
 {id:"swe",name:"سوئد",owner:"neutral",x:330,y:112,path:"M292 35 L355 45 L378 130 L345 175 L300 135 Z",industry:2,manpower:3,troops:2},
 {id:"gbr",name:"بریتانیا",owner:"allies",x:120,y:260,path:"M80 205 L125 190 L150 225 L132 285 L92 300 L65 260 Z",industry:4,manpower:5,troops:5},
 {id:"fra",name:"فرانسه",owner:"allies",x:240,y:340,path:"M190 300 L280 290 L310 350 L270 405 L205 390 L175 345 Z",industry:5,manpower:6,troops:7},
 {id:"ger",name:"آلمان",owner:"germany",x:390,y:270,path:"M330 205 L420 195 L455 265 L430 335 L350 330 L315 270 Z",industry:7,manpower:7,troops:10},
 {id:"pol",name:"لهستان",owner:"neutral",x:520,y:285,path:"M455 220 L555 215 L590 285 L555 355 L460 335 L430 275 Z",industry:3,manpower:5,troops:4},
 {id:"ita",name:"ایتالیا",owner:"germany",x:365,y:430,path:"M320 360 L385 355 L405 420 L440 470 L415 490 L380 445 L345 425 L300 405 Z",industry:3,manpower:5,troops:5},
 {id:"balkan",name:"بالکان",owner:"neutral",x:510,y:420,path:"M450 365 L555 355 L590 420 L550 485 L465 465 L430 420 Z",industry:2,manpower:5,troops:4},
 {id:"ukr",name:"اوکراین",owner:"ussr",x:700,y:300,path:"M595 210 L760 205 L815 280 L780 370 L625 365 L570 290 Z",industry:5,manpower:8,troops:9},
 {id:"rus",name:"غرب شوروی",owner:"ussr",x:850,y:160,path:"M770 80 L930 75 L970 185 L900 250 L810 210 L785 145 Z",industry:6,manpower:9,troops:10}
];
const colors: Record<Nation,string> = {germany:"#c65a4c",allies:"#5286b5",ussr:"#b58b48",neutral:"#727b7d"};
const initialTech = ["صنعت پایه","ارتباطات میدانی"];
const adjacency: Record<string,string[]> = { nor:["swe"], swe:["nor","ger"], gbr:["fra"], fra:["gbr","ger"], ger:["swe","fra","pol","ita","balkan"], pol:["ger","balkan","ukr"], ita:["ger","balkan"], balkan:["ger","pol","ita","ukr"], ukr:["pol","balkan","rus"], rus:["ukr"] };

export default function WorldCommandPage() {
 const [provinces,setProvinces] = useState(initial);
 const [selected,setSelected] = useState("ger");
 const [player,setPlayer] = useState<Nation>("germany");
 const [day,setDay] = useState(1);
 const [hour,setHour] = useState(6);
 const [speed,setSpeed] = useState(1);
 const [war,setWar] = useState(false);
 const [battle,setBattle] = useState<{provinceId:string; rounds:number; attackPower:number; defensePower:number; attacker:Nation} | null>(null);
 const [moveFrom,setMoveFrom] = useState("ger");
 const [marchOrder,setMarchOrder] = useState<{from:string;to:string;ticks:number}|null>(null);
 const [log,setLog] = useState<string[]>(["فرمانده، ستاد کل آماده دریافت دستورات است.","ارتش را سازمان‌دهی کنید و بر مناطق راهبردی مسلط شوید."]);
 const [industry,setIndustry] = useState(42);
 const [manpower,setManpower] = useState(120);
 const [fuel,setFuel] = useState(65);
 const [research,setResearch] = useState(0);
 const [tech,setTech] = useState(initialTech);
 const [panel,setPanel] = useState<"map"|"army"|"industry"|"research">("map");
 const [started,setStarted] = useState(false);
 const current = provinces.find(p=>p.id===selected) ?? provinces[0];
 const owned = provinces.filter(p=>p.owner===player);
 const addLog = (s:string) => setLog(old=>[s,...old].slice(0,6));

 useEffect(()=>{ const raw=localStorage.getItem("kw-world-command"); if(raw){try{const d=JSON.parse(raw);setProvinces(d.provinces??initial);setDay(d.day??1);setHour(d.hour??6);setIndustry(d.industry??42);setManpower(d.manpower??120);setFuel(d.fuel??65);setTech(d.tech??initialTech);setPlayer(d.player??"germany");setStarted(true);}catch{}} },[]);
 useEffect(()=>{ if(!started)return; localStorage.setItem("kw-world-command",JSON.stringify({provinces,day,hour,industry,manpower,fuel,tech,player})); },[provinces,day,hour,industry,manpower,fuel,tech,player,started]);
 useEffect(()=>{ if(speed===0)return; const timer=window.setInterval(()=>{setHour(h=>{if(h+6>=24){setDay(d=>d+1);setIndustry(v=>Math.min(999,v+owned.length*2));setManpower(v=>Math.min(9999,v+owned.length*3));setFuel(v=>Math.min(999,v+owned.length));return 0;}return h+6;});},5000/speed);return()=>window.clearInterval(timer);},[speed,owned.length]);
 const stats=useMemo(()=>({territory:owned.length,army:owned.reduce((n,p)=>n+p.troops,0),factories:owned.reduce((n,p)=>n+p.industry,0)}),[owned]);
 useEffect(()=>{if(!battle||battle.rounds>=4)return;const timer=window.setInterval(()=>{setBattle(prev=>prev&&prev.rounds<4?{...prev,rounds:prev.rounds+1}:prev);},1900);return()=>window.clearInterval(timer);},[battle?.provinceId,battle?.rounds>=4]);
 useEffect(()=>{if(!battle||battle.rounds<4)return;const target=provinces.find(p=>p.id===battle.provinceId);if(!target){setBattle(null);return;}const win=battle.attackPower>=battle.defensePower*.78;if(win){const survivors=Math.max(1,Math.round(target.troops*.35+battle.attackPower*.12));setProvinces(old=>old.map(p=>p.id===battle.provinceId?{...p,owner:battle.attacker,troops:survivors}:p));setIndustry(v=>v+3);setManpower(v=>Math.max(0,v-5));setLog(old=>["پیروزی در "+target.name+"؛ منطقه تصرف شد و ۳ صنعت به دست آمد.",...old].slice(0,6));}else{setProvinces(old=>old.map(p=>p.id===battle.provinceId?{...p,troops:Math.max(1,Math.round(p.troops*.72))}:p));setLog(old=>["حمله به "+target.name+" دفع شد؛ نیروها عقب‌نشینی کردند.",...old].slice(0,6));}setBattle(null);},[battle?.rounds,battle?.provinceId]);
 useEffect(()=>{if(!marchOrder)return;const timer=window.setInterval(()=>setMarchOrder(prev=>prev?{...prev,ticks:Math.min(3,prev.ticks+1)}:null),1400);return()=>window.clearInterval(timer);},[marchOrder?.from,marchOrder?.to]);
 useEffect(()=>{if(!marchOrder||marchOrder.ticks<3)return;const from=provinces.find(p=>p.id===marchOrder.from);const to=provinces.find(p=>p.id===marchOrder.to);if(from&&to&&from.owner===player&&to.owner===player&&from.troops>1){setProvinces(old=>old.map(p=>p.id===from.id?{...p,troops:p.troops-1}:p.id===to.id?{...p,troops:p.troops+1}:p));setLog(old=>["یک گردان از "+from.name+" به "+to.name+" منتقل شد؛ خط مقدم بازآرایی شد.",...old].slice(0,6));}setMarchOrder(null);},[marchOrder?.ticks,provinces,player]);
 function orderMarch(toId:string){const from=provinces.find(p=>p.id===moveFrom);const to=provinces.find(p=>p.id===toId);if(marchOrder){addLog("یک ستون نظامی در حال حرکت است.");return;}if(!from||!to||from.owner!==player||to.owner!==player||from.id===to.id||!adjacency[from.id]?.includes(to.id)){addLog("مسیر حرکت معتبر نیست؛ فقط به استان هم‌مرز و تحت کنترل خودتان می‌توانید حرکت کنید.");return;}if(from.troops<2||fuel<3){addLog("برای انتقال گردان، حداقل ۲ یگان در مبدأ و ۳ سوخت لازم است.");return;}setFuel(v=>v-3);setMarchOrder({from:from.id,to:to.id,ticks:0});addLog("ستون نظامی از "+from.name+" به سمت "+to.name+" حرکت کرد.");}
 function declareWar(){if(player==="neutral"){addLog("کشور بی‌طرف امکان صدور فرمان جنگ ندارد.");return;}setWar(true);addLog("وضعیت جنگی اعلام شد. ارتش‌ها آماده عملیات هستند.");}
 function attack(){if(!war){addLog("ابتدا باید وضعیت جنگی اعلام شود.");return;}if(battle){addLog("در حال حاضر یک نبرد فعال دارید؛ ابتدا آن را به پایان برسانید.");return;}if(current.owner===player){addLog("این منطقه هم‌اکنون تحت کنترل شماست.");return;}if(manpower<12||fuel<8){addLog("منابع کافی برای آغاز عملیات وجود ندارد.");return;}setManpower(v=>v-12);setFuel(v=>v-8);setBattle({provinceId:current.id,rounds:0,attackPower:Math.max(2,stats.army*.22+current.troops*.65+tech.length*2),defensePower:Math.max(2,current.troops*1.35+current.industry*.8),attacker:player});addLog("عملیات در "+current.name+" آغاز شد؛ درگیری در خط مقدم ادامه دارد.");}
 function recruit(){if(industry<10||manpower<8){addLog("برای جذب نیرو به ۱۰ صنعت و ۸ نیروی انسانی نیاز دارید.");return;}setIndustry(v=>v-10);setManpower(v=>v-8);setProvinces(old=>old.map(p=>p.id===selected?{...p,troops:p.troops+3}:p));addLog("سه گردان جدید در "+current.name+" سازمان‌دهی شد.");}
 function researchTech(){if(industry<14){addLog("برای پژوهش به ۱۴ واحد صنعت نیاز دارید.");return;}setIndustry(v=>v-14);setResearch(v=>v+1);const options=["زره‌پوشی پیشرفته","لجستیک موتوری","توپخانه مدرن","رمزنگاری نظامی"];const next=options[tech.length-initialTech.length];if(next){setTech(v=>[...v,next]);addLog("فناوری جدید تکمیل شد: "+next);}else addLog("سطح پژوهش نظامی افزایش یافت.");}
 return <main className="wc" dir="rtl">
  <header className="wc-header"><a href="/" className="wc-brand">♛ KINGDOMFREEDOM <small>GRAND STRATEGY</small></a><div className="wc-date"><span>جنگ جهانی دوم</span><b>۱۹۳۹ · روز {day} · {String(hour).padStart(2,"0")}:۰۰</b></div><a href="/" className="wc-exit">خروج</a></header>
  <section className="wc-topline"><div><small>فرمانده کل قوا</small><h1>فرماندهی اروپا</h1></div><div className="wc-country"><label>کشور شما</label><select value={player} onChange={e=>{setPlayer(e.target.value as Nation);addLog("فرماندهی به "+nationNames[e.target.value as Nation]+" منتقل شد.");}}><option value="germany">آلمان</option><option value="allies">متفقین</option><option value="ussr">شوروی</option></select></div></section>
  <section className="wc-resources"><div><span>🏭 صنعت</span><b>{industry}</b></div><div><span>♟ نیروی انسانی</span><b>{manpower}</b></div><div><span>⛽ سوخت</span><b>{fuel}</b></div><div><span>⚑ مناطق</span><b>{stats.territory}</b></div><div><span>▣ یگان‌ها</span><b>{stats.army}</b></div></section>
  <nav className="wc-tabs">{(["map","army","industry","research"] as const).map((p,i)=><button className={panel===p?"active":""} onClick={()=>setPanel(p)} key={p}>{["نقشه عملیات","ارتش","اقتصاد","تحقیقات"][i]}</button>)}</nav>
  {panel==="map"&&<section className="wc-map-layout"><div className="wc-map-card"><div className="wc-map-head"><div><small>THE EUROPEAN THEATRE</small><h2>نقشه راهبردی اروپا</h2></div><span className={war?"wc-war":"wc-peace"}>{war?"● وضعیت جنگی":"● صلح"}</span></div><div className="wc-map-wrap"><svg viewBox="0 0 1000 560" role="img" aria-label="نقشه راهبردی مناطق اروپا">
   <defs><pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#b8aa83" strokeOpacity=".12" strokeWidth="1"/></pattern><filter id="glow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
   <rect width="1000" height="560" fill="#172a2b"/><rect width="1000" height="560" fill="url(#grid)"/>
   <path d="M0 0H1000V560H0Z" fill="none" stroke="#bda66f" strokeOpacity=".25"/>
   <g fill="#52604e" stroke="#a5a17b" strokeWidth="3" strokeLinejoin="round">
    <path d="M35 120L115 70 190 85 230 150 205 215 155 245 95 220 40 190Z"/><path d="M200 20L270 5 330 35 360 100 330 165 280 190 240 145 215 80Z"/><path d="M330 160L420 125 505 155 535 220 490 275 420 290 350 250Z"/><path d="M520 70L635 35 750 65 840 140 805 220 720 240 635 190 560 165Z"/><path d="M640 300L750 265 870 300 930 385 860 450 750 430 670 390Z"/>
   </g>
   <g fill="#c1b58d" opacity=".18"><path d="M0 450Q250 390 450 455T1000 440V560H0Z"/></g>
   {provinces.map(p=><g key={p.id} onClick={()=>setSelected(p.id)} style={{cursor:"pointer"}}><path d={p.path} fill={colors[p.owner]} fillOpacity={selected===p.id?0.92:0.68} stroke={selected===p.id?"#ffe6a1":"#d8cda8"} strokeWidth={selected===p.id?5:2} filter={selected===p.id?"url(#glow)":undefined}/><text x={p.x} y={p.y} textAnchor="middle" fill="#fff6df" fontSize="19" fontWeight="700" stroke="#18201d" strokeWidth="4" paintOrder="stroke">{p.name}</text><text x={p.x} y={p.y+24} textAnchor="middle" fill="#fff" fontSize="13">♟ {p.troops}</text></g>)}
   <g fill="#d6c18a" fontSize="12" opacity=".65"><text x="70" y="520">ATLANTIC OCEAN</text><text x="810" y="520">BLACK SEA</text><text x="835" y="42">EASTERN FRONT</text></g>
  </svg></div><div className="wc-map-legend"><span><i style={{background:colors.germany}}/> آلمان</span><span><i style={{background:colors.allies}}/> متفقین</span><span><i style={{background:colors.ussr}}/> شوروی</span><span><i style={{background:colors.neutral}}/> بی‌طرف</span></div></div>
  <aside className="wc-province"><small>منطقه انتخاب‌شده</small><h3>{current.name}</h3><p>کنترل: <b style={{color:colors[current.owner]}}>{nationNames[current.owner]}</b></p><div className="wc-province-stats"><span>صنعت <b>{current.industry}</b></span><span>نیروی انسانی <b>{current.manpower}</b></span><span>یگان مستقر <b>{current.troops}</b></span></div>{battle?.provinceId===current.id&&<div className="wc-battle"><b>⚔ نبرد در جریان</b><div className="wc-battle-track"><i style={{width:(battle.rounds/4*100)+"%"}}/></div><small>مرحله {Math.min(4,battle.rounds+1)} از ۴ · نیروهای مهاجم درگیرند</small></div>}<button onClick={attack} disabled={!!battle} className="wc-action danger">⚔ آغاز عملیات نظامی</button><button onClick={recruit} className="wc-action">＋ جذب گردان در این منطقه</button><button onClick={declareWar} className="wc-action ghost">اعلام وضعیت جنگی</button><p className="wc-hint">برای انتخاب منطقه، روی آن در نقشه ضربه بزنید.</p></aside></section>}
  {panel==="army"&&<section className="wc-panel"><h2>ستاد فرماندهی ارتش</h2><p>آرایش نیروها، جابه‌جایی گردان‌ها و بازآرایی خط مقدم</p><div className="wc-unit-grid"><article><b>♟ پیاده‌نظام</b><strong>{stats.army}</strong><small>گردان‌های مستقر در مناطق تحت کنترل</small></article><article><b>▰ یگان زرهی</b><strong>{Math.max(1,Math.floor(stats.army/4))}</strong><small>توان زرهی تخمینی</small></article><article><b>✈ پشتیبانی هوایی</b><strong>{Math.max(0,Math.floor(stats.army/6))}</strong><small>توان پشتیبانی هوایی تخمینی</small></article></div><div className="wc-movement"><h3>↗ انتقال نیرو بین استان‌ها</h3><p>یک گردان را از استان مبدأ به استان هم‌مرز و تحت کنترل خود منتقل کنید. هر انتقال ۳ سوخت مصرف می‌کند.</p><label>استان مبدأ</label><div className="wc-origin-list">{owned.map(p=><button key={p.id} className={moveFrom===p.id?"selected":""} onClick={()=>setMoveFrom(p.id)}>{p.name} · {p.troops} یگان</button>)}</div>{marchOrder?<div className="wc-march-status"><b>ستون نظامی در حال حرکت است</b><div className="wc-battle-track"><i style={{width:(marchOrder.ticks/3*100)+"%"}}/></div><small>{provinces.find(p=>p.id===marchOrder.from)?.name} ← {provinces.find(p=>p.id===marchOrder.to)?.name} · مرحله {marchOrder.ticks} از ۳</small></div>:<div className="wc-destinations"><b>مقصدهای مجاور</b><div>{(adjacency[moveFrom]??[]).filter(id=>provinces.some(p=>p.id===id&&p.owner===player)).map(id=>{const p=provinces.find(v=>v.id===id)!;return <button key={id} onClick={()=>orderMarch(id)}>انتقال یک گردان به {p.name}</button>;})}</div>{(adjacency[moveFrom]??[]).filter(id=>provinces.some(p=>p.id===id&&p.owner===player)).length===0&&<small>برای این استان، مقصد هم‌مرزِ تحت کنترل ندارید.</small>}</div>}</div><button className="wc-action" onClick={()=>{setPanel("map");setSelected(owned[0]?.id??"ger");}}>مشاهده آرایش روی نقشه</button></section>}
  {panel==="industry"&&<section className="wc-panel"><h2>وزارت صنعت و تدارکات</h2><p>کارخانه‌ها منابع لازم برای توسعه ارتش را تأمین می‌کنند.</p><div className="wc-unit-grid"><article><b>کارخانه‌های فعال</b><strong>{stats.factories}</strong><small>ظرفیت صنعتی مناطق تحت کنترل</small></article><article><b>ذخیره سوخت</b><strong>{fuel}</strong><small>مصرف در عملیات نظامی</small></article><article><b>نیروی انسانی</b><strong>{manpower}</strong><small>ذخیره قابل جذب</small></article></div><button className="wc-action" onClick={()=>{setIndustry(v=>v+5);addLog("پروژه توسعه کارخانه آغاز شد؛ ۵ واحد ظرفیت صنعتی اضافه شد.");}}>＋ توسعه ظرفیت کارخانه (۵+)</button></section>}
  {panel==="research"&&<section className="wc-panel"><h2>مرکز تحقیقات نظامی</h2><p>فناوری‌های جدید، توان رزمی و صنعتی کشور را افزایش می‌دهند.</p><div className="wc-tech-list">{tech.map((t,i)=><div key={t}><span>✓</span><b>{t}</b><small>تکمیل‌شده · سطح {i+1}</small></div>)}</div><button className="wc-action" onClick={researchTech}>شروع پژوهش جدید · ۱۴ صنعت</button></section>}
  <section className="wc-bottom"><div className="wc-speed"><span>سرعت زمان</span>{[0,1,2,3].map(n=><button key={n} className={speed===n?"active":""} onClick={()=>setSpeed(n)}>{n===0?"Ⅱ":n+"×"}</button>)}</div><div className="wc-log"><b>گزارش ستاد کل</b>{log.slice(0,3).map((s,i)=><p key={i}>› {s}</p>)}</div></section>
  <footer className="wc-footer"><span>♛ KINGDOMFREEDOM · WORLD COMMAND</span><span>نسخه آزمایشی قابل بازی · ذخیره خودکار روی دستگاه</span></footer>
 </main>;
}
