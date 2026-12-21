"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "./world-command.css";

type Arc = [number, number][];
type Country = { id: string; name: string; path: string; center: [number, number]; neighbors: string[] };
type CountryInfo = { capital: string; population: number; area: number; region: string; subregion: string; common: string; cca2: string; flag: string };
type RestCountry = { name?: { common?: string; official?: string }; capital?: string[]; population?: number; area?: number; region?: string; subregion?: string; cca2?: string; cca3?: string; flags?: { svg?: string; png?: string } };
type Economy = {
  oil: number; steel: number; coal: number; aluminum: number; manpower: number; industry: number;
  oilRate: number; steelRate: number; coalRate: number; aluminumRate: number; manpowerRate: number;
};
function makeEconomy(name: string, info?: CountryInfo): Economy {
  let seed=0; for(let i=0;i<name.length;i++) seed=(seed*31+name.charCodeAt(i))>>>0;
  const rand=(n:number)=>((seed>>>n)%100)/100;
  const pop=Math.max(1,info?.population??12000000), area=Math.max(1,info?.area??350000);
  const scale=Math.max(.35,Math.min(2.8,Math.sqrt(area/900000)));
  const people=Math.max(.25,Math.min(3.2,Math.sqrt(pop/25000000)));
  const oilRate=Math.round((3+rand(0)*18)*scale);
  const steelRate=Math.round((4+rand(5)*14)*people);
  const coalRate=Math.round((3+rand(9)*17)*scale);
  const aluminumRate=Math.round((2+rand(13)*10)*scale);
  const manpowerRate=Math.round((2+rand(17)*9)*people);
  return {oil:oilRate*18,steel:steelRate*18,coal:coalRate*18,aluminum:aluminumRate*18,manpower:Math.round(pop/120000),industry:Math.max(2,Math.round(4+people*7+rand(21)*8)),oilRate,steelRate,coalRate,aluminumRate,manpowerRate};
}

type UnitType="infantry"|"tank"|"antiTank"|"antiAir"|"artillery"|"mechanized"|"fighter";
type TerritoryDevelopment={cities:number;industrialZones:number;infrastructure:number};
type ProvinceManagement={development:number;security:number;tax:number};
type Commander={org?:number;dig?:number;id:string;name:string;units:Record<UnitType,number>;frontCountry:string;order:"reserve"|"defend"|"attack";positionCountry?:string;route?:string[]};
type NationAI={units:Record<UnitType,number>;fortification:number;morale:number;doctrine:"defensive"|"balanced"|"offensive";lastBuildDay:number};
function makeNationAI(name:string,economy:Economy):NationAI{let seed=0;for(let i=0;i<name.length;i++)seed=(seed*33+name.charCodeAt(i))>>>0;const strength=Math.max(4,Math.min(36,Math.round(economy.industry*.72+economy.manpowerRate*.45)));const units=emptyUnits();units.infantry=Math.round(strength*1.7);units.tank=Math.max(1,Math.floor(strength/4));units.artillery=Math.max(1,Math.floor(strength/6));units.antiTank=Math.floor(strength/8);units.antiAir=Math.floor(strength/9);units.mechanized=Math.floor(strength/10);units.fighter=Math.floor(strength/12);return{units,fortification:Math.max(1,Math.min(10,Math.round(economy.industry/3))),morale:68+(seed%25),doctrine:seed%3===0?"defensive":seed%3===1?"balanced":"offensive",lastBuildDay:0};}
function nationAIPower(ai:NationAI){return (Object.keys(unitCatalog) as UnitType[]).reduce((sum,t)=>sum+ai.units[t]*unitCatalog[t].power,0);}
const unitCatalog:Record<UnitType,{label:string;cost:number;manpower:number;steel:number;oil:number;aluminum:number;power:number}>={infantry:{label:"پیاده‌نظام",cost:30,manpower:100,steel:0,oil:0,aluminum:0,power:5},tank:{label:"تانک",cost:180,manpower:35,steel:20,oil:15,aluminum:0,power:24},antiTank:{label:"ضدتانک",cost:90,manpower:45,steel:12,oil:0,aluminum:0,power:12},antiAir:{label:"ضدهوایی",cost:110,manpower:40,steel:15,oil:0,aluminum:4,power:11},artillery:{label:"توپخانه",cost:130,manpower:30,steel:18,oil:0,aluminum:0,power:17},mechanized:{label:"مکانیزه",cost:160,manpower:40,steel:20,oil:10,aluminum:0,power:19},fighter:{label:"جنگنده",cost:220,manpower:25,steel:8,oil:20,aluminum:25,power:22}};
const emptyUnits=():Record<UnitType,number>=>({infantry:0,tank:0,antiTank:0,antiAir:0,artillery:0,mechanized:0,fighter:0});
const commanderSize=(c:Commander)=>Object.values(c.units).reduce((s,n)=>s+n,0);

type Plan = "careful" | "balanced" | "rush";
type Front = { progress:number; active:boolean; plan:Plan; lost:number; killed:number; report:string; days:number };
const freshFront=():Front=>({progress:0,active:false,plan:"balanced",lost:0,killed:0,report:"در انتظار دستور عملیات",days:0});
const plans={careful:"محتاط",balanced:"متعادل",rush:"یورش"};
const kinds=Object.keys(unitCatalog) as UnitType[];
const clamp=(v:number)=>Math.max(0,Math.min(100,Math.round(v)));
const ground=(u:Commander["units"])=>u.infantry+u.tank+u.mechanized;
function combine(group:Commander[]){
  const units=emptyUnits();
  for(const c of group)for(const t of kinds)units[t]+=c.units[t];
  return units;
}
function strength(u:Commander["units"],enemy:Commander["units"]){
  const armor=u.tank+u.mechanized;
  const screen=Math.min(1,ground(u)/Math.max(1,u.artillery+u.antiTank+u.antiAir));
  const air=Math.max(.15,1-(enemy.antiAir*1.5+enemy.fighter*.65)/Math.max(1,u.fighter));
  const armorBonus=1+.28*Math.max(0,1-enemy.antiTank*1.5/Math.max(1,armor));
  const guns=u.artillery*17+u.antiTank*6+u.antiAir*5+Math.min(u.antiTank,enemy.tank+enemy.mechanized)*14+Math.min(u.antiAir,enemy.fighter)*12;
  return u.infantry*5+(u.tank*24+u.mechanized*19)*armorBonus+guns*(.45+.55*screen)+u.fighter*22*air;
}
function loseUnits(u:Commander["units"],n:number,seed:number){
  let lost=0;
  while(lost<n){
    const total=kinds.reduce((s,k)=>s+u[k],0);
    if(!total)break;
    let slot=((seed+lost)*7919)%total;
    for(const k of kinds)if((slot-=u[k])<0){u[k]--;lost++;break;}
  }
  return lost;
}
function estimate(group:Commander[],enemy:NationAI,stock:Economy,f:Front){
  const u=combine(group), size=group.reduce((s,c)=>s+commanderSize(c),0);
  const org=group.reduce((s,c)=>s+(c.org??100)*commanderSize(c),0)/Math.max(1,size);
  const distance=Math.max(1,...group.map(c=>(c.route?.length??2)-1));
  const oil=Math.ceil((u.tank+u.mechanized+2*u.fighter)*(f.plan==="rush"?1.5:1));
  const steel=Math.ceil((size+u.artillery)/5);
  const supply=Math.min(1,oil?stock.oil/oil:1,stock.steel/Math.max(1,steel),(20+stock.industry*2)/Math.max(1,size+distance*3));
  const attack=strength(u,enemy.units)*(.4+.6*org/100)*(.38+.62*supply)*(f.plan==="rush"?1.23:f.plan==="careful"?.91:1);
  const defense=strength(enemy.units,u)*(.34+.66*enemy.morale/100)*(enemy.doctrine==="defensive"?1.1:1)+enemy.fortification*4;
  return {attack,defense,oil,steel,supply,org,ground:ground(u)};
}
function simulate(day:number,player:string,countries:Country[],owned:string[],enemies:string[],
  commanders:Commander[],fronts:Record<string,Front>,stocks:Record<string,Economy>,
  nations:Record<string,NationAI>,wars:Record<string,string[]>,occupied:Record<string,string>){
  const hash=(s:string)=>{let n=0;for(const ch of s)n=(Math.imul(n,33)+ch.charCodeAt(0))>>>0;return n;};
  const army:Commander[]=commanders.map(c=>{
    const route=c.route??[],at=Math.max(0,route.indexOf(c.positionCountry??player));
    const moving=c.order==="attack"&&at+1<route.length;
    return {...c,units:{...c.units},positionCountry:moving?route[at+1]:c.positionCountry,
      org:clamp((c.org??100)+(c.order==="reserve"?16:moving?0:5)),dig:c.order==="defend"?Math.min(5,(c.dig??0)+1):0};
  });
  const ai={...nations},economy={...stocks},lines={...fronts},taken={...occupied};
  const home=economy[player]={...(stocks[player]??makeEconomy(player))};
  const active=countries.filter(c=>c.name!==player&&!owned.includes(c.name)&&!taken[c.name]);
  const names=new Set(active.map(c=>c.name));
  const conflicts:Record<string,string[]>={};
  const won:string[]=[];
  let damage=0;
  for(const {name} of active){
    const e=economy[name]={...(stocks[name]??makeEconomy(name))};
    e.oil+=e.oilRate;e.steel+=e.steelRate;e.coal+=e.coalRate;e.aluminum+=e.aluminumRate;e.manpower+=e.manpowerRate;
    if(day%12===0&&hash(name+day)%4===0)e.industry++;
    const old=nations[name]??makeNationAI(name,e);
    ai[name]={...old,units:{...old.units}};
    conflicts[name]=(wars[name]??[]).filter(x=>names.has(x)&&!enemies.includes(name)&&!enemies.includes(x));
  }
  const rating=(name:string)=>nationAIPower(ai[name])*(.3+ai[name].morale/140)+ai[name].fortification*4;
  for(const {name,neighbors} of active){
    const a=ai[name],e=economy[name],u=a.units;
    const fighting=enemies.includes(name);
    const rival=conflicts[name][0]??neighbors.filter(x=>names.has(x)).sort((x,y)=>rating(y)-rating(x))[0];
    const threat=fighting?combine(army.filter(c=>c.frontCountry===name&&c.order!=="reserve")):ai[rival]?.units??emptyUnits();
    if(!lines[name]?.active||!fighting)a.morale=clamp(a.morale+2);
    if(day%10===0&&a.doctrine==="defensive"&&!fighting)a.fortification=Math.min(20,a.fortification+1);
    if(day%(a.doctrine==="offensive"?2:3)!==0||a.lastBuildDay===day)continue;
    const queue:UnitType[]=a.doctrine==="defensive"?["infantry","antiTank","artillery","antiAir"]:a.doctrine==="offensive"?["tank","fighter","mechanized","artillery","infantry"]:["infantry","tank","artillery","fighter","mechanized"];
    const options=queue.splice(0,hash(name+day)%queue.length);
    queue.push(...options);
    if(threat.tank+threat.mechanized>u.antiTank*2)queue.unshift("antiTank");
    if(threat.fighter>u.antiAir)queue.unshift("antiAir");
    if(!ground(u))queue.unshift("infantry");
    const choice=queue.find(k=>{const q=unitCatalog[k];return e.manpower>=q.manpower&&e.steel>=q.steel&&e.oil>=q.oil&&e.aluminum>=q.aluminum;});
    if(choice){
      const q=unitCatalog[choice];u[choice]++;a.lastBuildDay=day;
      e.manpower-=q.manpower;e.steel-=q.steel;e.oil-=q.oil;e.aluminum-=q.aluminum;
    }
  }
  if(day%3===0){
    if(Object.values(conflicts).flat().length<16){
      for(const c of active){
        const n=c.name,a=ai[n];
        if(enemies.includes(n)||conflicts[n].length||a.morale<70||hash(n+"-"+day)%17!==0)continue;
        const t=c.neighbors.filter(x=>names.has(x)&&!conflicts[x].length&&!enemies.includes(x))
          .sort((x,y)=>rating(x)-rating(y))[0];
        if(t&&rating(n)>rating(t)*(a.doctrine==="offensive"?1.08:a.doctrine==="balanced"?1.3:1.65)){
          conflicts[n]=[t];conflicts[t]=[n];break;
        }
      }
    }
    for(const [n,list] of Object.entries(conflicts)){
      const t=list[0];if(!t||n>=t||taken[n]||taken[t])continue;
      const [high,low]=rating(n)>rating(t)?[n,t]:[t,n];
      const ratio=rating(high)/Math.max(1,rating(low));
      const a=ai[high],b=ai[low];
      b.morale=clamp(b.morale-Math.min(35,ratio*16));a.morale=clamp(a.morale-6);
      loseUnits(b.units,2,day);loseUnits(a.units,1,day);
      if(b.morale<22&&ratio>1.1&&ground(a.units))taken[low]=high;
      if(taken[low]||a.morale<35||b.morale<22){conflicts[n]=[];conflicts[t]=[];}
    }
  }
  for(const name of enemies){
    const a=ai[name];if(!a)continue;
    const f=lines[name]={...(fronts[name]??freshFront())};
    f.days++;
    const group=army.filter(c=>c.frontCountry===name&&c.order==="attack"&&c.positionCountry===name&&commanderSize(c));
    const defenders=army.filter(c=>c.frontCountry===name&&c.order==="defend"&&commanderSize(c));
    const v=estimate(group,a,home,f);
    if(f.active&&(!v.ground||v.org<25)){
      f.active=false;f.report="عملیات متوقف شد. یگان زمینی یا آمادگی کافی ندارید.";
    }
    if(f.active){
      home.oil=Math.max(0,home.oil-v.oil);home.steel=Math.max(0,home.steel-v.steel);
      const ratio=v.attack/Math.max(1,v.defense);
      const move=Math.round(Math.min(32,Math.max(-12,(ratio-.77)*27+4))*(f.plan==="careful"?.85:1));
      f.progress=clamp(f.progress+move);
      const strain=(f.plan==="rush"?19:f.plan==="careful"?8:12)+(1-v.supply)*12;
      for(const c of group)c.org=clamp((c.org??100)-strain-(ratio<.8?8:0));
      if(ratio<.7||f.days%(f.plan==="rush"?2:f.plan==="careful"?5:3)===0){
        f.lost+=loseUnits(group[day%group.length].units,1,day);
      }
      f.killed+=loseUnits(a.units,Math.min(4,Math.floor(ratio*1.6)),day);
      a.morale=clamp(a.morale-Math.min(22,ratio*10));
      if(move>0)a.fortification=Math.max(0,a.fortification-1);
      f.report=(move>=0?"پیشروی ":"عقب‌نشینی ")+Math.abs(move)+"٪"+(v.supply<.85?" · کمبود تدارکات":"");
      if(!ground(combine(group))||group.every(c=>(c.org??100)<25)){
        f.active=false;f.progress=Math.min(99,f.progress);f.report="توقف برای بازسازی نیروها";
      }
      if(f.progress>=100){
        won.push(name);a.morale=0;f.active=false;f.report="پیروزی و تصرف کامل";
        for(const c of army)if(c.frontCountry===name)Object.assign(c,{order:"reserve",frontCountry:"",positionCountry:player,route:[],dig:0});
        continue;
      }
    }
    const interval=a.doctrine==="offensive"?3:a.doctrine==="balanced"?4:5;
    if(f.days%interval===0&&a.morale>=40&&ground(a.units)){
      const pressure=strength(a.units,combine(defenders))*a.morale/100*.55;
      const hold=defenders.reduce((s,c)=>s+strength(c.units,a.units)*(1+(c.dig??0)*.12)*(c.org??100)/100,0)+home.industry*2+v.attack*.45;
      if(pressure>hold*1.08){
        damage+=20;f.progress=clamp(f.progress-12);
        if(defenders.length)f.lost+=loseUnits(defenders[day%defenders.length].units,1,day);
        f.report="ضدحمله موفق دشمن · ۲۰ خزانه خسارت";
      }else if(defenders.length){
        a.morale=clamp(a.morale-8);f.killed+=loseUnits(a.units,1,day);f.report="دفاع موفق · دشمن عقب نشست";
      }
    }
  }
  return {army,ai,economy,lines,taken,conflicts,won,damage};
}

type Topology = { type: "Topology"; transform?: { scale: [number,number]; translate: [number,number] }; arcs: number[][][]; objects: { countries: { geometries: Array<{ id?: string|number; properties?: { name?: string }; type: string; arcs: any }> } } };

const faNames: Record<string,string> = {
  Afghanistan:"افغانستان",Albania:"آلبانی",Algeria:"الجزایر",Angola:"آنگولا",Argentina:"آرژانتین",Armenia:"ارمنستان",Australia:"استرالیا",Austria:"اتریش",Azerbaijan:"جمهوری آذربایجان",Bahamas:"باهاما",Bahrain:"بحرین",Bangladesh:"بنگلادش",Belarus:"بلاروس",Belgium:"بلژیک",Belize:"بلیز",Benin:"بنین",Bhutan:"بوتان",Bolivia:"بولیوی",Bosnia:"بوسنی",Botswana:"بوتسوانا",Brazil:"برزیل",Brunei:"برونئی",Bulgaria:"بلغارستان",Cambodia:"کامبوج",Cameroon:"کامرون",Canada:"کانادا",Chile:"شیلی",China:"چین",Colombia:"کلمبیا",Croatia:"کرواسی",Cuba:"کوبا",Cyprus:"قبرس",Czechia:"چک",Denmark:"دانمارک",Djibouti:"جیبوتی",Dominican:"جمهوری دومینیکن",Ecuador:"اکوادور",Egypt:"مصر",Estonia:"استونی",Ethiopia:"اتیوپی",Finland:"فنلاند",France:"فرانسه",Georgia:"گرجستان",Germany:"آلمان",Ghana:"غنا",Greece:"یونان",Greenland:"گرینلند",Guatemala:"گواتمالا",Haiti:"هائیتی",Honduras:"هندوراس",Hungary:"مجارستان",Iceland:"ایسلند",India:"هند",Indonesia:"اندونزی",Iran:"ایران",Iraq:"عراق",Ireland:"ایرلند",Israel:"اسرائیل",Italy:"ایتالیا",Jamaica:"جامائیکا",Japan:"ژاپن",Jordan:"اردن",Kazakhstan:"قزاقستان",Kenya:"کنیا",Kuwait:"کویت",Kyrgyzstan:"قرقیزستان",Laos:"لائوس",Latvia:"لتونی",Lebanon:"لبنان",Libya:"لیبی",Lithuania:"لیتوانی",Luxembourg:"لوکزامبورگ",Madagascar:"ماداگاسکار",Malaysia:"مالزی",Mali:"مالی",Mexico:"مکزیک",Moldova:"مولداوی",Mongolia:"مغولستان",Montenegro:"مونته‌نگرو",Morocco:"مراکش",Mozambique:"موزامبیک",Myanmar:"میانمار",Nepal:"نپال",Netherlands:"هلند","New Zealand":"نیوزیلند",Nicaragua:"نیکاراگوئه",Niger:"نیجر",Nigeria:"نیجریه","North Korea":"کره شمالی","North Macedonia":"مقدونیه شمالی",Norway:"نروژ",Oman:"عمان",Pakistan:"پاکستان",Panama:"پاناما","Papua New Guinea":"پاپوا گینه نو",Paraguay:"پاراگوئه",Peru:"پرو",Philippines:"فیلیپین",Poland:"لهستان",Portugal:"پرتغال",Qatar:"قطر",Romania:"رومانی",Russia:"روسیه",Rwanda:"رواندا","Saudi Arabia":"عربستان سعودی",Senegal:"سنگال",Serbia:"صربستان","Sierra Leone":"سیرالئون",Singapore:"سنگاپور",Slovakia:"اسلواکی",Slovenia:"اسلوونی",Somalia:"سومالی","South Africa":"آفریقای جنوبی","South Korea":"کره جنوبی","South Sudan":"سودان جنوبی",Spain:"اسپانیا","Sri Lanka":"سری‌لانکا",Sudan:"سودان",Sweden:"سوئد",Switzerland:"سوئیس",Syria:"سوریه",Taiwan:"تایوان",Tajikistan:"تاجیکستان",Tanzania:"تانزانیا",Thailand:"تایلند",Tunisia:"تونس",Turkey:"ترکیه",Turkmenistan:"ترکمنستان",Uganda:"اوگاندا",Ukraine:"اوکراین","United Arab Emirates":"امارات","United Kingdom":"بریتانیا","United States of America":"ایالات متحده",Uruguay:"اروگوئه",Uzbekistan:"ازبکستان",Venezuela:"ونزوئلا",Vietnam:"ویتنام",Yemen:"یمن",Zambia:"زامبیا",Zimbabwe:"زیمبابوه"
};

function buildCountries(topology: Topology): Country[] {
  const transform = topology.transform ?? { scale:[1,1] as [number,number], translate:[0,0] as [number,number] };
  const decoded: Arc[] = topology.arcs.map(raw => {
    let x=0,y=0;
    return raw.map(pair => { x+=pair[0]; y+=pair[1]; return [x*transform.scale[0]+transform.translate[0],y*transform.scale[1]+transform.translate[1]] as [number,number]; });
  });
  const point=(p:[number,number])=>[(p[0]+180)/360*1200,(90-p[1])/180*600] as [number,number];
  const arc=(index:number):[number,number][] => { const a=decoded[index<0?~index:index] ?? []; return index<0?[...a].reverse():a; };
  const ringPath=(indices:number[])=>{
    const pts=indices.flatMap((n,i)=>{const a=arc(n);return i?a.slice(1):a;});
    if(pts.length<3)return "";
    const chunks:[number,number][][]=[[[...pts[0]] as [number,number]]];
    for(let i=1;i<pts.length;i++){
      const prev=pts[i-1],curr=pts[i];
      const delta=curr[0]-prev[0];
      if(Math.abs(delta)>180){
        const adjustedLon=curr[0]+(delta>180?-360:360);
        const edge=prev[0]>=0?180:-180;
        const t=(edge-prev[0])/(adjustedLon-prev[0]);
        const lat=prev[1]+(curr[1]-prev[1])*t;
        chunks[chunks.length-1].push([edge,lat]);
        chunks.push([[-edge,lat]]);
      }
      chunks[chunks.length-1].push(curr);
    }
    return chunks.filter(chunk=>chunk.length>=3).map(chunk=>chunk.map((p,i)=>{
      const q=point(p);return (i===0?"M":"L")+q[0].toFixed(1)+" "+q[1].toFixed(1);
    }).join(" ")+" Z").join(" ");
  };
  const polygonPath=(poly:number[][])=>poly.map(ringPath).join(" ");
  const geometries=topology.objects.countries.geometries;
  const arcOwners=new Map<number,string[]>();
  const collectArcIds=(value:any,out:number[])=>{if(typeof value==="number"){out.push(Math.abs(value));return;}if(Array.isArray(value))for(const item of value)collectArcIds(item,out);};
  for(const g of geometries){const ids:number[]=[];collectArcIds(g.arcs,ids);for(const id of new Set(ids)){const owners=arcOwners.get(id)??[];owners.push(g.properties?.name??"Unknown");arcOwners.set(id,owners);}}
  const neighborMap=new Map<string,Set<string>>();
  for(const owners of arcOwners.values())if(owners.length>1)for(const a of owners)for(const b of owners)if(a!==b){const set=neighborMap.get(a)??new Set<string>();set.add(b);neighborMap.set(a,set);}
  return geometries.map((g,i)=>{
    let path="";
    if(g.type==="Polygon") path=polygonPath(g.arcs as number[][]);
    if(g.type==="MultiPolygon") path=(g.arcs as number[][][]).map(polygonPath).join(" ");
    const points=(g.type==="Polygon"?(g.arcs as number[][]).flatMap(r=>r.flatMap(arc)):(g.arcs as number[][][]).flat(2).flatMap(arc));
    const center: [number,number]=points.length?points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length],[0,0]):[0,0];
    const name=g.properties?.name??"Unknown";
    return {id:String(g.id??i),name,path,center,neighbors:[...(neighborMap.get(name)??new Set<string>())]};
  }).filter(c=>c.path.length>0);
}

function findCountryRoute(countries:Country[],start:string,target:string):string[]{
  if(start===target)return [start];
  const byName=new Map(countries.map(country=>[country.name,country]));
  const queue=[start],previous=new Map<string,string|null>([[start,null]]);
  for(let i=0;i<queue.length;i++){
    const current=queue[i],neighbors=byName.get(current)?.neighbors??[];
    for(const next of neighbors){if(previous.has(next))continue;previous.set(next,current);if(next===target){const route=[target];let cursor:string|null=target;while(cursor&&cursor!==start){cursor=previous.get(cursor)??null;if(cursor)route.push(cursor);}return route.reverse();}queue.push(next);}
  }
  return [];
}

function normalizeCountryName(value: string) { return value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,""); }

const countryAliases: Record<string,string> = {
  "United States of America":"United States",
  "Russian Federation":"Russia",
  "Democratic Republic of the Congo":"DR Congo",
  "Congo":"Republic of the Congo",
  "Ivory Coast":"Côte d'Ivoire",
  "Czech Republic":"Czechia",
  "The Bahamas":"Bahamas",
  "The Gambia":"Gambia"
};

// نام کشورها در منابع مختلف (REST Countries، World Bank و نقشه) ممکن است متفاوت باشد.
const countryInfoNameVariants: Record<string,string[]> = {
  Russia:["Russian Federation"],
  Iran:["Iran, Islamic Rep.","Islamic Republic of Iran"],
  "United States":["United States of America","United States"],
  "South Korea":["Korea, Rep.","Republic of Korea"],
  "North Korea":["Korea, Dem. People's Rep.","Democratic People's Republic of Korea"],
  Egypt:["Egypt, Arab Rep."],
  Syria:["Syrian Arab Republic"],
  Venezuela:["Venezuela, RB"],
  Yemen:["Yemen, Rep."],
  "Slovakia":["Slovak Republic"],
  Kyrgyzstan:["Kyrgyz Republic"],
  Laos:["Lao PDR","Lao People's Democratic Republic"],
  Brunei:["Brunei Darussalam"],
  "The Bahamas":["Bahamas, The"],
  Gambia:["Gambia, The"],
  "DR Congo":["Congo, Dem. Rep.","Democratic Republic of the Congo"],
  "Republic of the Congo":["Congo, Rep."],
  "Côte d'Ivoire":["Cote d'Ivoire","Côte d’Ivoire"],
  Turkey:["Türkiye"],
  "United Arab Emirates":["UAE"]
};
function getCountryInfo(name:string,facts:Record<string,CountryInfo>){
  const canonical=countryAliases[name]??name;
  const names=[canonical,name,...(countryInfoNameVariants[canonical]??[])];
  const keys=new Set(names.map(normalizeCountryName));
  for(const key of keys)if(facts[key])return facts[key];
  return Object.values(facts).find(info=>keys.has(normalizeCountryName(info.common)));
}

function continentOf(country: Country) {
  const [lon,lat]=country.center;
  if (lat > 35 && lon > -25 && lon < 60) return "اروپا";
  if (lat > 5 && lon >= -25 && lon < 60) return "آفریقا";
  if (lon >= 60 && lat > 5) return "آسیا";
  if (lon >= 110 && lat <= 5) return "اقیانوسیه";
  if (lon < -30 && lat > 5) return "آمریکای شمالی";
  if (lon < -30 && lat <= 5) return "آمریکای جنوبی";
  if (lat < -60) return "جنوبگان";
  return "آسیا";
}

const menu = [
  {id:"map",label:"نقشه جهان",icon:"◎"},
  {id:"build",label:"ساخت‌وساز",icon:"▦"},
  {id:"army",label:"ارتش‌سازی",icon:"♜"},
  {id:"war",label:"جنگ و عملیات",icon:"⚔"},
  {id:"economy",label:"اقتصاد",icon:"◈"},
  {id:"diplomacy",label:"دیپلماسی",icon:"♧"},
  {id:"territories",label:"اداره سرزمین‌ها",icon:"⌂"},
  {id:"provinces",label:"استان‌ها و اداره داخلی",icon:"▤"}
] as const;

export default function WorldCommandPage() {
  const [countries,setCountries]=useState<Country[]>([]);
  const [countryFacts,setCountryFacts]=useState<Record<string,CountryInfo>>({});
  const [economyByCountry,setEconomyByCountry]=useState<Record<string,Economy>>({});
  const [loadError,setLoadError]=useState("");
  const [selected,setSelected]=useState("Germany");
  const [player,setPlayer]=useState("Germany");
  const [tab,setTab]=useState<(typeof menu)[number]["id"]>("map");
  const [query,setQuery]=useState("");
  const [fullscreen,setFullscreen]=useState(false);
  const [factories,setFactories]=useState(12);
  const [powerPlants,setPowerPlants]=useState(2);
  const [farms,setFarms]=useState(4);
  const [army,setArmy]=useState(8);
  const [treasury,setTreasury]=useState(500);
  const [day,setDay]=useState(1);
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState({x:0,y:0});
  const [continent,setContinent]=useState("همه قاره‌ها");
  const [tradeResource,setTradeResource]=useState<"oil"|"steel"|"coal"|"aluminum">("oil");
  const [tradeAmount,setTradeAmount]=useState("10");
  const [tradeMessage,setTradeMessage]=useState("");
  const [diplomaticDeals,setDiplomaticDeals]=useState<Record<string,string[]>>({});
  const [atWarWith,setAtWarWith]=useState<string[]>([]);
  const [conqueredCountries,setConqueredCountries]=useState<string[]>([]);
  const [occupationPolicies,setOccupationPolicies]=useState<Record<string,"integrate"|"autonomy"|"extract">>({});
  const [unrestByCountry,setUnrestByCountry]=useState<Record<string,number>>({});
  const [territoryDevelopment,setTerritoryDevelopment]=useState<Record<string,TerritoryDevelopment>>({});
  const [provinceManagement,setProvinceManagement]=useState<Record<string,ProvinceManagement>>({});
  const [domesticUnrest,setDomesticUnrest]=useState<Record<string,number>>({});
  const [fronts,setFronts]=useState<Record<string,Front>>({});
  const [speed,setSpeed]=useState(1);
  const tick=useRef<()=>void>(()=>{});
  const [commanders,setCommanders]=useState<Commander[]>([]);
  const [aiByCountry,setAiByCountry]=useState<Record<string,NationAI>>({});
  const [aiWars,setAiWars]=useState<Record<string,string[]>>({});
  const [aiOccupiedBy,setAiOccupiedBy]=useState<Record<string,string>>({});
  const [tacticalCommander,setTacticalCommander]=useState("");
  const [tacticalDraft,setTacticalDraft]=useState<[number,number][]>([]);
  const [isDrawingOrder,setIsDrawingOrder]=useState(false);
  const [commanderName,setCommanderName]=useState("فرمانده جدید");
  const [unitToRecruit,setUnitToRecruit]=useState<UnitType>("infantry");
  const [saveLoaded,setSaveLoaded]=useState(false);
  const marketPrices={oil:8,steel:6,coal:4,aluminum:7};
  const resourceNames={oil:"نفت",steel:"فولاد",coal:"زغال‌سنگ",aluminum:"آلومینیوم"};
  const dragStart=useRef<{x:number;y:number;panX:number;panY:number}|null>(null);
  const moved=useRef(false);

  useEffect(()=>{
    let active=true;
    fetch("/api/countries",{cache:"no-store"})
      .then(response=>{if(!response.ok)throw new Error("country data");return response.json();})
      .then((payload:{countries?:Array<{name:string;capital:string;population:number;area:number;region:string;subregion:string;cca2:string;flag:string}>})=>{
        if(!active||!Array.isArray(payload.countries))return;
        const facts:Record<string,CountryInfo>={};
        for(const row of payload.countries){
          const common=row.name,cca2=(row.cca2??"").toUpperCase();
          if(!common)continue;
          facts[normalizeCountryName(common)]={capital:row.capital||"—",population:Number(row.population)||0,area:Number(row.area)||0,region:row.region||"—",subregion:row.subregion||"—",common,cca2,flag:row.flag||(cca2?"https://flagcdn.com/w320/"+cca2.toLowerCase()+".png":"")};
        }
        if(Object.keys(facts).length>150)setCountryFacts(facts);
      })
      .catch(error=>console.warn("Country intelligence could not load",error));
    fetch("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json")
      .then(r=>{if(!r.ok)throw new Error("map");return r.json();})
      .then(data=>{if(active)setCountries(buildCountries(data as Topology));})
      .catch(()=>{if(active)setLoadError("بارگذاری نقشه جهان ناموفق بود. اتصال اینترنت را بررسی و صفحه را تازه‌سازی کنید.");});
    return()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(!selected||getCountryInfo(selected,countryFacts))return;
    let active=true;const name=countryAliases[selected]??selected;
    fetch("https://restcountries.com/v3.1/name/"+encodeURIComponent(name),{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error("country lookup");return r.json();}).then((rows:RestCountry[])=>{
      if(!active||!Array.isArray(rows))return;setCountryFacts(prev=>{const next={...prev};for(const row of rows){const common=row.name?.common,cca2=row.cca2?.toUpperCase();if(!common)continue;next[normalizeCountryName(common)]={capital:row.capital?.[0]??"—",population:row.population??0,area:row.area??0,region:row.region??"—",subregion:row.subregion??"—",common,cca2:cca2??"",flag:row.flags?.svg??row.flags?.png??(cca2?"https://flagcdn.com/w320/"+cca2.toLowerCase()+".png":"")};}return next;});
    }).catch(()=>{});return()=>{active=false;};
  },[selected,countryFacts]);

  useEffect(()=>{
    try{
      const raw=window.localStorage.getItem("kingdoms-of-war-save-v1");
      if(raw){
        const saved=JSON.parse(raw) as Record<string,unknown>;
        if(typeof saved.player==="string")setPlayer(saved.player);
        if(typeof saved.selected==="string")setSelected(saved.selected);
        if(typeof saved.factories==="number"&&Number.isFinite(saved.factories))setFactories(Math.max(0,Math.floor(saved.factories)));
        if(typeof saved.powerPlants==="number"&&Number.isFinite(saved.powerPlants))setPowerPlants(Math.max(0,Math.floor(saved.powerPlants)));
        if(typeof saved.farms==="number"&&Number.isFinite(saved.farms))setFarms(Math.max(0,Math.floor(saved.farms)));
        if(typeof saved.army==="number"&&Number.isFinite(saved.army))setArmy(Math.max(0,Math.floor(saved.army)));
        if(typeof saved.treasury==="number"&&Number.isFinite(saved.treasury))setTreasury(Math.max(0,Math.floor(saved.treasury)));
        if(typeof saved.day==="number"&&Number.isFinite(saved.day))setDay(Math.max(1,Math.floor(saved.day)));
        if(saved.diplomaticDeals&&typeof saved.diplomaticDeals==="object")setDiplomaticDeals(saved.diplomaticDeals as Record<string,string[]>);
        if(Array.isArray(saved.atWarWith))setAtWarWith(saved.atWarWith.filter((v):v is string=>typeof v==="string"));
        if(Array.isArray(saved.conqueredCountries))setConqueredCountries(saved.conqueredCountries.filter((v):v is string=>typeof v==="string"));
        if(saved.occupationPolicies&&typeof saved.occupationPolicies==="object")setOccupationPolicies(saved.occupationPolicies as Record<string,"integrate"|"autonomy"|"extract">);
        if(saved.unrestByCountry&&typeof saved.unrestByCountry==="object")setUnrestByCountry(saved.unrestByCountry as Record<string,number>);
        if(saved.territoryDevelopment&&typeof saved.territoryDevelopment==="object"){const valid:Record<string,TerritoryDevelopment>={};for(const [name,value] of Object.entries(saved.territoryDevelopment as Record<string,unknown>)){if(!value||typeof value!=="object")continue;const item=value as Record<string,unknown>;valid[name]={cities:Math.max(1,Math.floor(typeof item.cities==="number"?item.cities:1)),industrialZones:Math.max(0,Math.floor(typeof item.industrialZones==="number"?item.industrialZones:0)),infrastructure:Math.max(0,Math.floor(typeof item.infrastructure==="number"?item.infrastructure:0))};}setTerritoryDevelopment(valid);}
        if(saved.provinceManagement&&typeof saved.provinceManagement==="object"){const valid:Record<string,ProvinceManagement>={};for(const [key,value] of Object.entries(saved.provinceManagement as Record<string,unknown>)){if(!value||typeof value!=="object")continue;const item=value as Record<string,unknown>;valid[key]={development:Math.max(0,Math.min(20,Math.floor(Number(item.development)||0))),security:Math.max(0,Math.min(20,Math.floor(Number(item.security)||0))),tax:Math.max(0,Math.min(20,Math.floor(Number(item.tax)||0)))};}setProvinceManagement(valid);}
        if(saved.domesticUnrest&&typeof saved.domesticUnrest==="object")setDomesticUnrest(Object.fromEntries(Object.entries(saved.domesticUnrest as Record<string,unknown>).filter(([,v])=>typeof v==="number").map(([k,v])=>[k,Math.max(0,Math.min(100,Math.floor(v as number)))])));
        if(Array.isArray(saved.commanders))setCommanders(saved.commanders.filter((v):v is Commander=>!!v&&typeof v==="object"&&typeof (v as Commander).id==="string"&&typeof (v as Commander).name==="string"&&!!(v as Commander).units).map(v=>({...v,order:["reserve","defend","attack"].includes(v.order)?v.order:"reserve",frontCountry:typeof v.frontCountry==="string"?v.frontCountry:"",positionCountry:typeof v.positionCountry==="string"?v.positionCountry:"",route:Array.isArray(v.route)?v.route.filter((name):name is string=>typeof name==="string"):[]})));
        if(saved.aiByCountry&&typeof saved.aiByCountry==="object")setAiByCountry(saved.aiByCountry as Record<string,NationAI>);
        if(saved.fronts&&typeof saved.fronts==="object")setFronts(saved.fronts as Record<string,Front>);
        if(saved.aiWars&&typeof saved.aiWars==="object")setAiWars(saved.aiWars as Record<string,string[]>);
        if(saved.aiOccupiedBy&&typeof saved.aiOccupiedBy==="object")setAiOccupiedBy(saved.aiOccupiedBy as Record<string,string>);
        if(saved.economyByCountry&&typeof saved.economyByCountry==="object"){
          const valid:Record<string,Economy>={};
          for(const [name,value] of Object.entries(saved.economyByCountry as Record<string,unknown>)){
            if(!value||typeof value!=="object")continue;
            const item=value as Record<string,unknown>;
            const keys=["oil","steel","coal","aluminum","manpower","industry","oilRate","steelRate","coalRate","aluminumRate","manpowerRate"];
            if(keys.every(key=>typeof item[key]==="number"&&Number.isFinite(item[key])))valid[name]=item as unknown as Economy;
          }
          setEconomyByCountry(valid);
        }
      }
    }catch(error){console.warn("Save data could not be loaded",error);}
    setSaveLoaded(true);
  },[]);
  useEffect(()=>{
    if(!saveLoaded)return;
    try{
      window.localStorage.setItem("kingdoms-of-war-save-v1",JSON.stringify({player,selected,factories,powerPlants,farms,army,treasury,day,economyByCountry,diplomaticDeals,atWarWith,conqueredCountries,occupationPolicies,unrestByCountry,territoryDevelopment,provinceManagement,domesticUnrest,commanders,fronts,aiByCountry,aiWars,aiOccupiedBy}));
    }catch(error){console.warn("Save data could not be stored",error);}
  },[saveLoaded,player,selected,factories,powerPlants,farms,army,treasury,day,economyByCountry,diplomaticDeals,atWarWith,conqueredCountries,occupationPolicies,unrestByCountry,territoryDevelopment,provinceManagement,domesticUnrest,commanders,fronts,aiByCountry,aiWars,aiOccupiedBy]);

  useEffect(()=>{if(!countries.length)return;setEconomyByCountry(prev=>{const next={...prev};for(const c of countries){if(!next[c.name])next[c.name]=makeEconomy(c.name,getCountryInfo(c.name,countryFacts));}return next;});},[countries,countryFacts]);
  useEffect(()=>{tick.current=()=>{
    if(!saveLoaded||!countries.length)return;
    const activeDeals=Object.entries(diplomaticDeals).filter(([key])=>key.split("|").includes(player)).map(([,deals])=>deals);const tradePartners=activeDeals.filter(deals=>deals.includes("trade")).length;const allies=activeDeals.filter(deals=>deals.includes("alliance")).length;setDay(d=>d+1);const rebellious=conqueredCountries.filter(name=>(unrestByCountry[name]??20)>=100);if(rebellious.length){setConqueredCountries(prev=>prev.filter(name=>!rebellious.includes(name)));setTradeMessage("شورش در "+rebellious.map(shownName).join("، ")+" رخ داد و کنترل این سرزمین از دست رفت.");}const occupiedIncome=conqueredCountries.reduce((sum,name)=>{const e=economyByCountry[name]??makeEconomy(name);const policy=occupationPolicies[name]??"autonomy";const d=territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0};return sum+(policy==="extract"?8+e.industry:policy==="integrate"?4+Math.round(e.industry*.6):2+Math.round(e.industry*.35))+d.cities*2+d.industrialZones*5+d.infrastructure*2;},0);const domesticIncome=Object.entries(provinceManagement).filter(([key])=>key.startsWith(player+"::")).reduce((sum,[,p])=>sum+p.development*2+p.tax,0);setTreasury(v=>v+factories*2+powerPlants*3+farms+tradePartners*5+allies*3+occupiedIncome+domesticIncome);setUnrestByCountry(prev=>{const next={...prev};for(const name of conqueredCountries){const policy=occupationPolicies[name]??"autonomy";const d=territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0};const change=(policy==="extract"?3:policy==="integrate"?-1:-2)-d.infrastructure;next[name]=Math.max(0,Math.min(100,(next[name]??20)+change));}return next;});setDomesticUnrest(prev=>{const next={...prev};for(let i=0;i<5;i++){const key=player+"::"+i;const province=provinceManagement[key]??{development:0,security:0,tax:0};next[key]=Math.max(0,Math.min(100,(next[key]??0)+(province.tax>province.security?1:province.security>province.tax?-1:0)));if(next[key]>=100){next[key]=60;setTreasury(v=>Math.max(0,v-100));setTradeMessage("شورش داخلی در استان "+["مرکز و پایتخت","شمال","جنوب","شرق","غرب"][i]+"! امنیت استان را افزایش دهید؛ ۱۰۰ خزانه خسارت وارد شد.");}}return next;});
    const result=simulate(day+1,player,countries,conqueredCountries,atWarWith,commanders,fronts,economyByCountry,aiByCountry,aiWars,aiOccupiedBy);
    const e=result.economy[player];
    e.oil+=e.oilRate;e.steel+=e.steelRate;e.coal+=e.coalRate;e.aluminum+=e.aluminumRate;e.manpower+=e.manpowerRate+farms*2+allies*2;
    setEconomyByCountry(result.economy);
    setCommanders(result.army);setAiByCountry(result.ai);setAiWars(result.conflicts);setAiOccupiedBy(result.taken);setFronts(result.lines);
    if(result.damage){
      setTreasury(v=>Math.max(0,v-result.damage));
      setTradeMessage("ضدحمله دشمن · خسارت خزانه "+result.damage);
    }
    if(result.won.length){
      setConqueredCountries(prev=>Array.from(new Set([...prev,...result.won])));
      setAtWarWith(prev=>prev.filter(n=>!result.won.includes(n)));
      setOccupationPolicies(prev=>({...prev,...Object.fromEntries(result.won.map(n=>[n,"autonomy" as const]))}));
      setUnrestByCountry(prev=>({...prev,...Object.fromEntries(result.won.map(n=>[n,20]))}));
      setTradeMessage("پیروزی در "+result.won.map(shownName).join("، ")+" · نیروها به احتیاط بازگشتند.");
    }
  };});
  useEffect(()=>{
    if(!speed||!saveLoaded||!countries.length)return;
    const id=window.setInterval(()=>tick.current(),60000/speed);
    return ()=>window.clearInterval(id);
  },[speed,saveLoaded,countries.length]);

  const current=countries.find(c=>c.name===selected);
  const arrivedAttackers=commanders.filter(c=>c.order==="attack"&&c.frontCountry===selected&&c.positionCountry===selected&&commanderSize(c)>0);
  const selectedApiName=countryAliases[selected]??selected;
  const currentInfo=getCountryInfo(selected,countryFacts);
  const currentEconomy=economyByCountry[selected]??makeEconomy(selected,currentInfo);
  const formatNumber=(value:number)=>value?new Intl.NumberFormat("fa-IR").format(Math.round(value)):"—";
  const filtered=useMemo(()=>countries.filter(c=>(continent==="همه قاره‌ها"||continentOf(c)===continent)&&((faNames[c.name]??c.name).toLowerCase().includes(query.toLowerCase())||c.name.toLowerCase().includes(query.toLowerCase()))),[countries,query,continent]);
  const mapCountries=useMemo(()=>continent==="همه قاره‌ها"?countries:countries.filter(c=>continentOf(c)===continent),[countries,continent]);
  const mapViewBox=`${(1200-1200/zoom)/2+pan.x} ${(600-600/zoom)/2+pan.y} ${1200/zoom} ${600/zoom}`;
  const zoomBy=(amount:number)=>setZoom(z=>Math.min(5,Math.max(1,z+amount)));
  const handleMapWheel=(e:React.WheelEvent<HTMLDivElement>)=>{e.preventDefault();setZoom(z=>Math.min(5,Math.max(1,z*(e.deltaY<0?1.18:0.85))));};
  const startMapDrag=(e:React.PointerEvent<HTMLDivElement>)=>{moved.current=false;if((e.target as HTMLElement).closest("path"))return;dragStart.current={x:e.clientX,y:e.clientY,panX:pan.x,panY:pan.y};moved.current=false;(e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);};
  const moveMapDrag=(e:React.PointerEvent<HTMLDivElement>)=>{if(!dragStart.current)return;const rect=e.currentTarget.getBoundingClientRect();const dx=(e.clientX-dragStart.current.x)*1200/rect.width/zoom;const dy=(e.clientY-dragStart.current.y)*600/rect.height/zoom;if(Math.abs(dx)+Math.abs(dy)>3)moved.current=true;setPan({x:dragStart.current.panX-dx,y:dragStart.current.panY-dy});};
  const stopMapDrag=()=>{dragStart.current=null;};
  const shownName=(name:string)=>faNames[name]??name;
  const toMapPoint=(country:Country):[number,number]=>[(country.center[0]+180)/360*1200,(90-country.center[1])/180*600];
  const tacticalPoint=(e:React.PointerEvent<SVGSVGElement>):[number,number]=>{const svg=e.currentTarget;const matrix=svg.getScreenCTM();if(matrix){const point=svg.createSVGPoint();point.x=e.clientX;point.y=e.clientY;const local=point.matrixTransform(matrix.inverse());return [Math.max(0,Math.min(1200,local.x)),Math.max(0,Math.min(600,local.y))];}return [600,300];};
  const nearestCountry=(point:[number,number])=>countries.reduce<Country|null>((best,item)=>{const p=toMapPoint(item);return !best||Math.hypot(p[0]-point[0],p[1]-point[1])<Math.hypot(toMapPoint(best)[0]-point[0],toMapPoint(best)[1]-point[1])?item:best;},null);
  const beginTacticalOrder=(e:React.PointerEvent<SVGSVGElement>)=>{if(!tacticalCommander)return;e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);setIsDrawingOrder(true);setTacticalDraft([tacticalPoint(e)]);};
  const moveTacticalOrder=(e:React.PointerEvent<SVGSVGElement>)=>{if(!isDrawingOrder)return;e.stopPropagation();const p=tacticalPoint(e);setTacticalDraft(prev=>prev.length&&Math.hypot(prev[prev.length-1][0]-p[0],prev[prev.length-1][1]-p[1])<5?prev:[...prev,p]);};
  const finishTacticalOrder=(e:React.PointerEvent<SVGSVGElement>)=>{if(!isDrawingOrder)return;e.stopPropagation();setIsDrawingOrder(false);const p=tacticalPoint(e);const target=nearestCountry(p);const commander=commanders.find(x=>x.id===tacticalCommander);if(!target||!commander){setTacticalDraft([]);return;}if(target.name===player){setTradeMessage("مسیر باید از کشور شما به سمت جبهه یا مرز موردنظر کشیده شود.");setTacticalDraft([]);return;}const route=findCountryRoute(countries,player,target.name);if(!route.length){setTradeMessage("برای این مسیر زمینی پیوسته‌ای پیدا نشد.");setTacticalDraft([]);return;}if(!atWarWith.includes(target.name)){setTradeMessage("برای ورود به خاک دشمن ابتدا به "+shownName(target.name)+" اعلان جنگ کنید؛ مسیر دفاعی در مرز قابل ثبت است.");setCommanders(prev=>prev.map(x=>x.id===commander.id?{...x,dig:0,order:"defend",frontCountry:target.name,route:[],positionCountry:player}:x));}else{setCommanders(prev=>prev.map(x=>x.id===commander.id?{...x,order:"attack",frontCountry:target.name,route,positionCountry:player}:x));setTradeMessage("فرمان حرکت صادر شد؛ "+commander.name+" به سمت "+shownName(target.name)+" پیشروی می‌کند.");}setSelected(target.name);setTacticalCommander("");setTacticalDraft([]);};
  const chooseCountry=(name:string)=>{setSelected(name);};
  const makeFull=async()=>{try{if(!document.fullscreenElement){await document.documentElement.requestFullscreen();setFullscreen(true);}else{await document.exitFullscreen();setFullscreen(false);}}catch{setFullscreen(false);}};
  const action=()=>{if(tab==="build"&&treasury>=100){setTreasury(v=>v-100);setFactories(v=>v+1);}else if(tab==="army"&&treasury>=75){setTreasury(v=>v-75);setArmy(v=>v+1);}else if(tab==="economy"&&treasury>=120){setTreasury(v=>v-120);setEconomyByCountry(prev=>{const e=prev[selected]??makeEconomy(selected,currentInfo);return {...prev,[selected]:{...e,oilRate:Math.ceil(e.oilRate*1.15),steelRate:Math.ceil(e.steelRate*1.15),coalRate:Math.ceil(e.coalRate*1.15),aluminumRate:Math.ceil(e.aluminumRate*1.15),industry:e.industry+1}};});}};
  const developTerritory=(name:string,kind:"city"|"industry"|"infrastructure")=>{const costs={city:250,industry:400,infrastructure:220};const labels={city:"شهر",industry:"منطقه صنعتی",infrastructure:"زیرساخت"};const cost=costs[kind];if(!conqueredCountries.includes(name)){setTradeMessage("این سرزمین دیگر تحت کنترل شما نیست.");return;}if(treasury<cost){setTradeMessage("برای توسعه "+labels[kind]+" به "+cost+" خزانه نیاز دارید.");return;}setTreasury(v=>v-cost);setTerritoryDevelopment(prev=>{const d=prev[name]??{cities:1,industrialZones:0,infrastructure:0};return {...prev,[name]:{...d,cities:d.cities+(kind==="city"?1:0),industrialZones:d.industrialZones+(kind==="industry"?1:0),infrastructure:d.infrastructure+(kind==="infrastructure"?1:0)}};});if(kind==="industry")setEconomyByCountry(prev=>{const e=prev[name]??makeEconomy(name);return {...prev,[name]:{...e,industry:e.industry+2}};});setTradeMessage(labels[kind]+" در "+shownName(name)+" توسعه یافت.");};
   const manageProvince=(index:number,kind:"development"|"security"|"tax")=>{const key=player+"::"+index;const current=provinceManagement[key]??{development:0,security:0,tax:0};const cost=kind==="development"?180:kind==="security"?120:100;if(treasury<cost){setTradeMessage("خزانه برای این طرح استانی کافی نیست.");return;}if(current[kind]>=20){setTradeMessage("این شاخص استانی به سقف سطح ۲۰ رسیده است.");return;}setTreasury(v=>v-cost);setProvinceManagement(prev=>({...prev,[key]:{...current,[kind]:current[kind]+1}}));setTradeMessage((kind==="development"?"توسعه اقتصادی":kind==="security"?"امنیت و خدمات عمومی":"ظرفیت مالیاتی")+" استان ارتقا یافت.");};
  const buildStructure=(kind:"factory"|"power"|"farm")=>{
    const options={factory:{cost:100,label:"کارخانه"},power:{cost:150,label:"نیروگاه"},farm:{cost:90,label:"مزرعه"}};
    const item=options[kind];
    if(treasury<item.cost){setTradeMessage("خزانه برای ساخت این زیرساخت کافی نیست.");return;}
    setTreasury(v=>v-item.cost);
    if(kind==="factory")setFactories(v=>v+1);
    if(kind==="power")setPowerPlants(v=>v+1);
    if(kind==="farm")setFarms(v=>v+1);
    setTradeMessage(item.label+" با موفقیت ساخته شد.");
  };
  const createCommander=()=>{if(commanders.length>=12){setTradeMessage("حداکثر ۱۲ فرمانده مجاز است.");return;}if(treasury<200){setTradeMessage("برای استخدام فرمانده ۲۰۰ خزانه لازم است.");return;}const name=commanderName.trim()||"فرمانده جدید";setTreasury(v=>v-200);setCommanders(prev=>[...prev,{id:"cmd-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),name,units:emptyUnits(),frontCountry:"",order:"reserve"}]);setTradeMessage("فرمانده "+name+" استخدام شد.");};
  const recruitUnit=(id:string)=>{const spec=unitCatalog[unitToRecruit],c=commanders.find(x=>x.id===id);if(!c)return;if(commanderSize(c)>=15){setTradeMessage("ظرفیت فرمانده ۱۵ یگان است و تکمیل شده.");return;}const e=economyByCountry[player]??makeEconomy(player);if(treasury<spec.cost||e.manpower<spec.manpower||e.steel<spec.steel||e.oil<spec.oil||e.aluminum<spec.aluminum){setTradeMessage("منابع کافی نیست: "+spec.cost+" خزانه، "+spec.manpower+" نیروی انسانی، "+spec.steel+" فولاد، "+spec.oil+" نفت، "+spec.aluminum+" آلومینیوم.");return;}setTreasury(v=>v-spec.cost);setEconomyByCountry(prev=>{const x=prev[player]??e;return {...prev,[player]:{...x,manpower:x.manpower-spec.manpower,steel:x.steel-spec.steel,oil:x.oil-spec.oil,aluminum:x.aluminum-spec.aluminum}};});setCommanders(prev=>prev.map(x=>x.id===id?{...x,units:{...x.units,[unitToRecruit]:x.units[unitToRecruit]+1}}:x));setTradeMessage(spec.label+" به فرمانده اضافه شد.");};
  const issueCommanderOrder=(id:string,order:Commander["order"],front:string)=>{if(order!=="reserve"&&!front){setTradeMessage("کشور مرزی را انتخاب کنید.");return;}if(order==="attack"&&!atWarWith.includes(front)){setTradeMessage("برای حمله ابتدا اعلام جنگ کنید.");return;}const route=order==="attack"?findCountryRoute(countries,player,front):[];if(order==="attack"&&!route.length){setTradeMessage("برای این کشور مسیر زمینی پیوسته‌ای از قلمرو شما پیدا نشد.");return;}setCommanders(prev=>prev.map(c=>c.id===id?{...c,order,dig:0,frontCountry:order==="reserve"?"":front,route,positionCountry:order==="reserve"?"":order==="defend"?front:player}:c));setTradeMessage(order==="reserve"?"نیروها در احتیاط قرار گرفتند.":order==="defend"?"دستور دفاع صادر شد.":"مسیر پیشروی ثبت شد؛ یگان‌ها از فردای بازی حرکت می‌کنند.");};
  const declareWar=()=>{
    if(aiOccupiedBy[selected]){setTradeMessage("کشور اشغال شده است. کشور اشغالگر را انتخاب کنید.");return;}
    if(selected===player){setTradeMessage("ابتدا کشور هدف را روی نقشه انتخاب کنید.");return;}
    if(conqueredCountries.includes(selected)){setTradeMessage("این کشور قبلاً تحت کنترل شماست.");return;}
    const key=[player,selected].sort().join("|");
    const deals=diplomaticDeals[key]??[];
    if(deals.includes("peace")||deals.includes("alliance")){setTradeMessage("ابتدا باید وضعیت پیمان صلح یا اتحاد را حل کنید.");return;}
    if(atWarWith.includes(selected)){setTradeMessage("با این کشور در حال جنگ هستید.");return;}
    if(treasury<100){setTradeMessage("برای اعلام جنگ حداقل ۱۰۰ خزانه لازم است.");return;}
    setTreasury(v=>v-100);
    setFronts(prev=>({...prev,[selected]:freshFront()}));
    setAtWarWith(prev=>[...prev,selected]);
    setAiByCountry(prev=>({...prev,[selected]:prev[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))}));
    setTradeMessage("اعلام جنگ ثبت شد. هوش مصنوعی "+shownName(selected)+" بسیج شده و در حال آماده‌سازی دفاع و ضدحمله است.");
  };
  const front=fronts[selected]??freshFront();
  const opponent=aiByCountry[selected]??makeNationAI(selected,currentEconomy);
  const preview=estimate(arrivedAttackers,opponent,economyByCountry[player]??makeEconomy(player),front);
  const changeFront=(change:Partial<Front>)=>setFronts(prev=>({...prev,[selected]:{...(prev[selected]??freshFront()),...change}}));
  const launchBattle=()=>{
    if(!atWarWith.includes(selected))return;
    if(front.active){changeFront({active:false,report:"عملیات به دستور شما متوقف شد"});setTradeMessage("");return;}
    if(!preview.ground||preview.org<25){setTradeMessage("حداقل یک یگان پیاده، تانک یا مکانیزه با میانگین آمادگی ۲۵٪ لازم است.");return;}
    if(treasury<50){setTradeMessage("برای آغاز عملیات ۵۰ خزانه لازم است.");return;}
    setTreasury(v=>v-50);changeFront({active:true,report:"آغاز عملیات از روز بعد"});setTradeMessage("");
  };
  const makePeace=()=>{
    if(!atWarWith.includes(selected)){setTradeMessage("با این کشور در جنگ نیستید.");return;}
    if(treasury<150){setTradeMessage("برای پیشنهاد صلح ۱۵۰ خزانه نیاز دارید.");return;}
    setTreasury(v=>v-150);
    setAtWarWith(prev=>prev.filter(name=>name!==selected));
    setCommanders(prev=>prev.map(c=>c.frontCountry===selected?{...c,order:"reserve",frontCountry:"",route:[],positionCountry:player,dig:0}:c));
    changeFront({active:false,report:"صلح برقرار شد"});
    setTradeMessage("صلح برقرار شد و عملیات نظامی متوقف گردید.");
  };
  const signDiplomaticDeal=(deal:"trade"|"peace"|"alliance")=>{
    if(selected===player){setTradeMessage("ابتدا یک کشور دیگر را از نقشه انتخاب کنید.");return;}
    if(atWarWith.includes(selected)){setTradeMessage("ابتدا جنگ را پایان دهید.");return;}
    const cost=deal==="trade"?120:deal==="peace"?180:300;
    const key=[player,selected].sort().join("|");
    const existing=diplomaticDeals[key]??[];
    if(existing.includes(deal)){setTradeMessage("این توافق از قبل برقرار است.");return;}
    if(deal==="alliance"&&!existing.includes("peace")){setTradeMessage("برای تشکیل اتحاد، ابتدا پیمان عدم تجاوز امضا کنید.");return;}
    if(treasury<cost){setTradeMessage("خزانه برای امضای این توافق کافی نیست.");return;}
    setTreasury(v=>v-cost);
    setDiplomaticDeals(prev=>({...prev,[key]:[...(prev[key]??[]),deal]}));
    setTradeMessage(deal==="trade"?"توافق تجاری امضا شد؛ روزانه ۵ خزانه درآمد بیشتر خواهید داشت.":deal==="peace"?"پیمان عدم تجاوز با موفقیت امضا شد.":"اتحاد نظامی تشکیل شد؛ روزانه ۳ خزانه و ۲ نیروی انسانی بیشتر دریافت می‌کنید.");
  };
  const trade=(side:"buy"|"sell")=>{
    const amount=Math.floor(Number(tradeAmount));
    const price=marketPrices[tradeResource];
    if(!Number.isFinite(amount)||amount<1){setTradeMessage("مقدار معتبر و بزرگ‌تر از صفر وارد کنید.");return;}
    const total=amount*price;
    const e=economyByCountry[player]??makeEconomy(player);
    if(side==="buy"&&treasury<total){setTradeMessage("خزانه برای این خرید کافی نیست.");return;}
    if(side==="sell"&&e[tradeResource]<amount){setTradeMessage("موجودی کشور برای فروش کافی نیست.");return;}
    setEconomyByCountry(prev=>{const current=prev[player]??makeEconomy(player);return {...prev,[player]:{...current,[tradeResource]:current[tradeResource]+(side==="buy"?amount:-amount)}};});
    setTreasury(v=>v+(side==="sell"?total:-total));
    setTradeMessage(side==="buy"?`${formatNumber(amount)} واحد ${resourceNames[tradeResource]} خریداری شد.`:`${formatNumber(amount)} واحد ${resourceNames[tradeResource]} فروخته شد.`);
  };
  const countryTrade=(side:"buy"|"sell")=>{
    const amount=Math.floor(Number(tradeAmount));
    const partner=selected;
    const agreementKey=[player,partner].sort().join("|");
    const hasAgreement=(diplomaticDeals[agreementKey]??[]).includes("trade");
    if(partner===player||atWarWith.includes(partner)||conqueredCountries.includes(partner)){setTradeMessage("برای تجارت، یک کشور مستقل و غیرمتخاصم را روی نقشه انتخاب کنید.");return;}
    if(!hasAgreement){setTradeMessage("ابتدا در بخش دیپلماسی با "+shownName(partner)+" توافق تجاری امضا کنید.");return;}
    if(!Number.isFinite(amount)||amount<1||amount>1000000){setTradeMessage("مقدار معامله باید بین ۱ تا ۱٬۰۰۰٬۰۰۰ واحد باشد.");return;}
    const own=economyByCountry[player]??makeEconomy(player);
    const foreign=economyByCountry[partner]??makeEconomy(partner);
    const seller=side==="buy"?foreign:own;
    if(seller[tradeResource]<amount){setTradeMessage("موجودی "+(side==="buy"?shownName(partner):shownName(player))+" برای این معامله کافی نیست.");return;}
    const total=amount*marketPrices[tradeResource];
    if(side==="buy"&&treasury<total){setTradeMessage("خزانه برای واردات این محموله کافی نیست.");return;}
    setEconomyByCountry(prev=>{
      const from=prev[side==="buy"?partner:player]??(side==="buy"?foreign:own);
      const to=prev[side==="buy"?player:partner]??(side==="buy"?own:foreign);
      return {...prev,[side==="buy"?partner:player]:{...from,[tradeResource]:from[tradeResource]-amount},[side==="buy"?player:partner]:{...to,[tradeResource]:to[tradeResource]+amount}};
    });
    setTreasury(value=>Math.max(0,value+(side==="sell"?total:-total)));
    setTradeMessage(side==="buy"?"واردات "+formatNumber(amount)+" واحد "+resourceNames[tradeResource]+" از "+shownName(partner)+" انجام شد؛ هزینه "+formatNumber(total)+" خزانه.":"صادرات "+formatNumber(amount)+" واحد "+resourceNames[tradeResource]+" به "+shownName(partner)+" انجام شد؛ درآمد "+formatNumber(total)+" خزانه.");
  };

  const clock=<div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginBlock:8}}>
    <b>روز {day}</b>
    {[0,1,6,20].map(x=><button key={x} aria-pressed={speed===x} style={{background:speed===x?"#e7bf73":"#223343",color:speed===x?"#132130":"white",borderRadius:6,padding:"6px 10px",border:0,cursor:"pointer"}} onClick={()=>setSpeed(x)}>{x?x+"×":"توقف"}</button>)}
    <button style={{borderRadius:6,padding:6,cursor:"pointer"}} onClick={()=>tick.current()}>روز بعد</button>
  </div>;
  return <main className="world-shell" dir="rtl">
    <header className="world-topbar">
      <a className="world-logo" href="/">♛ <span>KINGDOMS OF WAR</span></a>
      <div className="world-era"><span className="live-dot"/> فرماندهی جهانی <b>روز {day}</b></div>
      <div className="world-top-stats"><span>◈ خزانه <b>{treasury.toLocaleString("fa-IR")}</b></span><span>▦ کارخانه <b>{factories.toLocaleString("fa-IR")}</b></span><span>♜ ارتش <b>{army.toLocaleString("fa-IR")}</b></span></div>
      <button className="world-fullscreen" onClick={makeFull}>⛶ <span>{fullscreen?"خروج از تمام‌صفحه":"تمام‌صفحه"}</span></button>
    </header>
    <nav className="world-commandbar">
      {menu.map(m=><button key={m.id} className={tab===m.id?"chosen":""} onClick={()=>setTab(m.id)}><span>{m.icon}</span>{m.label}</button>)}
      <div className="world-player"><label>کشور من</label><select disabled={atWarWith.length>0} value={player} onChange={e=>{setPlayer(e.target.value);setSelected(e.target.value);}}>{countries.map(c=><option key={c.id} value={c.name}>{shownName(c.name)}</option>)}</select></div>
    </nav>
    <section className="world-main">
      <aside className="world-country-panel">
        <div className="world-panel-title"><div><small>WORLD ATLAS · 50M</small><h2>کشورهای جهان</h2></div><b>{countries.length.toLocaleString("fa-IR")}</b></div>
        <input className="world-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجوی کشور..." />
        <div className="world-country-list">{filtered.map(c=><button key={c.id} className={selected===c.name?"active":""} onClick={()=>chooseCountry(c.name)}><span>{shownName(c.name)}</span><small>{c.name}</small></button>)}</div>
        <div className="world-source">مرزهای جغرافیایی: Natural Earth · World Atlas</div>
      </aside>
      <section className="world-map-area">
        <div className="world-map-heading"><div><small>GLOBAL STRATEGY MAP</small><h1>نقشه سیاسی جهان</h1></div><div className="world-map-tools"><select aria-label="فیلتر قاره" className="world-continent-filter" value={continent} onChange={e=>setContinent(e.target.value)}><option>همه قاره‌ها</option><option>آسیا</option><option>اروپا</option><option>آفریقا</option><option>آمریکای شمالی</option><option>آمریکای جنوبی</option><option>اقیانوسیه</option></select><span>🌐 نمای سراسری</span></div></div>
        <div className="world-map-frame" onWheel={handleMapWheel} onPointerDown={startMapDrag} onPointerMove={moveMapDrag} onPointerUp={stopMapDrag} onPointerCancel={stopMapDrag}>
          {countries.length>0?<svg className={"world-map-svg "+(tacticalCommander?"world-map-tactical":"")} viewBox={mapViewBox} role="img" aria-label="نقشه واقعی مرز کشورهای جهان" onPointerDown={beginTacticalOrder} onPointerMove={moveTacticalOrder} onPointerUp={finishTacticalOrder} onPointerCancel={()=>{setIsDrawingOrder(false);setTacticalDraft([]);}}>
            <defs><pattern id="world-grid" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M60 0H0V60" fill="none" stroke="#8ab2a1" strokeOpacity=".13" strokeWidth="1"/></pattern><filter id="country-glow"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
            <defs>
              <linearGradient id="world-ocean" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#173e4b"/><stop offset=".55" stopColor="#0c2937"/><stop offset="1" stopColor="#081b2b"/></linearGradient>
              <linearGradient id="land-relief" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#78916a"/><stop offset="1" stopColor="#354e43"/></linearGradient>
              <pattern id="terrain-grass" width="34" height="28" patternUnits="userSpaceOnUse"><path d="M4 22l4-8 3 8m8 0 3-10 4 10" stroke="#b2c58a" strokeOpacity=".23" fill="none" strokeWidth="1.4"/></pattern>
              <pattern id="terrain-desert" width="42" height="24" patternUnits="userSpaceOnUse"><path d="M0 17q10-8 21 0t21 0M5 6q8-5 16 0" stroke="#e4c27b" strokeOpacity=".42" fill="none" strokeWidth="1.2"/></pattern>
              <pattern id="terrain-forest" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M8 22l6-13 6 13zM19 27l5-11 5 11z" fill="#183b30" fillOpacity=".5" stroke="#9cb17a" strokeOpacity=".2"/></pattern>
              <filter id="terrain-soft"><feGaussianBlur stdDeviation="1.1"/></filter>
            </defs>
            <rect width="1200" height="600" fill="url(#world-ocean)"/><rect width="1200" height="600" fill="url(#world-grid)"/>
            <g fill="none" stroke="#83a5a1" strokeOpacity=".12" strokeWidth="1">{Array.from({length:11},(_,i)=><path key={"lat"+i} d={"M0 "+(i*60)+"H1200"}/>)}{Array.from({length:21},(_,i)=><path key={"lon"+i} d={"M"+(i*60)+" 0V600"}/>)}</g>
            <g className="world-landmass">{mapCountries.map(c=><path key={c.id} d={c.path} fill={c.name===player?"#b78d4b":c.name===selected?"#d6c18b":"url(#land-relief)"} fillOpacity={c.name===selected?1:.96} stroke={c.name===selected?"#fff0b4":"#c0c6a0"} strokeWidth={c.name===selected?2:.9} vectorEffect="non-scaling-stroke" className="world-country-shape" onClick={()=>{if(!moved.current)chooseCountry(c.name);}}><title>{shownName(c.name)} · {c.name}</title></path>)}</g>
            <g className="world-terrain" pointerEvents="none">
              <path d="M120 105q70-45 130 2t110 8q-30 55-100 44t-140-54M515 105q90-38 170 10t100 55q-80 22-140-12t-130-53M760 360q80-35 160 8t110 55q-95 30-170-5t-100-58" fill="url(#terrain-forest)" opacity=".65"/>
              <path d="M425 205q55-42 115-6t70 65q-65 34-125 3t-60-62M750 275q85-38 150 10t70 72q-80 25-145-10t-75-72M925 405q60-28 115 5t55 54q-65 20-115-5t-55-54" fill="url(#terrain-desert)" opacity=".72"/>
              <g className="world-clouds" fill="#e5eee9" opacity=".28" filter="url(#terrain-soft)">
                {Array.from({length:9},(_,i)=>{const x=80+i*132,y=95+(i%3)*155;return <g key={"cloud"+i} className="world-cloud" style={{animationDelay:`${i*-3}s`}}><ellipse cx={x} cy={y} rx="32" ry="10"/><ellipse cx={x-13} cy={y-5} rx="17" ry="12"/><ellipse cx={x+10} cy={y-7} rx="20" ry="14"/></g>;})}
              </g>
              <g fill="#f1d49a" opacity=".5" fontSize="12" letterSpacing="2"><text x="820" y="335">ARID DESERT</text><text x="160" y="470">GRASSLANDS</text></g>
            </g>
            <g className="world-tactical-units">
              {commanders.filter(c=>commanderSize(c)>0).map(c=>{const place=countries.find(x=>x.name===(c.order==="reserve"?player:(c.positionCountry??player)))??countries.find(x=>x.name===player);if(!place)return null;const basePoint=toMapPoint(place);const stack=commanders.filter(unit=>commanderSize(unit)>0&&(countries.find(x=>x.name===(unit.order==="reserve"?player:(unit.positionCountry??player)))?.name===place.name));const stackIndex=Math.max(0,stack.findIndex(unit=>unit.id===c.id));const stackAngle=(Math.PI*2*stackIndex)/Math.max(1,stack.length);const stackRadius=stack.length>1?16:0;const x=basePoint[0]+Math.cos(stackAngle)*stackRadius;const y=basePoint[1]+Math.sin(stackAngle)*stackRadius;const dominant=(Object.keys(c.units) as UnitType[]).sort((a,b)=>c.units[b]-c.units[a])[0];const tank=dominant==="tank"||dominant==="mechanized";return <g key={"unit-"+c.id} transform={`translate(${x} ${y})`} className={"world-unit-sprite "+(c.order==="attack"?"moving":"")} role="button" tabIndex={0} aria-label={"انتخاب "+c.name} style={{pointerEvents:"all",cursor:"pointer"}} onPointerDown={e=>{e.stopPropagation();setTacticalCommander(c.id);setTab("army");setTradeMessage("فرمانده "+c.name+" انتخاب شد؛ اکنون می‌توانید مسیر مقصد را روی نقشه رسم کنید.");}} onClick={e=>{e.stopPropagation();setTacticalCommander(c.id);setTab("army");setTradeMessage("فرمانده "+c.name+" انتخاب شد؛ اکنون می‌توانید مسیر مقصد را روی نقشه رسم کنید.");}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setTacticalCommander(c.id);setTab("army");}}}>
                <circle r="13" fill="transparent" pointerEvents="all"/><g className="world-commander-soldier"><circle r="11.5" className="world-unit-halo"/><path className="commander-backpack" d="M-8 -1Q-13 0 -12 8L-7 10L-5 3Z"/><path className="commander-uniform" d="M-6 -1Q-8 1 -9 7L-5 9L0 7L5 9L9 7L7 0L3 -3L-3 -3Z"/><path className="commander-head" d="M-4 -5Q-5 -11 0 -12Q5 -11 4 -5L3 -1L-3 -1Z"/><path className="commander-helmet" d="M-6 -7Q-5 -15 0 -15Q6 -15 7 -7L5 -5L-5 -5Z"/><path className="commander-helmet-rim" d="M-7 -6L7 -6"/><path className="commander-rifle" d="M2 -1L12 -7L14 -6L5 1L3 5L1 4L2 -1Z"/><path className="commander-rifle-detail" d="M10 -6L15 -9M5 0L8 4"/></g><text y={27+stackIndex*9} textAnchor="middle" className="world-unit-label">{c.name} · {commanderSize(c)}</text>
              </g>;})}
              {isDrawingOrder&&tacticalDraft.length>1&&<polyline points={tacticalDraft.map(p=>p.join(",")).join(" ")} className="world-tactical-draft"/>}
            </g>
            <g className="world-frontlines">
              {commanders.filter(c=>c.order!=="reserve"&&c.frontCountry).map(c=>{
                const origin=countries.find(x=>x.name===player);
                const target=countries.find(x=>x.name===c.frontCountry);
                if(!origin||!target)return null;
                const attacking=c.order==="attack";
                const routeCountries=(c.route??[]).map(name=>countries.find(x=>x.name===name)).filter((x):x is Country=>!!x);
                const routePoints=attacking&&routeCountries.length>1?routeCountries.map(toMapPoint):[toMapPoint(origin),toMapPoint(target)];
                const markerCountry=countries.find(x=>x.name===(attacking?(c.positionCountry??player):c.frontCountry))??target;
                const [mx,my]=toMapPoint(markerCountry);
                const sameMarkerCommanders=commanders.filter(unit=>unit.order!=="reserve"&&unit.frontCountry&&(countries.find(x=>x.name===(unit.order==="attack"?(unit.positionCountry??player):unit.frontCountry))?.name===markerCountry.name));
                const markerLabelIndex=Math.max(0,sameMarkerCommanders.findIndex(unit=>unit.id===c.id));
                const markerLabelOffset=(markerLabelIndex-(sameMarkerCommanders.length-1)/2)*13;
                const routePath=routePoints.map(([x,y],i)=>(i?"L ":"M ")+x+" "+y).join(" ");
                const diamondSize=attacking?3.5:5;
                return <g key={"front-"+c.id}>
                  <path d={routePath} className={attacking?"world-frontline-attack":"world-frontline-defend"}/>
                  <path d={`M ${mx} ${my-diamondSize} L ${mx+diamondSize} ${my} L ${mx} ${my+diamondSize} L ${mx-diamondSize} ${my} Z`} className={attacking?"world-commander-marker attacking":"world-commander-marker"}/>
                  <text x={mx+5} y={my+2} textAnchor="start" className="world-commander-marker-text">{commanderSize(c)}</text>
                  <text x={mx+8} y={my-9+markerLabelOffset} textAnchor="start" className="world-frontline-label">{c.name} · {shownName(markerCountry.name)}</text>
                </g>;
              })}
            </g>
            <g fill="#d5c69c" fontSize="13" opacity=".58" letterSpacing="3"><text x="130" y="300">PACIFIC OCEAN</text><text x="535" y="530">INDIAN OCEAN</text><text x="880" y="300">PACIFIC OCEAN</text></g>
          </svg>:<div className="world-loading">{loadError||"در حال دریافت نقشه دقیق کشورهای جهان..."}</div>}
          <div className="world-map-controls"><button onClick={()=>zoomBy(.25)} aria-label="بزرگ‌نمایی">＋</button><button onClick={()=>zoomBy(-.25)} aria-label="کوچک‌نمایی">−</button><button onClick={()=>{setZoom(1);setPan({x:0,y:0});}} aria-label="بازنشانی نقشه">↺</button><small>{Math.round(zoom*100)}٪</small></div><div className="world-map-compass">N<br/>▲</div>
          <div className="world-map-scale">WORLD MAP · EQUIRECTANGULAR</div>
        </div>
        <div className="world-map-footer"><span><i className="player-color"/> کشور تحت فرمان شما</span><span><i className="selected-color"/> کشور انتخاب‌شده</span><span>برای انتخاب کشور روی نقشه کلیک کنید</span></div>
      </section>
      <aside className="world-detail-panel">
        <small>COUNTRY INTELLIGENCE</small>
        <div className="world-country-emblem">{currentInfo?.flag?<img src={currentInfo.flag} alt={"پرچم "+shownName(selected)} referrerPolicy="no-referrer"/>:<span>{currentInfo?.cca2?String.fromCodePoint(...currentInfo.cca2.toUpperCase().split("").map(c=>127397+c.charCodeAt(0))):"♜"}</span>}</div>
        <h2>{current?shownName(current.name):shownName(selected)}</h2>
        <p className="world-country-en">{selected}</p>
        <div className="world-detail-rule"/>
        <div className="world-detail-row"><span>وضعیت</span><b>{selected===player?"کشور تحت فرمان شما":"کشور مستقل"}</b></div>
        <div className="world-detail-row"><span>پایتخت</span><b>{currentInfo?.capital??"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>جمعیت</span><b>{currentInfo?formatNumber(currentInfo.population):"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>مساحت (km²)</span><b>{currentInfo?formatNumber(currentInfo.area):"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>قاره</span><b>{currentInfo?.region??(current?continentOf(current):"—")}</b></div>
        <div className="world-detail-row"><span>منطقه جغرافیایی</span><b>{currentInfo?.subregion??"—"}</b></div>
        <div className="world-economy-box"><div className="world-economy-title"><span>اقتصاد و منابع بازی</span><small>موجودی · تولید روزانه</small></div>{([["نفت","oil","oilRate"],["فولاد","steel","steelRate"],["زغال‌سنگ","coal","coalRate"],["آلومینیوم","aluminum","aluminumRate"],["نیروی انسانی","manpower","manpowerRate"]] as const).map(([label,key,rate])=><div className="world-economy-row" key={key}><span>{label}</span><b>{formatNumber(currentEconomy[key])}</b><small>+{formatNumber(currentEconomy[rate])}/روز</small></div>)}<div className="world-economy-industry"><span>ظرفیت صنعتی</span><b>{formatNumber(currentEconomy.industry)}</b></div></div>
        <button disabled={atWarWith.length>0} className="world-select-country" onClick={()=>{setPlayer(selected);setTab("map");}}>♛ انتخاب به‌عنوان کشور من</button>
        <p className="world-detail-hint">کشور دلخواه را از فهرست یا مستقیماً روی نقشه انتخاب کنید.</p>
      </aside>
    </section>
    {tab!=="map"&&<section className="world-action-drawer"><div><small>فرماندهی کشور · {shownName(player)}</small><h2>{menu.find(m=>m.id===tab)?.label}</h2><p>{tab==="build"?"زیرساخت و کارخانه‌های کشور را توسعه دهید.":tab==="army"?"نیروهای زمینی و یگان‌های کشور را سازمان‌دهی کنید.":tab==="war"?"وضعیت جنگ و عملیات نظامی کشور را مدیریت کنید.":tab==="economy"?"خزانه، تولید و منابع ملی را مدیریت کنید.":tab==="provinces"?"اقتصاد محلی، امنیت و مالیات استان‌های کشور را مدیریت کنید.":"روابط خارجی و توافق‌های بین کشورها را بررسی کنید."}</p></div>{tab==="provinces"?<div className="world-war-card"><div className="world-market-head"><b>وزارت کشور و اداره استان‌ها</b><small>تقسیم‌بندی اداری بازی · درآمد روزانه استان‌ها</small></div><p className="world-market-note">هر کشور در این نسخه به پنج ناحیه اداریِ قابل مدیریت تقسیم شده است؛ این نواحی استان‌های واقعی یا مرزهای تاریخی نیستند. سرمایه‌گذاری‌ها برای هر کشور جداگانه ذخیره می‌شوند.</p><div className="world-war-stats"><div><span>استان‌ها</span><b>۵</b></div><div><span>درآمد روزانه استانی</span><b>+{formatNumber([0,1,2,3,4].reduce((sum,i)=>{const p=provinceManagement[player+"::"+i]??{development:0,security:0,tax:0};return sum+p.development*2+p.tax;},0))}</b></div><div><span>هزینه امنیت و توسعه</span><b>از خزانه</b></div></div><div className="world-commanders-list">{["مرکز و پایتخت","شمال","جنوب","شرق","غرب"].map((name,i)=>{const p=provinceManagement[player+"::"+i]??{development:0,security:0,tax:0};return <article className="world-commander-card" key={i}><div className="world-commander-title"><b>استان {name}</b><span>درآمد روزانه +{p.development*2+p.tax}</span></div><div className="world-detail-row"><span>توسعه اقتصادی</span><b>سطح {p.development}/۲۰</b></div><div className="world-detail-row"><span>امنیت و خدمات عمومی</span><b>سطح {p.security}/۲۰</b></div><div className="world-detail-row"><span>ظرفیت مالیاتی</span><b>سطح {p.tax}/۲۰</b></div><div className="world-detail-row"><span>ناآرامی داخلی</span><b>{formatNumber(domesticUnrest[player+"::"+i]??0)}٪ · ثبات {100-(domesticUnrest[player+"::"+i]??0)}٪</b></div><div className="world-commander-orders"><button disabled={treasury<180||p.development>=20} onClick={()=>manageProvince(i,"development")}>توسعه اقتصادی · ۱۸۰</button><button disabled={treasury<120||p.security>=20} onClick={()=>manageProvince(i,"security")}>افزایش امنیت · ۱۲۰</button><button disabled={treasury<100||p.tax>=20} onClick={()=>manageProvince(i,"tax")}>اصلاح مالیات · ۱۰۰</button></div><small>توسعه اقتصادی: +۲ خزانه در روز برای هر سطح. مالیات: +۱ خزانه در روز برای هر سطح. اگر مالیات از امنیت بالاتر باشد ناآرامی روزانه افزایش می‌یابد؛ امنیت بالاتر ناآرامی را کاهش می‌دهد. رسیدن ناآرامی به ۱۰۰٪ باعث شورش و خسارت ۱۰۰ خزانه می‌شود.</small></article>;})}</div>{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}</div>:tab==="economy"?<div className="world-market-card"><div className="world-market-head"><b>بازار جهانی منابع</b><small>قیمت‌ها به واحد پول بازی</small></div><div className="world-market-prices">{(Object.keys(marketPrices) as Array<keyof typeof marketPrices>).map(key=><div key={key}><span>{resourceNames[key]}</span><b>{formatNumber(marketPrices[key])}</b><small>قیمت هر واحد</small></div>)}</div><label className="world-market-label">منبع مورد معامله</label><select value={tradeResource} onChange={e=>{setTradeResource(e.target.value as typeof tradeResource);setTradeMessage("");}}>{(Object.keys(resourceNames) as Array<keyof typeof resourceNames>).map(key=><option key={key} value={key}>{resourceNames[key]}</option>)}</select><label className="world-market-label">مقدار</label><input type="number" min="1" step="1" value={tradeAmount} onChange={e=>setTradeAmount(e.target.value)}/><div className="world-market-total">ارزش معامله: <b>{formatNumber(Math.max(0,Math.floor(Number(tradeAmount)||0))*marketPrices[tradeResource])} خزانه</b></div><div className="world-market-actions"><button onClick={()=>trade("buy")}>خرید منابع</button><button onClick={()=>trade("sell")}>فروش منابع</button><button className="world-market-upgrade" onClick={action}>توسعه استخراج · ۱۲۰</button></div>{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}<section className="world-bilateral-trade"><div className="world-market-head"><b>تجارت مستقیم بین کشورها</b><small>واردات و صادرات بر پایه توافق دیپلماتیک</small></div><div className="world-diplomacy-status"><span>کشور شما</span><b>{shownName(player)}</b><span>شریک تجاری انتخاب‌شده روی نقشه</span><b>{selected===player?"انتخاب نشده":shownName(selected)}</b></div>{selected===player?<p className="world-market-note">برای انتخاب شریک تجاری، کشور موردنظر را روی نقشه انتخاب کنید و دوباره به اقتصاد بازگردید.</p>:<><div className="world-bilateral-stock"><div><span>موجودی شما</span><b>{formatNumber((economyByCountry[player]??makeEconomy(player))[tradeResource])}</b></div><div><span>موجودی شریک</span><b>{formatNumber((economyByCountry[selected]??makeEconomy(selected))[tradeResource])}</b></div><div><span>وضعیت توافق</span><b>{(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")?"فعال":"امضا نشده"}</b></div></div><p className="world-market-note">{(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")?"توافق تجاری فعال است؛ ذخایر هر دو کشور پس از معامله به‌روزرسانی می‌شود.":"برای فعال‌سازی خریدوفروش مستقیم، ابتدا از بخش دیپلماسی توافق تجاری امضا کنید."}</p><div className="world-market-actions"><button disabled={!(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")||atWarWith.includes(selected)||conqueredCountries.includes(selected)} onClick={()=>countryTrade("buy")}>واردات از {shownName(selected)}</button><button disabled={!(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")||atWarWith.includes(selected)||conqueredCountries.includes(selected)} onClick={()=>countryTrade("sell")}>صادرات به {shownName(selected)}</button></div></>}</section><small className="world-market-note">موجودی معامله بر اساس منابع کشور تحت فرمان شما محاسبه می‌شود: {shownName(player)}.</small></div>:tab==="build"?<div className="world-build-grid"><div className="world-build-card"><span>▦</span><b>کارخانه صنعتی</b><strong>{factories.toLocaleString("fa-IR")}</strong><small>درآمد روزانه +۲ خزانه</small><button onClick={()=>buildStructure("factory")}>ساخت · ۱۰۰ خزانه</button></div><div className="world-build-card"><span>ϟ</span><b>نیروگاه برق</b><strong>{powerPlants.toLocaleString("fa-IR")}</strong><small>درآمد روزانه +۳ خزانه</small><button onClick={()=>buildStructure("power")}>ساخت · ۱۵۰ خزانه</button></div><div className="world-build-card"><span>♧</span><b>مزرعه کشاورزی</b><strong>{farms.toLocaleString("fa-IR")}</strong><small>درآمد +۱ خزانه و +۲ نیروی انسانی در روز</small><button onClick={()=>buildStructure("farm")}>ساخت · ۹۰ خزانه</button></div>{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}</div>:tab==="diplomacy"?<div className="world-diplomacy-card"><div className="world-market-head"><b>میز مذاکرات بین‌المللی</b><small>کشور هدف: {shownName(selected)}</small></div>{selected===player?<p className="world-market-message">برای آغاز مذاکره، یک کشور دیگر را روی نقشه انتخاب کنید.</p>:<><div className="world-diplomacy-status"><span>کشور مذاکره‌کننده</span><b>{shownName(player)}</b><span>طرف مذاکره</span><b>{shownName(selected)}</b></div><div className="world-diplomacy-deals"><div><b>توافق تجاری</b><small>هزینه امضا: ۱۲۰ خزانه · ایجاد رابطه اقتصادی</small><button disabled={(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")} onClick={()=>signDiplomaticDeal("trade")}>{(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("trade")?"توافق برقرار است":"امضای توافق تجاری"}</button></div><div><b>پیمان عدم تجاوز</b><small>هزینه امضا: ۱۸۰ خزانه · کاهش تنش دیپلماتیک</small><button disabled={(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("peace")} onClick={()=>signDiplomaticDeal("peace")}>{(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("peace")?"پیمان برقرار است":"امضای پیمان"}</button></div><div><b>اتحاد نظامی</b><small>هزینه: ۳۰۰ خزانه · نیازمند پیمان عدم تجاوز · پاداش روزانه منابع</small><button disabled={(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("alliance")||!(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("peace")} onClick={()=>signDiplomaticDeal("alliance")}>{(diplomaticDeals[[player,selected].sort().join("|")]??[]).includes("alliance")?"اتحاد برقرار است":"پیشنهاد اتحاد"}</button></div></div></>}{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}</div>:tab==="territories"?<div className="world-war-card"><div className="world-market-head"><b>فرمانداری سرزمین‌های تحت کنترل</b><small>درآمد، ثبات و سیاست اداره</small></div>{conqueredCountries.length===0?<p className="world-market-message">هنوز سرزمینی تصرف نکرده‌اید. پس از پیروزی در جنگ، سرزمین‌ها در این بخش نمایش داده می‌شوند.</p>:<div className="world-commanders-list">{conqueredCountries.map(name=>{const e=economyByCountry[name]??makeEconomy(name);const policy=occupationPolicies[name]??"autonomy";const unrest=unrestByCountry[name]??20;const income=policy==="extract"?8+e.industry:policy==="integrate"?4+Math.round(e.industry*.6):2+Math.round(e.industry*.35);return <article className="world-commander-card" key={name}><div className="world-commander-title"><b>{shownName(name)}</b><span>ثبات {formatNumber(100-unrest)}٪</span></div><div className="world-detail-row"><span>درآمد روزانه سرزمین</span><b>+{formatNumber(income)} خزانه</b></div><div className="world-detail-row"><span>ظرفیت صنعتی</span><b>{formatNumber(e.industry)}</b></div><div className="world-detail-row"><span>شهرها</span><b>{formatNumber((territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0}).cities)}</b></div><div className="world-detail-row"><span>مناطق صنعتی</span><b>{formatNumber((territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0}).industrialZones)}</b></div><div className="world-detail-row"><span>سطح زیرساخت</span><b>{formatNumber((territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0}).infrastructure)}</b></div><div className="world-detail-row"><span>ناآرامی</span><b>{formatNumber(unrest)}٪</b></div><div className="world-commander-orders"><button onClick={()=>developTerritory(name,"city")} disabled={treasury<250}>ساخت شهر · ۲۵۰</button><button onClick={()=>developTerritory(name,"industry")} disabled={treasury<400}>منطقه صنعتی · ۴۰۰</button><button onClick={()=>developTerritory(name,"infrastructure")} disabled={treasury<220}>زیرساخت · ۲۲۰</button></div><div className="world-commander-orders"><button className={policy==="integrate"?"active":""} onClick={()=>setOccupationPolicies(prev=>({...prev,[name]:"integrate"}))}>ادغام در کشور</button><button className={policy==="autonomy"?"active":""} onClick={()=>setOccupationPolicies(prev=>({...prev,[name]:"autonomy"}))}>خودمختاری</button><button className={policy==="extract"?"active":""} onClick={()=>setOccupationPolicies(prev=>({...prev,[name]:"extract"}))}>استخراج حداکثری</button></div><small>{policy==="integrate"?"ادغام: درآمد متعادل و کاهش آرام ناآرامی.":policy==="autonomy"?"خودمختاری: درآمد کمتر، اما کاهش سریع‌تر ناآرامی.":"استخراج حداکثری: درآمد بالا، اما ناآرامی به‌سرعت افزایش می‌یابد."}</small></article>;})}</div>}<div className="world-war-stats"><div><span>تعداد سرزمین‌ها</span><b>{conqueredCountries.length}</b></div><div><span>درآمد روزانه اشغال</span><b>+{formatNumber(conqueredCountries.reduce((sum,name)=>{const e=economyByCountry[name]??makeEconomy(name);const p=occupationPolicies[name]??"autonomy";const d=territoryDevelopment[name]??{cities:1,industrialZones:0,infrastructure:0};return sum+(p==="extract"?8+e.industry:p==="integrate"?4+Math.round(e.industry*.6):2+Math.round(e.industry*.35))+d.cities*2+d.industrialZones*5+d.infrastructure*2;},0))}</b></div></div>{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}</div>:tab==="war"?<div className="world-war-card"><div className="world-market-head"><b>مرکز فرماندهی جنگ</b><small>کشور هدف: {shownName(selected)}</small></div>{clock}<div className="world-war-stats"><div><span>قدرت ارتش شما</span><b>{formatNumber(strength(combine(commanders),opponent.units))}</b></div><div><span>کشورهای در حال جنگ</span><b>{formatNumber(atWarWith.length)}</b></div><div><span>سرزمین‌های تصرف‌شده</span><b>{formatNumber(conqueredCountries.length)}</b></div><div><span>جنگ‌های بین هوش مصنوعی</span><b>{formatNumber(Object.values(aiWars).reduce((sum,list)=>sum+list.length,0)/2)}</b></div><div><span>سرزمین‌های تحت کنترل AI</span><b>{formatNumber(Object.keys(aiOccupiedBy).length)}</b></div></div>{selected===player?<p className="world-market-message">یک کشور دیگر را از نقشه انتخاب کنید.</p>:<><div className="world-war-target"><span>وضعیت کشور هدف</span><b>{conqueredCountries.includes(selected)?"تحت کنترل شما":aiOccupiedBy[selected]?"تحت کنترل "+shownName(aiOccupiedBy[selected]):atWarWith.includes(selected)?"در حال جنگ":(aiWars[selected]??[]).length?"درگیر جنگ با "+(aiWars[selected]??[]).map(shownName).join("، "):"مستقل"}</b><small>قدرت دفاعی تخمینی: {formatNumber(18+((economyByCountry[selected]??makeEconomy(selected)).industry*3)+((economyByCountry[selected]??makeEconomy(selected)).manpowerRate*2)+nationAIPower(aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected)))*.72+(aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))).fortification*7)}</small><div className="world-detail-row"><span>هوش مصنوعی نظامی</span><b>{(aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))).doctrine==="defensive"?"دفاع‌محور":(aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))).doctrine==="offensive"?"تهاجمی":"متعادل"}</b></div><div className="world-detail-row"><span>قدرت ارتش مستقل</span><b>{formatNumber(nationAIPower(aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))))}</b></div><div className="world-detail-row"><span>استحکامات / روحیه</span><b>{formatNumber((aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))).fortification)} / {formatNumber((aiByCountry[selected]??makeNationAI(selected,economyByCountry[selected]??makeEconomy(selected))).morale)}٪</b></div></div>{atWarWith.includes(selected)&&<section style={{background:"#10232d",color:"#e5edf1",border:"1px solid #37535e",borderRadius:12,padding:14,display:"grid",gap:9,fontSize:13,lineHeight:1.9}}>
  <strong style={{color:"#f0c779"}}>جبههٔ {shownName(selected)} · روز {front.days} · {front.active?"در حال پیشروی":"توقف عملیات"}</strong>
  <div>کنترل سرزمین {front.progress}٪</div>
  <div style={{background:"#563e41",height:8,borderRadius:6,overflow:"hidden"}}><div style={{width:front.progress+"%",height:"100%",background:"#63d1b2"}}/></div>
  <div>قدرت حمله {Math.round(preview.attack)} · دفاع دشمن {Math.round(preview.defense)}</div>
  <div>آمادگی {clamp(preview.org)}٪ · تدارکات {clamp(preview.supply*100)}٪ · نیاز روزانه {preview.oil} نفت و {preview.steel} فولاد</div>
  <div>تلفات ما {front.lost} · تلفات دشمن {front.killed} یگان</div>
  <small>شناسایی دشمن · {kinds.filter(k=>opponent.units[k]).map(k=>unitCatalog[k].label+" "+opponent.units[k]).join("، ")||"بدون یگان"}</small>
  <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{(Object.keys(plans) as Plan[]).map(p=><button key={p} aria-pressed={front.plan===p} style={{flex:1,padding:8,border:0,borderRadius:6,cursor:"pointer",background:front.plan===p?"#84d9c0":"#294350",color:front.plan===p?"#10232d":"white"}} onClick={()=>changeFront({plan:p})}>{plans[p]}</button>)}</div>
  <small>{front.plan==="rush"?"قدرت بیشتر با مصرف سوخت و فرسودگی بالاتر":front.plan==="careful"?"پیشروی آهسته‌تر با تلفات و خستگی کمتر":"تعادل بین قدرت و حفظ آمادگی"}</small>
  <b>{front.report}</b>
  {!preview.ground&&<small>از بخش ارتش، فرمانده دارای نیروی زمینی را به این جبهه بفرستید و روز را جلو ببرید.</small>}
</section>}
<div className="world-war-actions">
<button disabled={atWarWith.includes(selected)||conqueredCountries.includes(selected)||!!aiOccupiedBy[selected]} onClick={declareWar}>اعلام جنگ · ۱۰۰ خزانه</button>
<button disabled={!atWarWith.includes(selected)||(!front.active&&!arrivedAttackers.length)} onClick={launchBattle}>{front.active?"توقف پیشروی":"شروع عملیات · ۵۰ خزانه"}</button>
<button className="world-war-peace" disabled={!atWarWith.includes(selected)} onClick={makePeace}>درخواست صلح · ۱۵۰ خزانه</button></div></>}{conqueredCountries.length>0&&<div className="world-war-conquests"><b>قلمروهای تصرف‌شده</b><div>{conqueredCountries.map(name=><span key={name}>{shownName(name)}</span>)}</div></div>}{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}<small className="world-market-note">سنگر دفاعی هر روز تقویت می‌شود. ضدتانک مقابل زرهی و پدافند مقابل جنگنده مؤثر است. فقط نیروهای زمینی می‌توانند سرزمین بگیرند. پیشرفت جنگ به‌صورت خودکار ذخیره می‌شود.</small></div>:<div className="world-army-center"><div className="world-market-head"><b>ستاد کل نیروهای مسلح</b><small>ظرفیت هر فرمانده: ۱۵ یگان</small></div>{clock}<div className="world-tactical-command"><b>فرمان مستقیم روی نقشه</b><small>فرمانده را انتخاب کنید، سپس مسیر حرکت را با ماوس روی نقشه بکشید تا نیرو به سمت آن جبهه حرکت کند.</small><select value={tacticalCommander} onChange={e=>setTacticalCommander(e.target.value)}><option value="">انتخاب فرمانده برای دستور نقشه</option>{commanders.filter(c=>commanderSize(c)>0).map(c=><option key={c.id} value={c.id}>{c.name} · {commanderSize(c)} یگان</option>)}</select><span>{tacticalCommander?"حالا روی نقشه از محل نیرو به سمت مقصد بکشید.":"ابتدا یک فرمانده دارای یگان انتخاب کنید."}</span></div><div className="world-army-overview"><div><span>فرماندهان</span><b>{commanders.length}</b></div><div><span>کل یگان‌ها</span><b>{commanders.reduce((s,c)=>s+commanderSize(c),0)}</b></div><div><span>یگان‌های مستقر</span><b>{commanders.filter(c=>c.order!=="reserve").reduce((s,c)=>s+commanderSize(c),0)}</b></div></div><div className="world-commander-create"><label>نام فرمانده</label><input value={commanderName} onChange={e=>setCommanderName(e.target.value)} maxLength={32}/><button onClick={createCommander} disabled={commanders.length>=12}>استخدام فرمانده · ۲۰۰ خزانه</button></div><div className="world-recruit-box"><b>تولید یگان</b><select value={unitToRecruit} onChange={e=>setUnitToRecruit(e.target.value as UnitType)}>{(Object.keys(unitCatalog) as UnitType[]).map(t=><option key={t} value={t}>{unitCatalog[t].label} · {unitCatalog[t].cost} خزانه</option>)}</select><small>نیاز منابع: {unitCatalog[unitToRecruit].manpower} نیروی انسانی · {unitCatalog[unitToRecruit].steel} فولاد · {unitCatalog[unitToRecruit].oil} نفت · {unitCatalog[unitToRecruit].aluminum} آلومینیوم</small></div>{commanders.length===0?<p className="world-market-message">فرمانده‌ای ندارید؛ ابتدا فرمانده استخدام کنید.</p>:<div className="world-commanders-list">{commanders.map(c=><article className="world-commander-card" key={c.id}><div className="world-commander-title"><b>{c.name}</b><span>{commanderSize(c)} / ۱۵</span></div><div className="world-commander-units">{(Object.keys(unitCatalog) as UnitType[]).filter(t=>c.units[t]>0).map(t=><span key={t}>{unitCatalog[t].label}: {c.units[t]}</span>)}{commanderSize(c)===0&&<small>بدون یگان</small>}</div><div className="world-commander-meter"><i style={{width:(commanderSize(c)/15*100)+"%"}}/></div><button className="world-recruit-button" disabled={commanderSize(c)>=15} onClick={()=>recruitUnit(c.id)}>ساخت یگان انتخاب‌شده</button><small>آمادگی {c.org??100}٪ · سنگر {c.dig??0} از ۵ · بازیابی روزانه در احتیاط ۱۶٪</small><label>استقرار در مرز</label><select value={c.frontCountry} onChange={e=>setCommanders(prev=>prev.map(x=>x.id===c.id?{...x,frontCountry:e.target.value,order:"reserve",positionCountry:player,route:[],dig:0}:x))}><option value="">بدون استقرار</option>{countries.filter(x=>x.name!==player&&!conqueredCountries.includes(x.name)).map(x=><option key={x.id} value={x.name}>{shownName(x.name)}</option>)}</select><div className="world-commander-orders"><button className={c.order==="reserve"?"active":""} onClick={()=>issueCommanderOrder(c.id,"reserve","")}>احتیاط</button><button className={c.order==="defend"?"active":""} disabled={!c.frontCountry} onClick={()=>issueCommanderOrder(c.id,"defend",c.frontCountry)}>دفاع</button><button className={c.order==="attack"?"active":""} disabled={!c.frontCountry||!atWarWith.includes(c.frontCountry)} onClick={()=>issueCommanderOrder(c.id,"attack",c.frontCountry)}>حمله</button></div><small>ماموریت: {c.order==="reserve"?"احتیاط":c.order==="defend"?"دفاع از مرز":"پیشروی به "+shownName(c.frontCountry)}{c.order==="attack"&&c.route?.length? " · موقعیت: "+shownName(c.positionCountry??player)+(c.positionCountry===c.frontCountry?" · رسیده به جبهه":" · "+Math.max(0,c.route.length-1-(c.route.indexOf(c.positionCountry??player)))+" مرحله تا هدف"): ""}</small></article>)}</div>}{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}<small className="world-market-note">هر یگان یک جایگاه از ۱۵ ظرفیت فرمانده را می‌گیرد. هزینه تولید از منابع کشور شما کم می‌شود.</small></div>}<button className="world-drawer-close" onClick={()=>setTab("map")}>بازگشت به نقشه ×</button></section>}
  </main>;
}

