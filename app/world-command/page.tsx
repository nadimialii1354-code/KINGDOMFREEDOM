"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AirGroup, readiness, returningFlights, type Squadron } from "./AirGroup";
import {Borders,CampaignPanel,edges,coastal,pair,type Campaign} from "./Campaign";
import {OperationsLayer} from "./Corps";
import {RailwayLayer} from "./RailwayLayer";
import {route,waterPoint,sailAt,departure} from "./seaRoutes";
import dynamic from "next/dynamic";
import type { TacticalEffect, TacticalUnit, TacticalUnitKind } from "./Tactical3DLayer";
import "./world-command.css";
import { WarAudioPanel, emitWarAudio } from "./WarAudio";
import { ShipIcon, ShipShow, MapRadio } from "./NavyView";
import { OperationsRoom, allied, banner, teamName, pointsFor, type CoalitionState } from "./OperationsRoom";

const Tactical3DLayer = dynamic(() => import("./Tactical3DLayer"), { ssr: false });
const Unit3DPreview = dynamic(() => import("./Tactical3DLayer").then(m => m.Unit3DPreview), { ssr: false });

type Arc = [number, number][];
type Country = { id: string; name: string; path: string; bounds:number[]; center: [number, number]; neighbors: string[] };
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
type Commander={voyage?:number;leg?:number;wing?:Wing;airTarget?:string;org?:number;dig?:number;id:string;name:string;units:Record<UnitType,number>;frontCountry:string;order:"reserve"|"defend"|"attack";positionCountry?:string;route?:string[]};
type NationAI={units:Record<UnitType,number>;fortification:number;morale:number;doctrine:"defensive"|"balanced"|"offensive";lastBuildDay:number};
function makeNationAI(name:string,economy:Economy):NationAI{let seed=0;for(let i=0;i<name.length;i++)seed=(seed*33+name.charCodeAt(i))>>>0;const strength=Math.max(4,Math.min(36,Math.round(economy.industry*.72+economy.manpowerRate*.45)));const units=emptyUnits();units.infantry=Math.round(strength*1.7);units.tank=Math.max(1,Math.floor(strength/4));units.artillery=Math.max(1,Math.floor(strength/6));units.antiTank=Math.floor(strength/8);units.antiAir=Math.floor(strength/9);units.mechanized=Math.floor(strength/10);units.fighter=Math.floor(strength/12);return{units,fortification:Math.max(1,Math.min(10,Math.round(economy.industry/3))),morale:68+(seed%25),doctrine:seed%3===0?"defensive":seed%3===1?"balanced":"offensive",lastBuildDay:0};}
function nationAIPower(ai:NationAI){return (Object.keys(unitCatalog) as UnitType[]).reduce((sum,t)=>sum+ai.units[t]*unitCatalog[t].power,0);}
const unitCatalog:Record<UnitType,{label:string;cost:number;manpower:number;steel:number;oil:number;aluminum:number;power:number}>={infantry:{label:"پیاده‌نظام",cost:30,manpower:100,steel:0,oil:0,aluminum:0,power:5},tank:{label:"تانک",cost:180,manpower:35,steel:20,oil:15,aluminum:0,power:24},antiTank:{label:"ضدتانک",cost:90,manpower:45,steel:12,oil:0,aluminum:0,power:12},antiAir:{label:"ضدهوایی",cost:110,manpower:40,steel:15,oil:0,aluminum:4,power:11},artillery:{label:"توپخانه",cost:130,manpower:30,steel:18,oil:0,aluminum:0,power:17},mechanized:{label:"مکانیزه",cost:160,manpower:40,steel:20,oil:10,aluminum:0,power:19},fighter:{label:"جنگنده",cost:220,manpower:25,steel:8,oil:20,aluminum:25,power:22}};
const emptyUnits=():Record<UnitType,number>=>({infantry:0,tank:0,antiTank:0,antiAir:0,artillery:0,mechanized:0,fighter:0});
const commanderSize=(c:Commander)=>Object.values(c.units).reduce((s,n)=>s+n,0);

type Plan = "careful" | "balanced" | "rush";
type Front = {fleet?:Flotilla; sectors?:number;control?:number[];aim?:number;airReport?:string; progress:number; active:boolean; plan:Plan; lost:number; killed:number; report:string; days:number };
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
type Flotilla={base:string;hp:number;enemy:number;travel:number;remaining:number;status:string;block:boolean};
type Blueprint={name:string;units:Commander["units"]};
const regions:Record<string,[string,number?,number?]>={"Zimbabwe":["Afghanistan"],"Zambia":["Afghanistan"],"Yemen":["Afghanistan",743.119,250.204],"Vietnam":["Afghanistan",955.582,230.13],"Venezuela":["Americas",376.708,264.63],"Vatican":["Afghanistan"],"Vanuatu":["Vanuatu",1161.024,359.155],"Uzbekistan":["Afghanistan"],"Uruguay":["Americas",412.684,416.356],"Micronesia":["Micronesia",1127.111,276.851],"Marshall Is.":["Marshall Is.",1171.224,276.348],"N. Mariana Is.":["N. Mariana Is.",1085.963,249.26],"U.S. Virgin Is.":["U.S. Virgin Is.",383.596,238.931],"Guam":["Guam",1082.639,254.908],"American Samoa":["American Samoa",30.936,347.588],"Puerto Rico":["Puerto Rico",379.696,238.439],"United States of America":["Americas",343.227,170.371],"S. Geo. and the Is.":["S. Geo. and the Is.",478.193,480.826],"Br. Indian Ocean Ter.":["Br. Indian Ocean Ter.",841.244,324.209],"Saint Helena":["Saint Helena",580.974,353.021],"Pitcairn Is.":["Pitcairn Is.",172.19,381.237],"Anguilla":["Anguilla",389.992,239.261],"Falkland Is.":["Falkland Is.",407.2,472.366],"Cayman Is.":["Cayman Is.",328.647,235.737],"Bermuda":["Bermuda",384.1,192.308],"British Virgin Is.":["British Virgin Is.",384.496,238.526],"Turks and Caicos Is.":["Turks and Caicos Is.",361.216,227.375],"Montserrat":["Montserrat",392.596,244.336],"Jersey":["Jersey",593.034,136.044],"Guernsey":["Guernsey",591.51,135.24],"Isle of Man":["Isle of Man",585.294,119.384],"United Kingdom":["Ireland",601.41,128.446],"United Arab Emirates":["Afghanistan",781.424,218.429],"Ukraine":["Afghanistan",705.859,142.623],"Uganda":["Afghanistan"],"Turkmenistan":["Afghanistan"],"Turkey":["Afghanistan",706.951,161.366],"Tunisia":["Afghanistan",634.314,177.396],"Trinidad and Tobago":["Trinidad and Tobago",394.864,264.45],"Tonga":["Tonga",15.996,370.52],"Togo":["Afghanistan",603.954,279.704],"Timor-Leste":["Indies",1017.934,328.584],"Thailand":["Afghanistan",935.337,254.775],"Tanzania":["Afghanistan",729.343,320.234],"Tajikistan":["Afghanistan"],"Taiwan":["Taiwan",1004.554,216.137],"Syria":["Afghanistan",719.923,184.571],"Switzerland":["Afghanistan"],"Sweden":["Afghanistan",660.439,102.279],"eSwatini":["Afghanistan"],"Suriname":["Americas",416.176,280.022],"S. Sudan":["Afghanistan"],"Sudan":["Afghanistan",724.903,237.265],"Sri Lanka":["Sri Lanka",866.193,277.233],"Spain":["Afghanistan",589.854,155.429],"South Korea":["Afghanistan",1022.326,175.295],"South Africa":["Afghanistan",705.931,396.456],"Somalia":["Afghanistan",749.731,293.968],"Somaliland":["Afghanistan",746.179,264.051],"Solomon Is.":["Solomon Is.",1133.231,331.443],"Slovakia":["Afghanistan"],"Slovenia":["Afghanistan",645.738,148.04],"Singapore":["Singapore",946.065,295.779],"Sierra Leone":["Afghanistan",555.798,271.707],"Seychelles":["Seychelles",784.724,315.5],"Serbia":["Afghanistan"],"Senegal":["Afghanistan",541.937,250.921],"Saudi Arabia":["Afghanistan",766.94,213.464],"São Tomé and Principe":["São Tomé and Principe",622.494,298.916],"San Marino":["Afghanistan"],"Samoa":["Samoa",27.144,346.025],"St. Vin. and Gren.":["St. Vin. and Gren.",395.992,256.193],"Saint Lucia":["Saint Lucia",396.676,253.299],"St. Kitts and Nevis":["St. Kitts and Nevis",390.988,242.38],"Rwanda":["Afghanistan"],"Russia":["Afghanistan",724.807,87.291],"Romania":["Afghanistan",695.479,152.345],"Qatar":["Afghanistan",771.872,215.721],"Portugal":["Afghanistan",569.55,170.857],"Poland":["Afghanistan",665.347,118.47],"Philippines":["Philippines",1003.174,251.471],"Peru":["Americas",343.119,340.354],"Paraguay":["Americas"],"Papua New Guinea":["Indies",1090.211,331.42],"Panama":["Americas",334.971,270.098],"Palau":["Palau",1048.774,274.994],"Pakistan":["Afghanistan",821.432,214.749],"Oman":["Afghanistan",794.648,221.27],"Norway":["Afghanistan",635.322,100.786],"North Korea":["Afghanistan",1018.51,171.048],"Nigeria":["Afghanistan",617.754,280.977],"Niger":["Afghanistan"],"Nicaragua":["Americas",311.151,260.064],"New Zealand":["New Zealand",1182.528,437.75],"Niue":["Niue",33.504,363.576],"Cook Is.":["Cook Is.",67.441,370.63],"Netherlands":["Afghanistan",615.21,125.194],"Aruba":["Aruba",366.652,258.334],"Curaçao":["Curaçao",370.576,259.474],"Nepal":["Afghanistan"],"Nauru":["Nauru",1156.392,301.821],"Namibia":["Afghanistan",648.414,375.676],"Mozambique":["Afghanistan",708.631,386.682],"Morocco":["Afghanistan",577.002,186.77],"W. Sahara":["Afghanistan",543.317,228.596],"Montenegro":["Afghanistan",663.739,159.798],"Mongolia":["Afghanistan"],"Moldova":["Afghanistan"],"Monaco":["Afghanistan",624.798,154.168],"Mexico":["Americas",276.051,230.945],"Mauritius":["Mauritius",791.624,367.147],"Mauritania":["Afghanistan",546.509,239.255],"Malta":["Malta",648.462,180.381],"Mali":["Afghanistan"],"Maldives":["Maldives",845.036,286.116],"Malaysia":["Afghanistan",937.845,289.964],"Malawi":["Afghanistan"],"Madagascar":["Madagascar",763.064,365.104],"Macedonia":["Afghanistan"],"Luxembourg":["Afghanistan"],"Lithuania":["Afghanistan",670.783,115.785],"Liechtenstein":["Afghanistan"],"Libya":["Afghanistan",643.794,190.34],"Liberia":["Afghanistan",564.054,278.963],"Lesotho":["Afghanistan"],"Lebanon":["Afghanistan",718.375,187.065],"Latvia":["Afghanistan",680.179,109.778],"Laos":["Afghanistan"],"Kyrgyzstan":["Afghanistan"],"Kuwait":["Afghanistan",759.992,202.047],"Kosovo":["Afghanistan"],"Kiribati":["Kiribati",1176.708,295.536],"Kenya":["Afghanistan",734.071,308.961],"Kazakhstan":["Afghanistan"],"Jordan":["Afghanistan",716.575,201.486],"Japan":["Japan",1065.959,181.296],"Jamaica":["Jamaica",344.019,240.077],"Italy":["Afghanistan",640.686,160.626],"Israel":["Afghanistan",715.591,193.679],"Palestine":["Afghanistan",714.9,195],"Ireland":["Ireland",579.498,122.11],"Iraq":["Afghanistan",759.944,199.964],"Iran":["Afghanistan",766.904,199.339],"Indonesia":["Indies",956.086,320.327],"India":["Afghanistan",842.696,225.888],"Iceland":["Iceland",526.877,86.157],"Hungary":["Afghanistan"],"Honduras":["Americas",308.367,255.493],"Haiti":["Dominican Rep.",358.744,238.086],"Guyana":["Americas",406.096,277.233],"Guinea-Bissau":["Afghanistan",547.829,260.608],"Guinea":["Afghanistan",554.358,268.212],"Guatemala":["Americas",297.975,253.571],"Grenada":["Grenada",394.144,259.85],"Greece":["Afghanistan",679.111,173.721],"Ghana":["Afghanistan",599.574,281.44],"Germany":["Afghanistan",646.746,120.773],"Georgia":["Afghanistan",739.207,160.383],"Gambia":["Afghanistan",544.613,255.215],"Gabon":["Afghanistan",631.566,298.794],"France":["Afghanistan",604.686,133.041],"St. Pierre and Miquelon":["St. Pierre and Miquelon",412.756,144.157],"Wallis and Futuna Is.":["Wallis and Futuna Is.",12.684,344.341],"St-Martin":["Sint Maarten",389.62,239.695],"St-Barthélemy":["St-Barthélemy",390.472,240.389],"Fr. Polynesia":["Fr. Polynesia",101.293,358.438],"New Caledonia":["New Caledonia",1154.892,374.189],"Fr. S. Antarctic Lands":["Fr. S. Antarctic Lands",834.128,464.571],"Åland":["Åland",666.775,99.686],"Finland":["Afghanistan",683.191,99.478],"Fiji":["Fiji",1194.744,360.417],"Ethiopia":["Afghanistan"],"Estonia":["Afghanistan",682.927,101.596],"Eritrea":["Afghanistan",731.683,248.225],"Eq. Guinea":["Afghanistan",632.694,293.575],"El Salvador":["Americas",302.403,255.076],"Egypt":["Afghanistan",707.863,201.231],"Ecuador":["Americas",336.999,295.982],"Dominican Rep.":["Dominican Rep.",367.012,238.607],"Dominica":["Dominica",395.416,249.243],"Djibouti":["Afghanistan",743.875,261.447],"Greenland":["Greenland",427.636,85.983],"Faeroe Is.":["Faeroe Is.",577.302,93.408],"Denmark":["Afghanistan",641.898,114.384],"Czechia":["Afghanistan"],"N. Cyprus":["Cyprus",711.031,182.193],"Cyprus":["Cyprus",712.327,183.431],"Cuba":["Cuba",325.503,222.821],"Croatia":["Afghanistan",649.518,149.729],"Côte d'Ivoire":["Afghanistan",582.39,282.632],"Costa Rica":["Americas",319.263,268.461],"Dem. Rep. Congo":["Afghanistan",643.566,319.551],"Congo":["Afghanistan",640.062,316.681],"Comoros":["Comoros",744.091,339.174],"Colombia":["Americas",343.071,286.955],"China":["Afghanistan",992.614,169.555],"Macao":["Afghanistan",978.49,225.928],"Hong Kong":["Afghanistan",980.626,225.68],"Chile":["Americas",361.216,411.733],"Chad":["Afghanistan"],"Central African Rep.":["Afghanistan"],"Cabo Verde":["Cabo Verde",521.645,250.279],"Canada":["Americas",350.968,149.99],"Cameroon":["Afghanistan",633.054,289.2],"Cambodia":["Afghanistan",947.541,264.861],"Myanmar":["Afghanistan",914.157,237.531],"Burundi":["Afghanistan"],"Burkina Faso":["Afghanistan"],"Bulgaria":["Afghanistan",691.615,158.438],"Brunei":["Indies",983.422,283.668],"Brazil":["Americas",451.205,376.851],"Botswana":["Afghanistan"],"Bosnia and Herz.":["Afghanistan",658.891,157.009],"Bolivia":["Americas"],"Bhutan":["Afghanistan"],"Benin":["Afghanistan",609.018,278.767],"Belize":["Americas",305.691,242.692],"Belgium":["Afghanistan",611.166,128.741],"Belarus":["Afghanistan"],"Barbados":["Barbados",401.296,256.326],"Bangladesh":["Afghanistan",901.917,221.409],"Bahrain":["Bahrain",768.62,212.532],"Bahamas":["Bahamas",342.231,216.392],"Azerbaijan":["Afghanistan"],"Austria":["Afghanistan"],"Australia":["Australia",1100.651,419.447],"Indian Ocean Ter.":["Indian Ocean Ter.",952.414,334.978],"Heard I. and McDonald Is.":["Heard I. and McDonald Is.",845.696,477.122],"Norfolk Island":["Norfolk Island",1159.968,396.861],"Ashmore and Cartier Is.":["Ashmore and Cartier Is.",1011.982,341.454],"Armenia":["Afghanistan"],"Argentina":["Americas",405.268,415.107],"Antigua and Barb.":["Antigua and Barb.",393.712,243.005],"Angola":["Afghanistan",643.638,329.666],"Andorra":["Afghanistan"],"Algeria":["Afghanistan",609.906,177.384],"Albania":["Afghanistan",664.939,162.547],"Afghanistan":["Afghanistan"],"Siachen Glacier":["Afghanistan"],"Antarctica":["Antarctica"],"Sint Maarten":["Sint Maarten",389.92,239.938]};
const harbor=(n:string):[number,number]|undefined=>{
 const r=regions[n];return waterPoint(n)??(r?.length===3?[r[1]!,r[2]!]:undefined);
};
const separated=(a:string,b:string)=>!!regions[a]&&!!regions[b]&&regions[a][0]!==regions[b][0];
const seaHours=(a:string,b:string)=>{
 const p=harbor(a),q=harbor(b);if(!p||!q)return 0;
 const dx=Math.abs(p[0]-q[0]);return Math.ceil(Math.hypot(Math.min(dx,1200-dx),p[1]-q[1])/12);
};
const needRing=(n:number)=>n<3?Infinity:Math.ceil((n-1)*.75);
const ringCount=(f:Front)=>f.control?.slice(1).filter(x=>x>=100).length??0;
function cutOff(n:string,f:Front){
 return f.control?.[0]!==100&&ringCount(f)>=needRing(f.sectors??0)&&(!harbor(n)||!!f.fleet?.block);
}
const navalTask=(t?:string)=>t==="blockade"||t==="escort"||t==="landing";
function sail(f:Flotilla,a:NationAI,stock:Economy,day:number){
 const v={...f,block:false};
 if(v.hp<=0){v.status="نیاز به تعمیر";return v;}
 if(stock.oil<4){v.status="کمبود نفت · عملیات متوقف";return v;}
 stock.oil-=4;
 if(v.remaining>0){v.remaining--;v.status=v.remaining?"حرکت · "+v.remaining+" روز تا ساحل":"ورود به آب‌های هدف";return v;}
 if(v.enemy>0){
   v.enemy=clamp(v.enemy-24-Math.floor(v.hp/10));
   v.hp=clamp(v.hp-8-Math.min(10,a.units.fighter*2));
   v.status="نبرد دریایی";
 }else if(day%5===0)v.hp=clamp(v.hp-7);
 v.block=v.hp>0&&!v.enemy;
 if(v.block)v.status="مسیر دریایی بسته شد";
 if(!v.hp)v.status="نیاز به تعمیر";
 return v;
}
function price(u:Commander["units"]){
 const result={cost:200,steel:0,oil:0,aluminum:0,manpower:0};
 for(const k of kinds)for(const field of Object.keys(result) as (keyof typeof result)[])result[field]+=unitCatalog[k][field]*u[k];
 return result;
}
const presets:Blueprint[]=[
 {name:"خط دفاع",units:{...emptyUnits(),infantry:4,antiTank:1,antiAir:1}},
 {name:"پیشتاز زرهی",units:{...emptyUnits(),tank:3,mechanized:2,artillery:1}},
 {name:"سپاه متحرک",units:{...emptyUnits(),infantry:2,mechanized:3,artillery:2,antiAir:1}},
 {name:"دستهٔ سبک",units:{...emptyUnits(),infantry:1,artillery:1}}
];

type Site=[string,number,number];
type Atlas=Record<string,Site[]>;
const flightTask=(t?:string)=>t==="strike"||t==="patrol"||t==="raid";
type Task="raid"|"blockade"|"landing"|"escort"|"order"|"armor"|"strike"|"patrol";
const taskName:Record<Task|"intercepted",string>={raid:"حمله به ناوگان",landing:"پیاده‌سازی",blockade:"محاصره دریایی",escort:"اسکورت",order:"ستون زمینی",armor:"یورش زرهی",strike:"حملهٔ هوایی",patrol:"گشت دفاعی",intercepted:"رهگیری شد"};
type Wing="grounded"|"escort"|"strike"|"sweep";
const wingName:Record<Wing,string>={grounded:"پایگاه",escort:"پشتیبانی",strike:"حمله",sweep:"برتری هوایی"};
const pointOf=(s:Site):[number,number]=>[s[1],s[2]];
const required=(n:number)=>Math.floor(n/2)+1;
function sectorChange(f:Front,amount:number){
 const n=f.sectors??0;
 if(!n){f.progress=clamp(f.progress+amount);return;}
 const control=[...(f.control??Array(n).fill(0))] as number[];
 const i=f.aim??0;
 control[i]=clamp((control[i]??0)+amount*1.8);
 f.control=control;
 const held=control.filter(v=>v>=100).length;
 const done=control[0]>=100&&held>=required(n);
 f.progress=done?100:Math.min(99,clamp(control.reduce((s,v)=>s+v,0)/required(n)));
 if(control[i]===100&&!done)f.aim=control.findIndex(v=>v<100);
}
function sorties(corps:Commander[],name:string,a:NationAI,stock:Economy,f:Front,day:number){
 const wings=corps.filter(c=>c.order==="reserve"&&c.airTarget===name&&c.wing&&c.wing!=="grounded"&&c.units.fighter>0);
 let bonus=0,flown=0,hit=0,lost=0;
 for(const c of wings){
   const jets=Math.min(c.units.fighter,Math.floor(stock.oil/3));
   if(!jets||(c.org??100)<30)continue;
   flown+=jets;stock.oil-=jets*3;c.org=clamp((c.org??100)-22);
   const opposition=a.units.fighter+a.units.antiAir*.7;
   const effect=jets/(jets+opposition+1);
   if(c.wing==="sweep"){
     if(a.units.fighter&&jets*2>=a.units.fighter){a.units.fighter--;hit++;}
     a.morale=clamp(a.morale-effect*6);bonus+=effect*.19;
   }else if(c.wing==="strike"){
     a.fortification=Math.max(0,a.fortification-Math.ceil(effect*2));
     a.morale=clamp(a.morale-effect*10);
     if(effect>.38&&day%2===0)hit+=loseUnits(a.units,1,day+1);
   }else bonus+=effect*.65;
   if(opposition>jets&&day%4===0){c.units.fighter--;lost++;}
 }
 f.killed+=hit;f.lost+=lost;
 f.airReport=wings.length?(flown?flown+" پرواز · "+flown*3+" نفت · انهدام "+hit+" · تلفات "+lost:"پرواز متوقف · سوخت یا آمادگی کم"):"";
 return Math.min(.8,bonus);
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
    const leg=moving&&c.voyage?Math.min(1,Math.round(((c.leg??0)+1/c.voyage)*100000)/100000+.00001):moving?(c.leg??0)+(c.units.mechanized+c.units.tank>c.units.infantry?1:.5):0;
    return {...c,leg:leg>=1?0:leg,units:{...c.units},positionCountry:leg>=1?route[at+1]:c.positionCountry,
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
    if(fighting&&lines[name]&&cutOff(name,lines[name])){
      a.morale=clamp(a.morale-6);if(day%2===0)loseUnits(a.units,1,day);continue;
    }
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
    if(f.fleet){
      if(f.fleet.base!==player&&!owned.includes(f.fleet.base))f.fleet=undefined;
      else f.fleet=sail(f.fleet,a,home,day);
    }
    const group=army.filter(c=>c.frontCountry===name&&c.order==="attack"&&c.positionCountry===name&&commanderSize(c));
    const defenders=army.filter(c=>c.frontCountry===name&&c.order==="defend"&&commanderSize(c));
    const support=sorties(army,name,a,home,f,day);
    const v=estimate(group,a,home,f);
    v.attack*=1+support;
    if(cutOff(name,f))v.defense*=.65;
    if(f.fleet?.block)v.defense*=.88;
    if(f.sectors&&f.aim===0)v.defense*=1.15;
    if(f.control)v.defense*=Math.max(.6,1-f.control.filter(n=>n===100).length*.1);
    if(f.active&&(!v.ground||v.org<25)){
      f.active=false;f.report="عملیات متوقف شد. یگان زمینی یا آمادگی کافی ندارید.";
    }
    if(f.active){
      home.oil=Math.max(0,home.oil-v.oil);home.steel=Math.max(0,home.steel-v.steel);
      const ratio=v.attack/Math.max(1,v.defense);
      const move=Math.round(Math.min(32,Math.max(-12,(ratio-.77)*27+4))*(f.plan==="careful"?.85:1));
      sectorChange(f,move);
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
        f.fleet=undefined;won.push(name);a.morale=0;f.active=false;f.report="پیروزی و تصرف کامل";
        for(const c of army)if(c.frontCountry===name||c.airTarget===name)Object.assign(c,{order:"reserve",frontCountry:"",airTarget:"",wing:"grounded",positionCountry:c.airTarget?player:name,route:[],dig:0});
        continue;
      }
    }
    const interval=a.doctrine==="offensive"?3:a.doctrine==="balanced"?4:5;
    if(f.days%interval===0&&a.morale>=40&&ground(a.units)){
      const pressure=strength(a.units,combine(defenders))*a.morale/100*.55;
      const hold=defenders.reduce((s,c)=>s+strength(c.units,a.units)*(1+(c.dig??0)*.12)*(c.org??100)/100,0)+home.industry*2+v.attack*.45;
      if(pressure>hold*1.08){
        damage+=20;sectorChange(f,-12);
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
        // Both endpoints may denote the very same meridian (+180 / -180).
        const span=adjustedLon-prev[0];
        const t=Math.abs(span)<1e-8 ? .5 : Math.max(0,Math.min(1,(edge-prev[0])/span));
        const lat=prev[1]+(curr[1]-prev[1])*t;
        chunks[chunks.length-1].push([edge,lat]);
        chunks.push([[-edge,lat]]);
      }
      chunks[chunks.length-1].push(curr);
    }
    return chunks.filter(chunk=>chunk.length>=3).map(chunk=>chunk.map((p,i)=>{
      const q=point(p);return (i===0?"M":"L")+q[0].toFixed(4)+" "+q[1].toFixed(4);
    }).join(" ")+" Z").join(" ");
  };
  const polygonPath=(poly:number[][])=>poly.map(ringPath).join(" ");
  const geometries=topology.objects.countries.geometries;
  const arcOwners=new Map<number,string[]>();
  const collectArcIds=(value:any,out:number[])=>{if(typeof value==="number"){out.push(value<0?~value:value);return;}if(Array.isArray(value))for(const item of value)collectArcIds(item,out);};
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
    const bounds=points.reduce((b,p)=>{const [x,y]=point(p);return [Math.min(x,b[0]),Math.min(y,b[1]),Math.max(x,b[2]),Math.max(y,b[3])]},[1200,600,0,0]);
    return {id:String(i),name,path,bounds,center:anchors[name]??center,neighbors:[...(neighborMap.get(name)??new Set<string>())]};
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

type City=[string,number,number,number,number,string];
const localizedCities:Record<string,string>={
  Baghdad:"بغداد","Al Mawşil al Jadīdah":"موصل جدید",Erbil:"اربیل",Basrah:"بصره",Karbala:"کربلا",
  Ankara:"آنکارا",Istanbul:"استانبول",Bursa:"بورسا","İzmir":"ازمیر",Gaziantep:"غازی‌عینتاب",
  Baku:"باکو",Ganja:"گنجه",Yevlakh:"یولاخ","Naxçıvan":"نخجوان",Lankaran:"لنکران",
  Islamabad:"اسلام‌آباد",Lahore:"لاهور",Karachi:"کراچی",Peshawar:"پیشاور",Faisalabad:"فیصل‌آباد",
  Kabul:"کابل","Herāt":"هرات","Mazār-e Sharīf":"مزار شریف","Kandahār":"قندهار","Jalālābād":"جلال‌آباد",
  Ashgabat:"عشق‌آباد","Türkmenabat":"ترکمن‌آباد","Daşoguz":"داشوغوز",Mary:"مرو","Türkmenbaşy":"ترکمن‌باشی",
  Yerevan:"ایروان",Gyumri:"گیومری",Vanadzor:"وانادزور",Hrazdan:"هرازدان",Kapan:"کاپان",
  Berlin:"برلین",Hamburg:"هامبورگ",Munich:"مونیخ","Köln":"کلن","Frankfurt am Main":"فرانکفورت",
  Paris:"پاریس",Marseille:"مارسی",Lyon:"لیون",Toulouse:"تولوز",Nice:"نیس",
  Warsaw:"ورشو","Kraków":"کراکوف","Wrocław":"وروتسواف","Łódź":"ووچ","Poznań":"پوزنان"
};
const anchors:Record<string,[number,number]>={"United States of America":[-99,39],Canada:[-108,57],Russia:[90,60],France:[2,46],Norway:[10,62],Japan:[138,36],Indonesia:[115,-3],Chile:[-71,-31],Iran:[53,32],China:[105,35],India:[79,22],Italy:[12.5,43],Australia:[134,-25],"United Kingdom":[-2,54],Germany:[10,51],Turkey:[35,39],Brazil:[-52,-12],Spain:[-4,40],Egypt:[29,27],Greece:[22,39],"New Zealand":[175,-39]};
const palette=["#638b81","#aa7465","#737fa6","#b69461","#987597","#648aa2","#84965e","#b77e8a","#579b9b","#967b59","#788faf","#8d986e"];
function political(name:string){
  let h=7;for(const c of name)h=(Math.imul(h,31)+c.charCodeAt(0))>>>0;
  return palette[h%palette.length];
}
function useAtlas(zoom:number,pan:{x:number;y:number},show:boolean){
  const frame=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState([900,450]);
  const [major,setMajor]=useState<City[]>([]);
  const [index,setIndex]=useState<string[]>([]);
  const [tiles,setTiles]=useState<Record<string,City[]>>({});
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const node=frame.current;if(!node)return;
    const obs=new ResizeObserver(([entry])=>setSize([entry.contentRect.width,entry.contentRect.height]));
    obs.observe(node);return()=>obs.disconnect();
  },[]);
  const px=1/(Math.max(.01,Math.min(size[0]/1200,size[1]/600))*zoom);
  const x0=600+pan.x-size[0]*px/2,x1=600+pan.x+size[0]*px/2,y0=300+pan.y-size[1]*px/2,y1=300+pan.y+size[1]*px/2;
  useEffect(()=>{
    Promise.all(["major","index"].map(key=>fetch("/atlas/"+key+".json").then(r=>r.json()))).then(([m,i])=>{setMajor(m);setIndex(i);}).catch(()=>setFailed(true));
  },[]);
  const ids=show&&zoom>=12?index.filter(id=>{const [x,y]=id.split("-").map(Number);return x*50<x1&&x*50+50>x0&&y*50<y1&&y*50+50>y0;}).join(","):"";
  useEffect(()=>{
    if(!ids)return;
    const ac=new AbortController();
    const id=setTimeout(()=>{for(const k of ids.split(","))if(!tiles[k])fetch("/atlas/"+k+".json",{signal:ac.signal}).then(r=>r.json()).then(rows=>setTiles(prev=>({...prev,[k]:rows}))).catch(()=>{if(!ac.signal.aborted)setFailed(true);});},100);
    return()=>{clearTimeout(id);ac.abort();};
  },[ids]);
  const cities=useMemo(()=>{
    if(!show||zoom<3)return [];
    const detail=ids&&ids.split(",").every(k=>tiles[k]);
    const rows=detail?ids.split(",").flatMap(k=>tiles[k]):major;
    const visible=rows.filter(r=>r[1]>=x0&&r[1]<=x1&&r[2]>=y0&&r[2]<=y1&&(r[4]||r[3]>=(zoom<6?1000000:zoom<12?200000:zoom<24?25000:zoom<48?3000:0)));
    const labels:City[]=[];
    for(const r of visible.sort((a,b)=>b[4]-a[4]||b[3]-a[3])){
      if(labels.some(c=>Math.abs(c[1]-r[1])<px*95&&Math.abs(c[2]-r[2])<px*19))continue;
      labels.push(r);if(labels.length===130)break;
    }
    return labels;
  },[show,zoom,major,tiles,ids,px,x0,x1,y0,y1]);
  return {frame,px,cities,failed};
}

type Movement={planning?:number;axis?:number;effectiveness?:number;wing?:string;aim?:[number,number];asset?:string;zone?:number;hp?:number;roster?:Model[];x?:number;y?:number;tanks?:number;guns?:number;kind?:Task;city?:number;base?:number;owner:string;src:string;dst:string;units:number;initial:number;start:number;due:number;fighting:boolean};
function useHours(room:Room|null){
 const [now,setNow]=useState(0);
 useEffect(()=>{
   if(!room){setNow(0);return;}
   setNow(performance.now());
   if(!room.rate||!room.turn||room.winner)return;
   const t=setInterval(()=>setNow(performance.now()),90);
   return()=>clearInterval(t);
 },[room?.pin,room?.rate,room?.turn,room?.winner,room?.received]);
 return room?room.elapsed+Math.min(3,Math.max(0,now-room.received)/1000)*room.rate:0;
}
function LiveTime({room}:{room:Room}){
 const h=useHours(room);
 return <span className="campaign-time" dir="ltr">{String(Math.floor(h)%24).padStart(2,"0")}:{String(Math.floor(h%1*60)).padStart(2,"0")}</span>;
}
type Model="rifle"|"tank"|"at";
type Soldier={isolated?:boolean;brigade?:number;site?:number;class?:string;owner:string;area:string;kind:Model;commander?:string;hp?:number;supply?:number;x:number;y:number;x0?:number;y0?:number;start:number;due:number};
const corps:Record<Model,string>={rifle:"پیاده‌نظام",tank:"تانک",at:"ضدتانک"};
const fieldLabels:Record<string,string>={rifle:"پیاده‌نظام",tank:"تانک",at:"ضدتانک",guns:"توپخانه",aa:"ضدهوایی",mechanized:"مکانیزه"};
function FieldUnitGlyph({kind}:{kind:string}){
 const stroke="#efd79b",body="#71866b",light="#c0b58b",dark="#344d45";
 const shape=kind==="tank"?(
  <>
   <path d="M5 24H43L39 33H9Z" fill={dark} stroke={stroke} strokeWidth="1.8"/>
   <path d="M10 21H38L35 15H15Z" fill={body} stroke={stroke} strokeWidth="1.5"/>
   <path d="M18 15H31L34 20H15Z" fill={light} stroke={dark} strokeWidth="1.2"/>
   <path d="M27 16L43 12" stroke={stroke} strokeWidth="3" strokeLinecap="round"/>
   <path d="M12 27H36" stroke="#d6c38e" strokeWidth="1.4" strokeDasharray="3 2"/>
   <circle cx="14" cy="29" r="2" fill={light}/><circle cx="21" cy="29" r="2" fill={light}/><circle cx="28" cy="29" r="2" fill={light}/><circle cx="35" cy="29" r="2" fill={light}/>
  </>
 ):kind==="rifle"?(
  <>
   <path d="M15 13Q16 5 23 5Q30 5 31 13L27 15H18Z" fill={light} stroke={stroke} strokeWidth="1.5"/>
   <path d="M17 14Q23 10 29 14L33 27H13Z" fill={body} stroke={stroke} strokeWidth="1.5"/>
   <path d="M18 25L12 36M27 25L32 36M17 17L11 24" fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round"/>
   <path d="M28 18L43 12M35 14L42 16" fill="none" stroke={light} strokeWidth="2.4" strokeLinecap="round"/>
   <circle cx="23" cy="11" r="1.5" fill={dark}/>
  </>
 ):kind==="at"?(
  <>
   <path d="M8 22L35 10" stroke={stroke} strokeWidth="4" strokeLinecap="round"/>
   <path d="M14 22L24 27L30 21" fill="none" stroke={light} strokeWidth="2.4" strokeLinecap="round"/>
   <path d="M21 24L18 35M26 25L32 35" stroke={stroke} strokeWidth="2.2" strokeLinecap="round"/>
   <circle cx="15" cy="29" r="5" fill={dark} stroke={stroke} strokeWidth="1.8"/><circle cx="15" cy="29" r="1.7" fill={light}/>
   <path d="M35 10L43 7" stroke={light} strokeWidth="2" strokeLinecap="round"/>
  </>
 ):kind==="guns"?(
  <>
   <path d="M8 19L39 12" stroke={stroke} strokeWidth="4.5" strokeLinecap="round"/>
   <path d="M17 21L28 27L35 19" fill="none" stroke={light} strokeWidth="2.5"/>
   <path d="M25 25L20 36M30 24L36 35" stroke={stroke} strokeWidth="2.2" strokeLinecap="round"/>
   <circle cx="14" cy="29" r="5" fill={dark} stroke={stroke} strokeWidth="1.7"/><circle cx="14" cy="29" r="1.7" fill={light}/>
   <path d="M8 17L5 15M39 12L44 10" stroke={light} strokeWidth="1.5"/>
  </>
 ):kind==="aa"?(
  <>
   <path d="M22 23L22 11M22 14L9 7M22 14L35 7M22 14L42 12" stroke={stroke} strokeWidth="3" strokeLinecap="round"/>
   <path d="M13 24H32L29 29H16Z" fill={body} stroke={stroke} strokeWidth="1.5"/>
   <path d="M22 27L17 36M24 27L30 36" stroke={light} strokeWidth="2.2" strokeLinecap="round"/>
   <circle cx="22" cy="22" r="4" fill={dark} stroke={stroke} strokeWidth="1.5"/>
  </>
 ):kind==="mechanized"?(
  <>
   <path d="M5 22H43L40 31H9Z" fill={dark} stroke={stroke} strokeWidth="1.8"/>
   <path d="M12 20L17 12H33L38 21Z" fill={body} stroke={stroke} strokeWidth="1.5"/>
   <path d="M20 13H29V20H16Z" fill={light} stroke={dark} strokeWidth="1.2"/>
   <circle cx="14" cy="27" r="3" fill={light}/><circle cx="23" cy="27" r="3" fill={light}/><circle cx="33" cy="27" r="3" fill={light}/>
   <path d="M32 14L40 10" stroke={stroke} strokeWidth="2" strokeLinecap="round"/>
  </>
 ):(
  <path d="M24 5L40 12V25Q38 34 24 39Q10 34 8 25V12Z" fill={body} stroke={stroke} strokeWidth="2"/>
 );
 return <svg viewBox="0 0 48 40" role="img" aria-label={kind} aria-hidden="true">{shape}</svg>;
}
function CommanderPortrait({trait}:{trait:number}){
 const coat=trait===0?"#81583e":trait===1?"#526f83":"#667a4d";
 const trim=trait===0?"#e2a45e":trait===1?"#9ec6d5":"#d5c17d";
 return <svg viewBox="0 0 64 72" role="img" aria-label="تصویر فرمانده">
  <rect x="1" y="1" width="62" height="70" rx="10" fill="#10242e" stroke="#a78d5d"/>
  <path d="M7 68Q9 47 21 45L32 52 43 45Q56 49 58 68Z" fill={coat} stroke={trim} strokeWidth="1.5"/>
  <path d="M22 45L32 56 42 45 46 68H18Z" fill="#d9d2bd" opacity=".88"/>
  <ellipse cx="32" cy="30" rx="14" ry="17" fill="#c99772" stroke="#5d4537"/>
  <path d="M18 27Q18 10 32 10Q47 10 47 27L43 22Q32 17 21 24Z" fill="#3a302b"/>
  <path d="M13 22Q16 5 32 5Q49 5 52 22L46 25 18 25Z" fill={trim} stroke="#f2dfad" strokeWidth="1.5"/>
  <path d="M17 24H47" stroke="#fff0c5" strokeWidth="2"/>
  <path d="M25 32h3M36 32h3" stroke="#3c3028" strokeWidth="1.7" strokeLinecap="round"/>
  <path d="M28 40Q32 43 36 40" fill="none" stroke="#754a3b" strokeWidth="1.4" strokeLinecap="round"/>
  <path d="M22 49L32 56 42 49" fill="none" stroke={trim} strokeWidth="2"/>
  <circle cx="32" cy="58" r="3" fill="#e8c77e" stroke="#6d5430"/>
 </svg>;
}
const miniatureScale=(zoom:number)=>Math.min(1.88,Math.max(.77,.68+Math.log2(zoom)*.137));
const tileOffset=(frame:number)=>`${-100*(frame%5)} ${-100*Math.floor(frame/5)}`;
function Figure({kind,color,shoot=false,walking=false,selected=false}:{kind:Model;color:string;shoot?:boolean;walking?:boolean;selected?:boolean}){
 const tank=kind==="tank",offset=tank?20:kind==="at"?10:0;
 const [motionEnabled,setMotionEnabled]=useState(false);
 useEffect(()=>{
   const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
   const update=()=>setMotionEnabled(!preference.matches);
   update();preference.addEventListener("change",update);
   return()=>preference.removeEventListener("change",update);
 },[]);
 const fire=shoot&&motionEnabled;
 const walk=walking&&!shoot&&motionEnabled;
 const frames=tank?(fire?[1,0,0,0,0,0,0,0,0,0]:walk?[0,2]:[0]):fire?[1]:walk?[2,3,4,5,6,7,8,9]:[0];
 const sequence=frames.map(i=>tileOffset(offset+i));
 const w=tank?64:54,baseline=tank?-.18:-.39;
 return <g pointerEvents="none">
  <ellipse cy="10" rx={tank?26:17} ry="6.4" fill="#09141380"/>
  <ellipse cy="10" rx={tank?26:17} ry="6.4" stroke={color} fill={color} fillOpacity={selected?.43:.12} strokeWidth={selected?2:1.3}/>
  {selected&&<ellipse cy="10" rx={tank?29:20} ry="9" stroke="#fff0a1" strokeWidth="1.8" fill="none"/>}
  {walk&&<g className="dustWake" fill="#d8bf8d"><ellipse cx="-17" cy="7" rx="8" ry="3"/><circle cx="-23" cy="4" r="3"/></g>}
  <g className={fire&&!tank?"infRecoil":""}>
    <svg x={-w/2} y={10-w*(.5-baseline)} width={w} height={w} viewBox="0 0 100 100" overflow="hidden">
      <g key={sequence.join(";")} transform={`translate(${sequence[0]})`}>
       {sequence.length>1&&<animateTransform attributeName="transform" type="translate" calcMode="discrete" values={sequence.join(";")} dur={fire?"1.6s":tank?".24s":".82s"} repeatCount="indefinite"/>}
       <image href="/army-v1.webp" width="500" height="500"/>
      </g>
    </svg>
  </g>
  {fire&&<g transform={tank?"translate(26 -1) scale(1.25)":"translate(17 -19) scale(.84)"} style={{"--interval":tank?"1.6s":kind==="at"?"1.2s":".48s"} as React.CSSProperties}>
    <g className="flash"><circle r="9" fill="#ff932c66"/><path d="M-2 0L5 -5L4 -2L17 0L5 1L8 5Z" fill="#fffbc3" stroke="#ffae43"/><path d="M14 0L35 0" stroke="#fff5a4" strokeWidth="1.25"/></g>
    <g className="powder" fill="#d2cfba"><circle cx="5" cy="-1" r="5"/><circle cx="11" cy="-4" r="3.5"/></g>
  </g>}
 </g>;
}
function FieldLayer({room,px,ids,toggle,active,zoom,visual=true}:{zoom:number;room:Room;px:number;ids:string[];toggle:(id:string,add:boolean)=>void;active:boolean;visual?:boolean}){
 const time=useHours(room),stack=new Map<string,number>(),counts=new Map<string,number>(),size=miniatureScale(zoom);
 for(const u of Object.values(room.field??{})){const k=u.x+","+u.y;counts.set(k,(counts.get(k)??0)+1)}
 return <g>{Object.entries(room.field??{}).sort(([a],[b])=>a.localeCompare(b)).map(([id,u])=>{
   const moving=time<u.due,f=moving?Math.min(1,Math.max(0,(time-u.start)/(u.due-u.start))):1;
   const x=(u.x0??u.x)*(1-f)+u.x*f,y=(u.y0??u.y)*(1-f)+u.y*f;
   const key=u.x+","+u.y,slot=stack.get(key)??0;stack.set(key,slot+1);
   const chosen=ids.includes(id),own=u.owner===room.me,c=banner(room,u.owner);
   const count=counts.get(key)??1;
   const width=Math.min(6,count-6*Math.floor(slot/6)),scale=Math.min(size,count>12?1:count>4?1.24:1.88);
   const dx=(slot%6-(width-1)/2)*56;
   const flip=u.x<(u.x0??u.x)?-1:1,hp=Math.max(0,Math.min(100,u.hp??100));
   return <g key={id}>
    {moving&&<line pointerEvents="none" x1={x} y1={y} x2={u.x} y2={u.y} stroke={c} strokeWidth={2*px} strokeDasharray={px*4+" "+px*3}/>}
    <g className="field-piece" transform={`translate(${x} ${y}) scale(${px*scale}) translate(${dx} ${-31-57*Math.floor(slot/6)}) scale(${flip} 1)`}
       pointerEvents={own&&active?"all":"none"} onClick={e=>{e.stopPropagation();toggle(id,e.shiftKey||e.ctrlKey)}}>
     <title>{{guns:"توپخانه",aa:"ضدهوایی",mechanized:"مکانیزه"}[u.class as "guns"|"aa"|"mechanized"]??corps[u.kind]} · {u.area} · سلامت {Math.round(hp)}٪ {moving?"· "+Math.ceil(u.due-time)+" ساعت":""}</title>
     {hp<100&&<g pointerEvents="none"><rect x="-20" y="-47" width="40" height="3.5" rx="1.5" fill="#0b171d"/><rect x="-20" y="-47" width={40*hp/100} height="3.5" rx="1.5" fill={hp<30?"#f87171":hp<65?"#fbbf24":"#5bd6a7"}/></g>}
     <rect data-squad={own?id:undefined} x="-27" y="-38" width="54" height="55" fill="transparent"/>
     {visual&&<Figure kind={u.kind} color={c} selected={chosen} walking={moving&&!!room.rate}/>}
    </g>
   </g>;
 })}</g>
}

function NavalLayer({room,zoom,px,open,selected,inspect,threeD}:{threeD:boolean;room:Room;zoom:number;px:number;open:boolean;selected:string;inspect:(id:string,s:Ship)=>void}){
 const time=useHours(room),slots=new Map<string,number>();
 const size=Math.max(.6,Math.min(1.6,miniatureScale(zoom)*.91));
 return <g>{Object.entries(room.fleet??{}).map(([id,s])=>{
  if(s.kind==="dock")return null;
  const docked=s.zone<0,port=harbor(s.port);
  if(docked&&(!open||!port||s.ready>time||(s.owner!==room.me&&!room.wings)))return null;
  const x=docked?port![0]:waters[s.zone][1],y=docked?port![1]:waters[s.zone][2];
  const f=docked||s.ready<=time?1:Math.max(0,(time-s.start)/(s.ready-s.start));
  const trip=docked?null:route(departure(s),s.zone);
  const pos=trip?sailAt(trip,f):{x,y,dx:1,dy:0};
  const a=pos.x,b=pos.y;
  const key=f<1?id:docked?s.port:String(s.zone),slot=slots.get(key)??0;slots.set(key,slot+1);
  const own=room.me===s.owner,canPick=own||!!room.wings&&!allied(room,room.me,s.owner),hp=Math.max(0,Math.min(100,s.hp??100)),sunk=!!s.sunk;
  return <g key={id} opacity={sunk ? 0.48 : 1}>
    {f<1&&trip&&<path d={trip.path} fill="none" stroke={banner(room,s.owner)} strokeDasharray={px*5+" "+px*4} strokeWidth={px*2} pointerEvents="none"/>}
    <g className="vessel-piece" transform={`translate(${a} ${b}) scale(${px*size}) translate(${f===1?((slot%5+1)>>1)*(slot%5%2?1:-1)*59:0} ${f===1?-38-37*Math.floor(slot/5):0})`}
      pointerEvents={open&&canPick&&!sunk?"all":"none"} style={{cursor:open&&canPick&&!sunk?"pointer":"default"}} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(canPick&&!sunk)inspect(id,s)}}>
      <title>{shipbook[s.kind][0]} · {admirals[s.capt]} · {docked?s.port:waters[s.zone][0]} · سلامت {Math.round(hp)}٪ {sunk?"· غرق‌شده":""}</title>
      {threeD&&(f<1||(!open&&!docked))?<circle r="24" fill="transparent" stroke={selected===id?"#ffd98b":"none"}/>:<ShipIcon kind={s.kind} color={banner(room,s.owner)} dx={pos.dx} dy={pos.dy} moving={f<1&&!!room.rate&&!sunk} chosen={selected===id}/>}
      {hp<100&&<g pointerEvents="none"><rect x="-20" y="34" width="40" height="3.5" rx="1.5" fill="#0b171d"/><rect x="-20" y="34" width={40*hp/100} height="3.5" rx="1.5" fill={sunk?"#7d8791":hp<30?"#f87171":hp<65?"#fbbf24":"#5bd6a7"}/></g>}
    </g>
  </g>
 })}</g>
}

function combatHealth(room:Room,m:Movement){
  const city=m.city??0;
  const cell=city?room.zones?.[m.dst+":"+city]:room.board[m.dst];
  const attack=Math.round(m.hp??100*m.units);
  const defense=Math.round(cell?.[2]??(cell?cell[1]*100:city?300:room.neutralHp?.[m.dst]??(room.neutral?.[m.dst]??5)*100));
  return {attack,defense,share:attack/Math.max(1,attack+defense)};
}

function Engagements({room,atlas,px,time}:{room:Room;atlas:Atlas;px:number;time:number}){
  const stack=new Map<string,number>();
  return <g pointerEvents="none" className="engagements45">
    {Object.entries(room.moves).map(([id,m])=>{
      const i=m.city??0,site=atlas[m.dst]?.[i],key=m.dst+":"+i;
      if(!site||!m.fighting||(!allied(room,room.me,m.owner)&&!allied(room,room.me,room.zones?.[key]?.[0]??room.board[m.dst]?.[0])))return null;
      const {attack,defense,share}=combatHealth(room,m);
      const row=stack.get(key)??0;stack.set(key,row+1);
      const blue=allied(room,room.me,m.owner)?"#73e6c5":"#ff917a",red=blue==="#73e6c5"?"#ff917a":"#73e6c5";
      return <g key={id} transform={`translate(${site[1]} ${site[2]}) scale(${px}) translate(0 ${-77-36*row})`}>
        <rect x="-60" y="-16" width="120" height="33" rx="6" fill="#081923" stroke="#76909b"/>
        <text y="-3" x="-52" textAnchor="middle" fill={blue} fontSize="10">⚔</text>
        <text y="-3" x="-29" textAnchor="middle" fill={blue} fontSize="11">{attack}</text>
        <text y="-3" textAnchor="middle" fill="#f8dda9" fontSize="10">{Math.max(0,Math.ceil(m.due-time))}س</text>
        <text y="-3" x="32" textAnchor="middle" fill={red} fontSize="11">{defense}</text>
        <path d="M47 -11L52 -13L57 -11V-6L52 -2L47 -6Z" fill={red}/>
        <rect x="-53" y="5" width="106" height="5" rx="2" fill={red}/>
        <rect x="-53" y="5" width={106*share} height="5" rx="2" fill={blue}/>
      </g>
    })}
  </g>
}
function Paths({room,points,px,atlas,zoom,threeD=false}:{zoom:number;atlas:Atlas;room:Room;points:Map<string,[number,number]>;px:number;threeD?:boolean}){
 const h=useHours(room);
 return <g pointerEvents="none">{!threeD&&returningFlights(room.wings,atlas,h).map(j=>
   <g key={j.key} transform={`translate(${j.x} ${j.y}) scale(${px})`}>
     <path d="M19 0L2 -3L-6 -14L-10 -14L-7 -3L-16 -6L-14 0L-16 6L-7 3L-10 14L-6 14L2 3Z" transform={`rotate(${j.angle*180/Math.PI})`} fill={banner(room,j.owner)} stroke="#102631" strokeWidth={1.5}/>
     <text textAnchor="middle" y="-18" stroke="#091724" strokeWidth="3" paintOrder="stroke" fill="white" fontSize={11}>{j.orbit?"گشت":"بازگشت"} · {j.hp}٪</text>
   </g>)}
   {Object.entries(room.moves).map(([id,m])=>{
   const start=atlas[m.src]?.[m.base??0],finish=atlas[m.dst]?.[m.city??0];
   const bySea=navalTask(m.kind);
   const a:[number,number]|undefined=m.roster?[m.x!,m.y!]:bySea?harbor(m.src):room.zones&&start?pointOf(start):points.get(m.src),b=m.aim??(bySea&&!m.fighting?harbor(m.dst):room.zones&&finish?pointOf(finish):points.get(m.dst));
   const flying=flightTask(m.kind);if(!a||!b)return null;
   const f=m.fighting?1:Math.max(0,Math.min(1,(h-m.start)/(m.due-m.start)));
   const trip=bySea&&!m.fighting?route(m.src,m.dst):null;
   if(bySea&&!m.fighting&&!trip)return null;
   const sea=trip?sailAt(trip,f):null;
   const x=sea?.x??a[0]+(b[0]-a[0])*f,y=sea?.y??a[1]+(b[1]-a[1])*f-(flying?Math.sin(f*Math.PI)*Math.min(35*px,Math.hypot(b[0]-a[0],b[1]-a[1])*.25):0);
   const color=banner(room,m.owner);
   const models:Model[]=m.roster??(m.kind==="armor"?["tank"]:m.tanks?["tank","rifle"]:["rifle"]);
   const enemy=!allied(room,room.zones?.[m.dst+":"+(m.city??0)]?.[0]??room.board[m.dst]?.[0],m.owner);
   const isGround=!!room.field&&!bySea&&!flying,size=miniatureScale(zoom);
   const firing=!!room.rate&&enemy&&(m.fighting||m.due-h<3);
   return <g key={id}>
    <path fill="none" d={trip?.path??("M"+a[0]+" "+a[1]+"L"+b[0]+" "+b[1])} stroke="#0a171b" strokeWidth={5*px}/>
    <path fill="none" d={trip?.path??("M"+a[0]+" "+a[1]+"L"+b[0]+" "+b[1])} stroke={color} strokeDasharray={8*px+" "+5*px} strokeWidth={2.5*px}/>
    <g transform={"translate("+x+" "+y+") scale("+px+")"}>
     {bySea&&!m.fighting?!threeD&&<g transform={"scale("+size*.92+")"}><ShipIcon kind={m.kind==="landing"?"cargo":"war"} color={color} dx={sea?.dx??1} dy={sea?.dy??0} moving={!!room.rate}/></g>:!threeD&&(isGround?<g transform={"scale("+(b[0]<a[0]?-size:size)+" "+size+") translate("+(firing?-40:0)+" 0)"}>
       {models.slice(0,Math.min(m.units,4)).map((k,i)=><g key={i} transform={"translate("+(-i*43)+" "+(i%2*19)+")"}><Figure color={color} kind={k} shoot={firing} walking={!m.fighting&&!!room.rate}/></g>)}
     </g>:flying?<g transform={"rotate("+Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+")"}><path d="M-46 0L-13 0" stroke={color} strokeWidth="2" strokeDasharray="5 4" opacity=".78"/><ellipse cx="0" cy="0" rx="19" ry="13" fill={color} opacity=".09"/><path d="M18 0L9 -2L3 -14L-1 -14L0 -3L-13 -8L-16 -5L-7 0L-16 5L-13 8L0 3L-1 14L3 14L9 2Z" fill={color} stroke="#0e1b24" strokeWidth="1.5" strokeLinejoin="round"/><path d="M4 0L11 0" stroke="#d8f2f3" strokeWidth="2" strokeLinecap="round"/><path d="M-8 -4L-4 0L-8 4" fill="none" stroke="#e9f1d7" strokeWidth="1"/></g>:m.fighting?<circle r="25" fill="#db683442" stroke="#ffd69a" strokeWidth="2"/>:<path d="M10 0L-6 -6L-3 0L-6 6Z" fill={color} stroke="#131f23" transform={"rotate("+Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+")"}/>)}
     <g transform={isGround?"translate(0 "+(-38*size+10)+")":undefined}>
      <rect x="-18" y="-34" width="36" height="19" rx="3" fill="#101f24" stroke={color}/>
      <text y="-20" fontSize="12" fill="white" textAnchor="middle">{bySea?"⚓":flying?"✈":m.fighting?"⚔ ":m.kind==="armor"?"◆ ":"➤ "}{m.wing?m.wing.split(":")[1]:m.units}</text>
     </g>
    </g>
   </g>;
 })}</g>;
}
const waters:[string,number,number][]=[["خلیج فارس",773.33,211.67],["دریای عمان",796.67,220.0],["دریای عرب",816.67,250.0],["دریای سرخ",726.67,233.33],["مدیترانه شرقی",700.0,186.67],["مدیترانه غربی",620.0,173.33],["دریای سیاه",713.33,156.67],["دریای شمال",610.0,113.33],["بالتیک",663.33,110.0],["مانش",593.33,133.33],["اطلس شمالی",493.33,143.33],["اطلس شرقی",546.67,193.33],["خلیج گینه",606.67,306.67],["دماغه امید",663.33,423.33],["موزامبیک",740.0,360.0],["اقیانوس هند",850.0,360.0],["بنگال",893.33,256.67],["مالاکا",930.0,283.33],["دریای چین",980.0,250.0],["دریای ژاپن",1050.0,170.0],["اقیانوس آرام غربی",1120.0,226.67],["دریای مرجان",1113.33,360.0],["جنوب استرالیا",1040.0,426.67],["آرام مرکزی",66.67,286.67],["آرام شمالی",120.0,153.33],["ساحل کالیفرنیا",196.67,196.67],["آرام جنوبی",283.33,386.67],["اطلس جنوبی",500.0,393.33],["کارائیب",353.33,250.0],["خلیج مکزیک",300.0,220.0],["اطلس غربی",380.0,176.67],["نروژ",606.67,73.33],["برینگ",16.67,110.0],["دریای جاوه",970.0,316.67],["آرژانتین",406.67,443.33],["شمال کانادا",316.67,100.0],["تاسمان",1136.67,433.33],["گینه نو",1083.33,313.33],["خزر",770.0,163.33],["آدریاتیک",653.33,156.67],["آلاسکا",106.67,113.33],["دریای زرد",1010.0,183.33]];
waters.forEach((v,i)=>{const p=waterPoint(i);if(p){v[1]=p[0];v[2]=p[1]}});
const sector:Record<string,number>={"Yemen":3,"Vietnam":18,"Venezuela":28,"Vanuatu":21,"Uruguay":34,"Micronesia":20,"Marshall Is.":20,"N. Mariana Is.":20,"U.S. Virgin Is.":28,"Guam":20,"American Samoa":23,"Puerto Rico":28,"United States of America":30,"S. Geo. and the Is.":34,"Br. Indian Ocean Ter.":15,"Saint Helena":12,"Pitcairn Is.":26,"Anguilla":28,"Falkland Is.":34,"Cayman Is.":28,"Bermuda":30,"British Virgin Is.":28,"Turks and Caicos Is.":28,"Montserrat":28,"Jersey":9,"Guernsey":9,"Isle of Man":9,"United Kingdom":9,"United Arab Emirates":0,"Ukraine":6,"Turkey":6,"Tunisia":5,"Trinidad and Tobago":28,"Tonga":23,"Togo":12,"Timor-Leste":33,"Thailand":17,"Tanzania":14,"Taiwan":41,"Syria":4,"Sweden":8,"Suriname":28,"Sudan":3,"Sri Lanka":16,"Spain":9,"South Korea":41,"South Africa":14,"Somalia":3,"Somaliland":3,"Solomon Is.":21,"Slovenia":39,"Singapore":17,"Sierra Leone":12,"Seychelles":14,"Senegal":11,"Saudi Arabia":3,"São Tomé and Principe":12,"Samoa":23,"St. Vin. and Gren.":28,"Saint Lucia":28,"St. Kitts and Nevis":28,"Russia":8,"Romania":6,"Qatar":0,"Portugal":11,"Poland":8,"Philippines":18,"Peru":26,"Papua New Guinea":37,"Panama":28,"Palau":37,"Pakistan":1,"Oman":1,"Norway":7,"North Korea":41,"Nigeria":12,"Nicaragua":29,"New Zealand":36,"Niue":23,"Cook Is.":23,"Netherlands":7,"Aruba":28,"Curaçao":28,"Nauru":21,"Namibia":13,"Mozambique":14,"Morocco":11,"W. Sahara":11,"Montenegro":39,"Monaco":5,"Mexico":29,"Mauritius":14,"Mauritania":11,"Malta":39,"Maldives":2,"Malaysia":17,"Madagascar":14,"Lithuania":8,"Libya":5,"Liberia":12,"Lebanon":4,"Latvia":8,"Kuwait":0,"Kiribati":20,"Kenya":14,"Jordan":4,"Japan":19,"Jamaica":28,"Italy":39,"Israel":4,"Palestine":4,"Ireland":9,"Iraq":0,"Iran":0,"Indonesia":33,"India":2,"Iceland":10,"Honduras":29,"Haiti":28,"Guyana":28,"Guinea-Bissau":11,"Guinea":12,"Guatemala":29,"Grenada":28,"Greece":4,"Ghana":12,"Germany":7,"Georgia":6,"Gambia":11,"Gabon":12,"France":9,"St. Pierre and Miquelon":30,"Wallis and Futuna Is.":23,"St-Martin":28,"St-Barthélemy":28,"Fr. Polynesia":23,"New Caledonia":21,"Fr. S. Antarctic Lands":15,"Åland":8,"Finland":8,"Fiji":21,"Estonia":8,"Eritrea":3,"Eq. Guinea":12,"El Salvador":29,"Egypt":4,"Ecuador":28,"Dominican Rep.":28,"Dominica":28,"Djibouti":3,"Greenland":10,"Faeroe Is.":31,"Denmark":8,"N. Cyprus":4,"Cyprus":4,"Cuba":29,"Croatia":39,"Côte d'Ivoire":12,"Costa Rica":28,"Dem. Rep. Congo":12,"Congo":12,"Comoros":14,"Colombia":28,"China":41,"Macao":18,"Hong Kong":18,"Chile":34,"Cabo Verde":11,"Canada":30,"Cameroon":12,"Cambodia":17,"Myanmar":16,"Bulgaria":6,"Brunei":18,"Brazil":27,"Bosnia and Herz.":39,"Benin":12,"Belize":29,"Belgium":7,"Barbados":28,"Bangladesh":16,"Bahrain":0,"Bahamas":28,"Australia":36,"Indian Ocean Ter.":33,"Heard I. and McDonald Is.":15,"Norfolk Island":36,"Ashmore and Cartier Is.":33,"Argentina":34,"Antigua and Barb.":28,"Angola":12,"Algeria":5,"Albania":39,"Sint Maarten":28};

type Ship={fromZone?:number;owner:string;port:string;kind:string;capt:number;ready:number;zone:number;start:number;x:number;y:number;hp?:number;sunk?:boolean;sunkAt?:number};
const shipbook:Record<string,[string,number]>={war:["ناو جنگی",20],cargo:["ترابری",12],carrier:["ناو هواپیمابر",48],sub:["زیردریایی",24],dock:["اسکله تجاری",18]};
const shipMaterials:Record<string,{steel:number;coal:number;aluminum:number;fuel:number}>={dock:{steel:10,coal:4,aluminum:0,fuel:0},cargo:{steel:8,coal:2,aluminum:1,fuel:0},sub:{steel:16,coal:3,aluminum:4,fuel:3},war:{steel:12,coal:2,aluminum:2,fuel:2},carrier:{steel:24,coal:4,aluminum:8,fuel:5}};
const admirals=["دریادار راد","دریادار کیان","دریادار مهر"];
type FrontLine={id:string;own:string;enemy:string;ownSite:number;enemySite:number;ownOwner:string;enemyOwner:string;segments:number;friendlyTroops:number;enemyTroops:number;progress:number;active:boolean;remaining:number;status:string};
type Room=CoalitionState & {campaign?:Campaign;fronts?:FrontLine[];wings?:Record<string,Squadron>;field?:Record<string,Soldier>;fleet?:Record<string,Ship>;money?:number;sea?:Record<string,[string,number,"blockade"|"escort"]>;zones?:Record<string,[string|null,number,number?]>;cover?:Record<string,[string,number]>;fuel?:number;moves:Record<string,Movement>;neutral:Record<string,number>;neutralHp?:Record<string,number>;rate:number;host:string;online:string[];elapsed:number;received:number;pin:string;me:string;players:string[];turn:number;ready:string[];board:Record<string,[string,number,number?]>;report:[string,string,string|null,number,number?,(Task|"intercepted")?,string?,number?,number?][];winner:string|null;wait:number};
type FrontSegment={key:string;x1:number;y1:number;x2:number;y2:number};
const FRONT_GEOMETRY=(()=>{
 const geometry=new Map<string,FrontSegment[]>(),seen=new Set<string>();
 for(const [from,neighbors] of Object.entries(edges)){
  const a=from.split(":")[0];
  for(const [to,coords] of Object.entries(neighbors)){
   const b=to.split(":")[0];if(a===b)continue;
   const countryKey=pair(a,b),edgeKey=pair(from,to);
   if(seen.has(edgeKey))continue;
   const reverse=edges[to]?.[from];if(!reverse)continue;
   seen.add(edgeKey);
   const rows=geometry.get(countryKey)??[];
   rows.push({key:edgeKey,x1:reverse[0],y1:reverse[1],x2:coords[0],y2:coords[1]});
   geometry.set(countryKey,rows);
  }
 }
 return geometry;
})();
const teamColors=["#47bda2","#de795d","#8c92ec","#e1b452","#d480b9","#61bce8"];
const shortId=()=>crypto.randomUUID().replaceAll("-","");
function useMatch(){
  const [room,setRoom]=useState<Room|null>(null);
  const [lobby,setLobby]=useState(true);
  const [tanks,setTanks]=useState(0),[guns,setGuns]=useState(0);
  useEffect(()=>{setTanks(0);setGuns(0)},[room?.pin,!!room?.turn]);
  const [pin,setPin]=useState("");
  const [nation,setNation]=useState("Germany");
  const [source,setSource]=useState("");
  const [base,setBase]=useState(0);
  const [count,setCount]=useState(6);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const ticket=useRef("");
  const version=useRef(0);
  const pending=useRef(false);
  const autoJoinAttempted=useRef("");
  useEffect(()=>{
    const code=new URLSearchParams(location.search).get("room")?.toUpperCase();
    const saved=localStorage.getItem("world-last-room");
    if(code&&/^[A-F0-9]{12}$/.test(code)){setPin(code);setLobby(true);}
    else if(saved)setPin(saved);
  },[]);
  async function send(action:string,target="",value=count,city=0,shipPort="",xy?:[number,number]){
    if(action==="poll"&&pending.current)return;
    if(action!=="poll"&&busy)return;
    const serial=++version.current;
    pending.current=true;
    if(action!=="poll"){setBusy(true);setNote("");}
    try{
      const code=action==="create"?"":room?.pin||pin.trim().toUpperCase();
      const key=ticket.current||(code&&localStorage.getItem("world-ticket-"+code))||shortId();
      const url=process.env.NEXT_PUBLIC_SUPABASE_URL,api=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if(!url||!api)throw Error();
      const request=(rpc:string)=>fetch(url+"/rest/v1/rpc/"+rpc,{method:"POST",
        headers:{apikey:api,"Content-Type":"application/json"},
        signal:AbortSignal.timeout(14000),
        body:JSON.stringify({action,pin:code,ticket:key,nation,origin:shipPort||source,destination:target,amount:["offer","accept","market","construct","train","trainset","rail","dispatch","template","commander","marshal","design","service","aircraft","raid","strike","patrol","muster","build","speed","side","goal","order","armor","landing"].includes(action)?value:0,expected:room?.turn??-1,...((rpc==="world_field_v8"||rpc==="world_ocean_v7"||rpc==="world_command_v5"||rpc==="world_coalition_v6")?{base,city,tanks:xy?Math.round(xy[0]*(["design","template"].includes(action)?1:1000)):action==="order"?tanks:0,guns:xy?Math.round(xy[1]*(["design","template"].includes(action)?1:1000)):action==="order"?guns:0}:{}),...((rpc==="world_air_v3"||rpc==="world_fleet_v4")?{base,city}:{})})});
      let res=await request(!room||room.field?"world_field_v8":room.fleet?"world_ocean_v7":room.teams?"world_coalition_v6":room.comms?"world_command_v5":room.sea?"world_fleet_v4":room.zones?"world_air_v3":room.moves?"world_live_v2":"world_orders_v1");
      let data=await res.json();
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_ocean_v7");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_coalition_v6");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_command_v5");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_fleet_v4");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_air_v3");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_live_v2");data=await res.json();}
      if(!room&&action==="join"&&data.message==="missing"){res=await request("world_orders_v1");data=await res.json();}
      if(serial!==version.current)return;
      if(!res.ok){
        const messages:Record<string,string>={target45:"همهٔ محورها باید به یک حریف غیرمتحد برسند.",engaged45:"فرمانده هنوز درگیر است. تا پایان حرکت یا نبرد صبر کن.",plan44:"نام، فرماندهان و مسیر سپاه را بررسی کن.",rally44:"شهر تجمع باید در اختیار خودت باشد.",busy44:"این فرمانده در سپاه دیگری است.",declare:"ابتدا به کشور کنترل‌کنندهٔ هدف اعلام جنگ کن.",adjacent:"ابتدا به شهر هم‌مرز برو. در پنجره جبهه، همسایه‌ها را ببین.",countdown:"مهلت آماده‌سازی جنگ تمام نشده است.",foothold:"قبل از پایتخت یک شهر دیگر را بگیر.",waterway:"مسیر آبی پیوسته وجود ندارد.",beach:"مقصد پیاده‌سازی باید شهر بندری باشد.",stock:"موجودی یا ظرفیت انبار کافی نیست.",site:"شهر در اختیار شما نیست، صف آن پر است یا ساحل ندارد.",maxlevel:"بالاترین سطح ساخته شده است.",blueprint:"نام و بودجهٔ ۸ امتیازی را بررسی کن.",treaty:"وضعیت جنگ یا اتحاد اجازهٔ این پیمان را نمی‌دهد.",deployed:"ابتدا عملیات جاری دو طرف باید تمام شود.",subject:"کشور شما تسلیم شده است.",choose:"نیروی در حال حرکت یا غیرفعال را از انتخاب خارج کن.",samebase:"برای حمله نیروهای یک کشور را انتخاب کن.",fieldlimit:"حداکثر ۴۸ یگان مستقل مجاز است.",generals:"حداکثر ۸ فرمانده برای هر کشور مجاز است.",skillpoints:"برای ارتقای مهارت، فرمانده باید از نبرد تجربه و امتیاز مهارت کسب کند.",skillcap:"این مهارت به حداکثر سطح ۵ رسیده است.",airbase:"برای تولید جنگنده در شهر انتخاب‌شده کارخانه بساز.",airlimit:"هر کشور حداکثر ۶ اسکادران دارد و همهٔ جایگاه‌ها پر شده‌اند.",yard:"مرکز یک کشور ساحلی را بگیر.",shiplimit:"ظرفیت ناوگان پر است.",cash:"اعتبار کافی نیست.",ship:"شناور یا محدوده را عوض کن.",transport:"ترابری آماده با ظرفیت کافی در مبدأ لازم است.",dock:"این بندر اسکله دارد.",humans:"حداقل دو بازیکن واقعی لازم است.",rivals:"حداقل دو طرف مستقل لازم است.",formation:"حداقل یک پیاده در ستون لازم است.",slow:"بین دو پیام یک ثانیه صبر کن.",unready:"همهٔ مهمان‌ها باید آنلاین و آماده باشند.",coast:"هر دو کشور باید پایگاه ساحلی داشته باشند.",sea_required:"برای عبور از دریا پیاده‌سازی را انتخاب کنید.",naval_limit:"هر دو ناوگروه در مأموریت هستند.",target:"برای گشت شهر خودی و برای حمله شهر غیرخودی انتخاب کن.",fuel:"سوخت کافی نیست.",wing:"اسکادران آماده نیست. سلامت، سوخت و زمان بازگشت را بررسی کنید.",air_target:"هدف دریایی در دسترس نیست.",wings:"هر سه اسکادران در پرواز هستند.",late:"فرصت فراخوان تمام شده.",limit:"حداکثر ۸ عملیات هم‌زمان مجاز است.",missing:"کد اتاق اشتباه است یا اتاق منقضی شده.",closed:"اتاق پر است یا بازی شروع شده.",occupied:"این کشور قبلاً انتخاب شده است.",waiting:"هنوز زمان این اقدام نرسیده.",stale:"نوبت تغییر کرده یا دستور قبلاً ثبت شده.",invalid:"مقصد یا تعداد نیرو معتبر نیست. یک یگان در مبدأ نگه دارید."};
        if(room?.comms&&data.message==="missing"){exit();setNote("عضویت شما پایان یافت یا اتاق منقضی شد.");return;}
        setNote(messages[data.message]||"اتصال به اتاق برقرار نشد.");return;
      }
      const next={...data,received:performance.now()} as Room;
      ticket.current=key;
      localStorage.setItem("world-ticket-"+next.pin,key);localStorage.setItem("world-last-room",next.pin);
      setPin(next.pin);setRoom(next);
      if(!room){setSource(next.me);setLobby(true);history.replaceState(null,"",location.pathname+"?room="+next.pin);}
      if(room?.turn&&!next.turn||next.teams&&next.winner&&!room?.winner)setLobby(true);
      if(action==="sail"||action==="build")setNote(action==="sail"?"ناو اعزام شد.":"ساخت آغاز شد.");
      if(["assault","return","muster","march"].includes(action))setNote(action==="muster"?"نیرو در مرکز مستقر شد.":"فرمان ثبت شد.");
      if(action==="ping")setNote("نشان فقط برای هم‌تیمی‌ها ارسال شد.");
      if(action==="signal")setNote("موقعیت برای همهٔ اتاق ارسال شد.");
      if(action==="poll")setNote(n=>n.startsWith("ارتباط")?"":n);
      if(["offer","accept","canceldeal","stance","market","construct","train","template","commander","marshal","assign","design","policy","truce","declare","tradepact","alliance","stage"].includes(action))setNote(action==="stage"?"حرکت به خط مرزی آغاز شد.":action==="marshal"?"فرمانده جدید استخدام شد.":action==="assign"?"یگان‌ها به فرمانده تخصیص یافتند.":"در اتاق ثبت شد.");
      if(action==="corps")setNote("دستور سپاه ثبت شد.");
      if(action==="service")setNote("بازسازی اسکادران آغاز شد.");
      if(action==="aircraft")setNote("تولید اسکادران آغاز شد؛ ۱۲ ساعت دیگر آمادهٔ پرواز است.");
      if(["order","pass","raid","strike","patrol","armor","recall","blockade","landing","escort"].includes(action))setNote(action==="recall"?"نیروها برگشتند.":"دستور ثبت شد.");
      if(next.turn>0&&!room?.turn){setLobby(false);setNote("");}
      const keep=base?next.zones?.[source+":"+base]?.[0]===next.me:next.board[source]?.[0]===next.me;
      if(!keep){
        const own=Object.keys(next.board).find(k=>next.board[k][0]===next.me);
        const other=Object.keys(next.zones??{}).find(k=>next.zones?.[k][0]===next.me)?.split(":");
        setBase(own?0:Number(other?.[1]??0));setSource(own??other?.[0]??"");
      }
    return true;
    }catch{if(serial===version.current)setNote("ارتباط با سرور قطع شد. دوباره تلاش کنید.");}
    finally{if(serial===version.current){pending.current=false;setBusy(false);}}
  }
  useEffect(()=>{
    const code=pin.trim().toUpperCase();
    if(room||! /^[A-F0-9]{12}$/.test(code)||autoJoinAttempted.current===code)return;
    if(!localStorage.getItem("world-ticket-"+code))return;
    autoJoinAttempted.current=code;
    void send("join");
  },[pin,room?.pin,send]);
  const poll=useRef(()=>{});
  useEffect(()=>{poll.current=()=>{if(!document.hidden)void send("poll");};});
  useEffect(()=>{if(!room?.pin||(room.winner&&!room.comms))return;const t=setInterval(()=>poll.current(),room.winner?4000:room.moves?1250:3500);const refresh=()=>poll.current();document.addEventListener("visibilitychange",refresh);return()=>{clearInterval(t);document.removeEventListener("visibilitychange",refresh);};},[room?.pin,room?.winner,!!room?.comms]);
  function exit(){setBase(0);setSource("");version.current++;pending.current=false;ticket.current="";setRoom(null);setLobby(true);setBusy(false);setNote("");history.replaceState(null,"",location.pathname);}
  return {tanks,guns,setTanks,setGuns,base,setBase,room,lobby,setLobby,pin,setPin,nation,setNation,source,setSource,count,setCount,note,setNote,busy,send,exit};
}

export default function WorldCommandPage() {
  const net=useMatch();const {room}=net;const tacticalTime=useHours(room);
  const [rosterOpen,setRosterOpen]=useState(true);
  const [borderPlacementMode,setBorderPlacementMode]=useState(false);
  const [panel,showPanel]=useState<number|null>(null),[borders,showBorders]=useState(true);
  useEffect(()=>{showPanel(null);setRosterOpen(true);setBorderPlacementMode(false)},[room?.pin]);
  const [message,setMessage]=useState("");
  const [radioOpen,setRadioOpen]=useState(false);
  const [gallery,setGallery]=useState(false);
  const [readTime,setReadTime]=useState(0);
  const latestTime=room?.comms?.[0]?.[3]??0;
  useEffect(()=>{setMessage("");setRadioOpen(false);setReadTime(0)},[room?.pin]);
  useEffect(()=>{if(net.lobby||radioOpen)setReadTime(latestTime)},[net.lobby,radioOpen,latestTime]);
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
  const [designs,setDesigns]=useState<Blueprint[]>([]);
  const [draft,setDraft]=useState<Blueprint>(presets[3]);
  const [designing,setDesigning]=useState(false);
  const [designNote,setDesignNote]=useState("");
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
    fetch("/atlas/map.json")
      .then(r=>{if(!r.ok)throw new Error("map");return r.json();})
      .then(data=>{if(active)setCountries(buildCountries(data as Topology));})
      .catch(()=>{if(active)setLoadError("بارگذاری نقشه جهان ناموفق بود. اتصال اینترنت را بررسی و صفحه را تازه‌سازی کنید.");});
    return()=>{active=false;};
  },[]);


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
        if(Array.isArray(saved.designs))setDesigns(saved.designs.filter((v):v is Blueprint=>!!v&&typeof v.name==="string"&&v.units&&kinds.every(k=>Number.isInteger(v.units[k])&&v.units[k]>=0&&v.units[k]<=15)&&kinds.reduce((n,k)=>n+v.units[k],0)<=15).slice(0,6));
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
      window.localStorage.setItem("kingdoms-of-war-save-v1",JSON.stringify({player,selected,factories,powerPlants,farms,army,treasury,day,economyByCountry,diplomaticDeals,atWarWith,conqueredCountries,occupationPolicies,unrestByCountry,territoryDevelopment,provinceManagement,domesticUnrest,commanders,designs,fronts,aiByCountry,aiWars,aiOccupiedBy}));
    }catch(error){console.warn("Save data could not be stored",error);}
  },[saveLoaded,player,selected,factories,powerPlants,farms,army,treasury,day,economyByCountry,diplomaticDeals,atWarWith,conqueredCountries,occupationPolicies,unrestByCountry,territoryDevelopment,provinceManagement,domesticUnrest,commanders,designs,fronts,aiByCountry,aiWars,aiOccupiedBy]);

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
    if(room||!speed||!saveLoaded||!countries.length)return;
    const id=window.setInterval(()=>tick.current(),60000/speed);
    return ()=>window.clearInterval(id);
  },[speed,saveLoaded,countries.length,room?.pin]);

  const current=countries.find(c=>c.name===selected);
  const arrivedAttackers=commanders.filter(c=>c.order==="attack"&&c.frontCountry===selected&&c.positionCountry===selected&&commanderSize(c)>0);
  const selectedApiName=countryAliases[selected]??selected;
  const currentInfo=getCountryInfo(selected,countryFacts);
  const currentEconomy=economyByCountry[selected]??makeEconomy(selected,currentInfo);
  const formatNumber=(value:number)=>value?new Intl.NumberFormat("fa-IR").format(Math.round(value)):"—";
  const filtered=useMemo(()=>countries.filter(c=>(continent==="همه قاره‌ها"||continentOf(c)===continent)&&((faNames[c.name]??c.name).toLowerCase().includes(query.toLowerCase())||c.name.toLowerCase().includes(query.toLowerCase()))),[countries,query,continent]);
  const mapCountries=useMemo(()=>continent==="همه قاره‌ها"?countries:countries.filter(c=>continentOf(c)===continent),[countries,continent]);
  const mapView={x:(1200-1200/zoom)/2+pan.x,y:(600-600/zoom)/2+pan.y,width:1200/zoom,height:600/zoom};
  const visibleCountries=useMemo(()=>mapCountries.filter(({bounds:[left,top,right,bottom]})=>right>=mapView.x&&left<=mapView.x+mapView.width&&bottom>=mapView.y&&top<=mapView.y+mapView.height),[mapCountries,zoom,pan]);
  const mapViewBox=mapView.x+" "+mapView.y+" "+mapView.width+" "+mapView.height;
  const [showCities,setShowCities]=useState(true);
  const [show3DUnits,setShow3DUnits]=useState(true),[threeReady,setThreeReady]=useState(false);
  const [atlas,setAtlas]=useState<Atlas>({});
  const [theater,setTheater]=useState(true);
  const [objective,setObjective]=useState<{country:string;i:number}>({country:"",i:0});
  const [task,setTask]=useState<Task>("order");
  const [flightSlot,setFlightSlot]=useState(1),[raidId,setRaidId]=useState("");
  useEffect(()=>{setTask("order");setFlightSlot(1);setRaidId("");},[room?.pin,!!room?.turn]);
  function openAir(order:"strike"|"raid"){
    setTab("map");setTheater(true);setFieldMode(false);setOcean(false);setIntel(false);setRadioOpen(false);
    setTask(order);net.setNote("");
    requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector(".air-hangar")?.scrollIntoView({block:"center"})));
  }
  const [wingTask,setWingTask]=useState<Wing>("escort");
  const [airLeader,setAirLeader]=useState("");
  const [mapError,setMapError]=useState(false);
  useEffect(()=>{fetch("/atlas/objectives-v1.json").then(r=>r.json()).then(setAtlas).catch(()=>setMapError(true));},[]);
  const [wide,setWide]=useState(false);
  const [relief,setRelief]=useState(true);
  const [rivers,setRivers]=useState<string[]>([]);
  const [intel,setIntel]=useState(false);
  const [water,setWater]=useState(true);
  useEffect(()=>{
    if(window.innerWidth>=1050){setWide(true);setIntel(false);}else setTheater(false);
    fetch("/atlas/rivers.json").then(r=>r.json()).then(setRivers).catch(()=>setWater(false));
  },[]);
  const points=useMemo(()=>new Map(countries.map(c=>[c.name,[(c.center[0]+180)*10/3,(90-c.center[1])*10/3] as [number,number]])),[countries]);
  const [mode,setMode]=useState<"attack"|"defend"|"auto">("auto");
  const [hint,setHint]=useState("");
  const {frame,px,cities,failed}=useAtlas(zoom,pan,showCities);
  const pointers=useRef(new Map<number,[number,number]>());
  const lastDistance=useRef(0);
  const bound=(x:number,y:number,z:number)=>({x:Math.max(-600+600/z,Math.min(600-600/z,x)),y:Math.max(-300+300/z,Math.min(300-300/z,y))});
  const zoomBy=(factor:number,cx?:number,cy?:number)=>{
    const next=Math.min(512,Math.max(1,zoom*factor));
    const rect=frame.current?.getBoundingClientRect();
    const offX=rect&&cx!==undefined?cx-rect.left-rect.width/2:0;
    const offY=rect&&cy!==undefined?cy-rect.top-rect.height/2:0;
    setZoom(next);setPan(bound(pan.x+offX*px*(1-zoom/next),pan.y+offY*px*(1-zoom/next),next));
  };
  const handleMapWheel=(e:React.WheelEvent<HTMLDivElement>)=>zoomBy(e.deltaY<0?1.28:1/1.28,e.clientX,e.clientY);
  const point=(x:number,y:number):[number,number]=>{
    const rect=frame.current!.getBoundingClientRect();
    return [600+pan.x+(x-rect.left-rect.width/2)*px,300+pan.y+(y-rect.top-rect.height/2)*px];
  };
  const [ocean,setOcean]=useState(false);
  const [fieldMode,setFieldMode]=useState(false),[troops,setTroops]=useState<string[]>([]),[batch,setBatch]=useState(1);
  const [box,setBox]=useState<number[]|null>(null);
  const [newMarshalName,setNewMarshalName]=useState("");
  const [selectedArmyCommander,setSelectedArmyCommander]=useState("");
  const chosen=troops.filter(id=>room?.field?.[id]?.owner===room?.me&&!!room?.field?.[id]);
  const tacticalUnits=useMemo<TacticalUnit[]>(()=>{
    if(!room?.turn)return [];
    const units:TacticalUnit[]=[],scale=Math.min(1.75,Math.max(1.05,1.05+Math.log2(zoom)*.1));
    if(room.field&&(fieldMode||zoom>=7)){
      const stack=new Map<string,number>(),counts=new Map<string,number>();
      for(const u of Object.values(room.field)){const key=u.x+","+u.y;counts.set(key,(counts.get(key)??0)+1);}
      for(const [id,u] of Object.entries(room.field).sort(([a],[b])=>a.localeCompare(b))){
        const moving=tacticalTime<u.due,f=moving?Math.max(0,Math.min(1,(tacticalTime-u.start)/(u.due-u.start))):1;
        const sx=u.x0??u.x,sy=u.y0??u.y,x=sx+(u.x-sx)*f,y=sy+(u.y-sy)*f,key=u.x+","+u.y;
        const slot=stack.get(key)??0;stack.set(key,slot+1);
        const count=counts.get(key)??1,columns=Math.min(6,count-6*Math.floor(slot/6));
        const spacing=Math.min(miniatureScale(zoom),count>12?1:count>4?1.24:1.88);
        const dx=(slot%6-(columns-1)/2)*56*spacing,dy=(-31-57*Math.floor(slot/6))*spacing;
        const dxMove=u.x-sx,dyMove=u.y-sy,heading=moving?Math.atan2(-dxMove,-dyMove):0;
        const kind:TacticalUnitKind=u.kind==="tank"?"tank":u.kind==="at"?"antiTank":"infantry";
        units.push({id:"field:"+id,kind,x:x+dx*px,y:y+dy*px,heading,color:banner(room,u.owner),selected:chosen.includes(id),moving,scale:spacing*.89,health:u.hp??100});
      }
    }
    for(const [id,ship] of Object.entries(room.fleet??{})){
      if(ship.zone<0||!waters[ship.zone])continue;
      const trip=route(departure(ship),ship.zone);if(!trip)continue;
      const f=ship.ready<=tacticalTime?1:Math.max(0,Math.min(1,(tacticalTime-ship.start)/(ship.ready-ship.start)));
      if(f===1&&ocean&&theater)continue;
      const pos=sailAt(trip,f);
      const kind:TacticalUnitKind=ship.kind==="carrier"?"carrier":ship.kind==="sub"?"sub":ship.kind==="cargo"?"cargo":"ship";
      units.push({id:"fleet:"+id,kind,x:pos.x,y:pos.y,heading:Math.atan2(-pos.dx,-pos.dy),color:banner(room,ship.owner),moving:f<1&&!ship.sunk&&!!room.rate,scale:Math.min(1.07,scale*.76),health:ship.hp??100,destroyed:!!ship.sunk});
    }
    for(const [id,m] of Object.entries(room.moves??{})){
      const start=atlas[m.src]?.[m.base??0],finish=atlas[m.dst]?.[m.city??0],bySea=navalTask(m.kind);
      const a:[number,number]|undefined=m.roster?[m.x!,m.y!]:bySea?harbor(m.src):room.zones&&start?pointOf(start):points.get(m.src);
      const b:[number,number]|undefined=m.aim??(bySea&&!m.fighting?harbor(m.dst):room.zones&&finish?pointOf(finish):points.get(m.dst));
      if(!a||!b)continue;
      const f=m.fighting?1:Math.max(0,Math.min(1,(tacticalTime-m.start)/(m.due-m.start)));
      const dx=b[0]-a[0],dy=b[1]-a[1],x=a[0]+dx*f,y=a[1]+dy*f,heading=Math.atan2(-dx,-dy),flying=flightTask(m.kind);
      if(flying){units.push({id:"move:"+id+":air",kind:"fighter",x,y,heading,health:m.wing?m.hp:100,color:banner(room,m.owner),moving:f<1&&!!room.rate,altitude:34+Math.sin(f*Math.PI)*26,scale:Math.min(1.35,scale*.95)});continue;}
      if(bySea&&!m.fighting){const trip=route(m.src,m.dst);if(!trip)continue;const pos=sailAt(trip,f);
      units.push({id:"move:"+id+":sea",kind:m.kind==="landing"?"cargo":"ship",x:pos.x,y:pos.y,heading:Math.atan2(-pos.dx,-pos.dy),color:banner(room,m.owner),moving:f<1,scale:Math.min(1.35,scale*1.08)});continue;}
      const models:Model[]=m.roster??(m.kind==="armor"?["tank"]:m.tanks?["tank","rifle"]:["rifle"]),count=Math.min(m.units,4);
      models.slice(0,count).forEach((model,i)=>{
        const kind:TacticalUnitKind=model==="tank"?"tank":model==="at"?"antiTank":"infantry";
        units.push({id:"move:"+id+":"+i,kind,x:x+(i-(count-1)/2)*23*px,y:y+(i%2)*13*px,heading,color:banner(room,m.owner),moving:f<1,scale});
      });
    }
    for(const j of returningFlights(room.wings,atlas,tacticalTime)){
      units.push({id:"return:"+j.key,kind:"fighter",x:j.x,y:j.y,heading:-j.angle-Math.PI/2,
        color:banner(room,j.owner),moving:!!room.rate,altitude:j.orbit?44:35,health:j.hp,bank:j.orbit?.35:0,scale:Math.min(1.35,scale*.95)});
    }
    return units.map(u=>({...u,scale:(u.scale??1)*px,altitude:(u.altitude??0)*px}));
  },[room,tacticalTime,fieldMode,zoom,chosen,atlas,points,px,ocean,theater]);
  const tacticalEffects=useMemo<TacticalEffect[]>(()=>{
    if(!room?.turn||!room.rate)return [];
    const effects:TacticalEffect[]=[];
    for(const [key,s] of Object.entries(room.wings??{})){
      if(!s.arrival||!s.dst||s.kind==="patrol"||s.result==="در مسیر"||s.result?.startsWith("هدف")||tacticalTime<s.arrival||tacticalTime-s.arrival>4)continue;
      const dest=atlas[s.dst]?.[s.city??0],aim=s.aim??(dest&&pointOf(dest));
      if(aim)effects.push({id:"impact:"+key+":"+s.arrival,kind:s.result==="رهگیری شد"||s.result==="سقوط"?"air":s.kind==="raid"?"naval":"ground",impact:true,x:aim[0],y:aim[1],heading:0,color:banner(room,key.split(":")[0]),intensity:3});
    }
    const activeShips=Object.values(room.fleet??{}).filter(ship=>ship.zone>=0&&ship.ready<=tacticalTime&&!ship.sunk&&(ship.hp??100)>0);
    for(const zone of new Set(activeShips.map(ship=>ship.zone))){
      const group=activeShips.filter(ship=>ship.zone===zone),attacker=group.find(ship=>group.some(other=>!allied(room,ship.owner,other.owner)&&(!room.campaign||room.campaign.wars[pair(ship.owner,other.owner)]<=tacticalTime)));
      if(attacker&&waters[zone])effects.push({id:"naval-zone:"+zone,kind:"naval",x:waters[zone][1],y:waters[zone][2],heading:0,color:banner(room,attacker.owner),intensity:Math.min(3,Math.max(1,group.length))});
    }
    for(const [id,m] of Object.entries(room.moves??{})){
      const start=atlas[m.src]?.[m.base??0],finish=atlas[m.dst]?.[m.city??0],bySea=navalTask(m.kind);
      const a:[number,number]|undefined=m.roster?[m.x!,m.y!]:bySea?harbor(m.src):room.zones&&start?pointOf(start):points.get(m.src);
      const b:[number,number]|undefined=m.aim??(bySea&&!m.fighting?harbor(m.dst):room.zones&&finish?pointOf(finish):points.get(m.dst));
      if(!a||!b)continue;
      const targetOwner=room.zones?.[m.dst+":"+(m.city??0)]?.[0]??room.board[m.dst]?.[0];
      const enemy=m.kind==="raid"||!allied(room,targetOwner,m.owner);
      if(!enemy||!(m.fighting||m.due-tacticalTime<3))continue;
      const dx=b[0]-a[0],dy=b[1]-a[1],f=m.fighting?1:Math.max(0,Math.min(1,(tacticalTime-m.start)/(m.due-m.start)));
      const kind:TacticalEffect["kind"]=flightTask(m.kind)?"air":bySea?"naval":"ground";
      effects.push({
        id:"battle:"+id,kind,x:a[0]+dx*f,y:a[1]+dy*f,
        heading:Math.atan2(-dy/Math.cos(38*Math.PI/180),dx),
        color:banner(room,m.owner),intensity:Math.min(3,Math.max(1,Math.ceil(m.units/4)))
      });
      if(effects.length>=12)break;
    }
    return effects;
  },[room,tacticalTime,atlas,points]);
  const heardAudioEffects=useRef<Set<string>>(new Set());
  const movingAudioUnits=useRef<Set<string>>(new Set());
  useEffect(()=>{
    for(const effect of tacticalEffects){
      if(heardAudioEffects.current.has(effect.id))continue;
      heardAudioEffects.current.add(effect.id);
      if(effect.kind==="air")emitWarAudio(effect.impact?"air-impact":"air-fire");
      else if(effect.kind==="naval")emitWarAudio(effect.impact?"naval-impact":"naval-fire");
      else emitWarAudio(effect.impact?"ground-impact":"ground-fire");
    }
    if(heardAudioEffects.current.size>160)heardAudioEffects.current=new Set(Array.from(heardAudioEffects.current).slice(-80));
  },[tacticalEffects]);
  useEffect(()=>{
    const next=new Set<string>();
    for(const unit of tacticalUnits){
      if(!unit.moving)continue;
      next.add(unit.id);
      if(movingAudioUnits.current.has(unit.id))continue;
      if(unit.kind==="fighter")emitWarAudio("air-pass");
      else if(["ship","carrier","sub","cargo"].includes(unit.kind))emitWarAudio("naval-move");
      else emitWarAudio("move-ground");
    }
    movingAudioUnits.current=next;
  },[tacticalUnits]);
  const toggleUnit=(id:string,add:boolean)=>{setTroops(add?chosen.includes(id)?chosen.filter(k=>k!==id):[...chosen,id]:[id]);net.setNote("");emitWarAudio("select-ground")};
  useEffect(()=>{setTroops([]);setFieldMode(false);setBox(null);setSelectedArmyCommander("");setNewMarshalName("");},[room?.pin,!!room?.turn]);
  const startMapDrag=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(e.button!==0||(e.target as Element).closest(".command-pocket,.field-piece,.war-log,button,input,select"))return;
    if(fieldMode&&room?.field&&!e.altKey){e.currentTarget.setPointerCapture(e.pointerId);setBox([e.clientX,e.clientY,e.clientX,e.clientY]);return;}
    if((e.target as Element).closest(".site-flag"))return;
    if((e.target as Element).closest("button,select,input,.ops-dock,.world-map-controls,.world-unit-sprite,.net-marker,.front-deploy-hit"))return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId,[e.clientX,e.clientY]);
    moved.current=false;
    if(pointers.current.size>1){moved.current=true;setIsDrawingOrder(false);setTacticalDraft([]);dragStart.current=null;return;}
    dragStart.current={x:e.clientX,y:e.clientY,panX:pan.x,panY:pan.y};
    if(tacticalCommander&&!room){setIsDrawingOrder(true);setTacticalDraft([point(e.clientX,e.clientY)]);}
  };
  const moveMapDrag=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(box){setBox([box[0],box[1],e.clientX,e.clientY]);return;}
    if(!pointers.current.has(e.pointerId))return;
    pointers.current.set(e.pointerId,[e.clientX,e.clientY]);
    if(pointers.current.size===2){
      const [a,b]=Array.from(pointers.current.values()),d=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(lastDistance.current>0)zoomBy(d/lastDistance.current,(a[0]+b[0])/2,(a[1]+b[1])/2);
      lastDistance.current=d;return;
    }
    const start=dragStart.current;if(!start)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(Math.hypot(dx,dy)>5)moved.current=true;
    if(isDrawingOrder){const p=point(e.clientX,e.clientY);setTacticalDraft(prev=>[...prev.slice(-70),p]);return;}
    if(moved.current)setPan(bound(start.panX-dx*px,start.panY-dy*px,zoom));
  };
  const stopMapDrag=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(box){
      setBox(null);if(e.type==="pointercancel")return;
      const [x,y]=box,X=e.clientX,Y=e.clientY;
      if(Math.hypot(X-x,Y-y)<5){
        const el=document.elementFromPoint(X,Y)?.closest("[data-place]");
        const name=el?.getAttribute("data-place");if(name)pick(name,Number(el?.getAttribute("data-city")??0));
        return;
      }
      const list=Array.from(e.currentTarget.querySelectorAll<SVGGElement>("[data-squad]")).filter(el=>{
        const r=el.getBoundingClientRect(),a=r.x+r.width/2,b=r.y+r.height/2;
        return a>=Math.min(x,X)&&a<=Math.max(x,X)&&b>=Math.min(y,Y)&&b<=Math.max(y,Y);
      }).map(el=>el.dataset.squad!);
      setTroops(e.shiftKey?Array.from(new Set([...chosen,...list])):list);net.setNote("");return;
    }
    if(!pointers.current.delete(e.pointerId))return;
    lastDistance.current=0;
    const active=dragStart.current;
    dragStart.current=null;setTacticalDraft([]);setIsDrawingOrder(false);
    if(!active||e.type==="pointercancel"||(moved.current&&!isDrawingOrder))return;
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-place]");
    const target=hit?.getAttribute("data-place");
    if(target&&hit?.hasAttribute("data-city"))pick(target,Number(hit.getAttribute("data-city")));
    if(!target){if(tacticalCommander)setHint("روی خاک کشور مقصد بزنید.");return;}
    chooseCountry(target);
    if(!tacticalCommander||room)return;
    const attack=mode==="attack"||(mode==="auto"&&atWarWith.includes(target));
    if(target===player||conqueredCountries.includes(target)){
      setCommanders(prev=>prev.map(c=>c.id===tacticalCommander?{...c,order:"reserve",frontCountry:"",positionCountry:target,route:[],dig:0}:c));
      setHint("استقرار در "+shownName(target));
    }else{
      if(attack&&!atWarWith.includes(target)){setHint("ابتدا در بخش جنگ، اعلام جنگ کنید.");return;}
      const start=commanders.find(c=>c.id===tacticalCommander)?.positionCountry||player;
      const origin=conqueredCountries.includes(start)?start:player;
      const route=separated(origin,target)?[]:findCountryRoute(countries,origin,target);
      if(attack&&!route.length){setHint("مسیر زمینی به این کشور وجود ندارد.");return;}
      setCommanders(prev=>prev.map(c=>c.id===tacticalCommander?{...c,leg:0,voyage:undefined,airTarget:"",order:attack?"attack":"defend",frontCountry:target,positionCountry:attack?origin:target,route:attack?route:[],dig:0}:c));
      setHint((attack?"حرکت به جبههٔ ":"دفاع در مرز ")+shownName(target));
    }
    setTacticalCommander("");
  };
  const shownName=(name:string)=>faNames[name]??name;
  const toMapPoint=(country:Country):[number,number]=>[(country.center[0]+180)/360*1200,(90-country.center[1])/180*600];
  const focus=(name:string)=>{
    const c=countries.find(x=>x.name===name);if(!c)return;
    const [x,y]=toMapPoint(c);const z=Math.max(12,Math.min(48,zoom));setZoom(z);setPan(bound(x-600,y-300,z));
  };
  const entry=useRef("");
  useEffect(()=>{
    if(!room?.teams||!room.turn){entry.current="";return;}
    if(entry.current===room.pin||!countries.length)return;
    const n=room.board[room.me]?.[0]===room.me?room.me:Object.keys(room.board).find(k=>room.board[k][0]===room.me)??room.me;
    const pos=atlas[n]?.[0]?pointOf(atlas[n][0]):points.get(n);
    if(!pos)return;
    entry.current=room.pin;setSelected(n);setObjective({country:n,i:0});setTheater(true);setContinent("همه قاره‌ها");
    setZoom(10);setPan(bound(pos[0]-600,pos[1]-300,10));
  },[room?.pin,!!room?.turn,countries,atlas,points]);
  const chooseCountry=(name:string)=>{setSelected(name);setHint("");setTradeMessage("");};
  const tint=(n:string)=>{
    if(room){const owner=room.board[n]?.[0];return owner?banner(room,owner):political(n);}
    if(n===player||conqueredCountries.includes(n))return "#dbad54";
    if(atWarWith.includes(n))return "#c65a4d";
    return political(aiOccupiedBy[n]||n);
  };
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
  const issueCommanderOrder=(id:string,order:Commander["order"],front:string)=>{if(order!=="reserve"&&!front){setTradeMessage("کشور مرزی را انتخاب کنید.");return;}if(order==="attack"&&!atWarWith.includes(front)){setTradeMessage("برای حمله ابتدا اعلام جنگ کنید.");return;}const currentBase=commanders.find(c=>c.id===id)?.positionCountry||player;const origin=conqueredCountries.includes(currentBase)?currentBase:player;const route=order==="attack"&&!separated(origin,front)?findCountryRoute(countries,origin,front):[];if(order==="attack"&&!route.length){setTradeMessage("مسیر زمینی پیوسته نیست. از فرماندهی دریایی و گزینهٔ پیاده‌سازی استفاده کنید.");return;}setCommanders(prev=>prev.map(c=>c.id===id?{...c,leg:0,voyage:undefined,airTarget:"",order,dig:0,frontCountry:order==="reserve"?"":front,route,positionCountry:order==="reserve"?"":order==="defend"?front:origin}:c));emitWarAudio(order==="attack"?"attack-ground":order==="reserve"?"retreat-ground":"move-ground");setTradeMessage(order==="reserve"?"نیروها در احتیاط قرار گرفتند.":order==="defend"?"دستور دفاع صادر شد.":"مسیر پیشروی ثبت شد؛ یگان‌ها از فردای بازی حرکت می‌کنند.");};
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
    setFronts(prev=>({...prev,[selected]:{...freshFront(),aim:site,sectors:sites.length||undefined}}));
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
    setTreasury(v=>v-50);changeFront({active:true,report:"آغاز عملیات از روز بعد"});setTradeMessage("");emitWarAudio("battle-ground");
  };
  const makePeace=()=>{
    if(!atWarWith.includes(selected)){setTradeMessage("با این کشور در جنگ نیستید.");return;}
    if(treasury<150){setTradeMessage("برای پیشنهاد صلح ۱۵۰ خزانه نیاز دارید.");return;}
    setTreasury(v=>v-150);
    setAtWarWith(prev=>prev.filter(name=>name!==selected));
    setCommanders(prev=>prev.map(c=>c.frontCountry===selected||c.airTarget===selected?{...c,wing:"grounded",airTarget:"",order:"reserve",frontCountry:"",route:[],positionCountry:player,dig:0}:c));
    changeFront({fleet:undefined,active:false,report:"صلح برقرار شد"});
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

  const sites=atlas[selected]??[];
  const atWar=atWarWith.includes(selected);
  const site=!room&&atWar?(front.aim??0):objective.country===selected&&sites[objective.i]?objective.i:0;
  const siteTitle=(n:string,i:number)=>{
    const city=atlas[n]?.[i]?.[0];
    return city?localizedCities[city]??city:shownName(n);
  };
  const cityOwner=(n:string,i:number)=>{
    if(room)return (i?room.zones?.[n+":"+i]?.[0]:null)??room.board[n]?.[0]??"";
    if(n===player||conqueredCountries.includes(n)||(atWarWith.includes(n)&&fronts[n]?.control?.[i]===100))return player;
    return aiOccupiedBy[n]??n;
  };
  const pick=(n:string,i:number)=>{
    chooseCountry(n);setObjective({country:n,i});setTheater(true);net.setNote("");
    if(!room&&atWarWith.includes(n)&&atlas[n]?.[i]&&fronts[n]?.control?.[i]!==100){
      setFronts(prev=>({...prev,[n]:{...(prev[n]??freshFront()),aim:i,sectors:atlas[n].length}}));
    }
  };
  const zoomSite=(n:string,i:number)=>{
    const loc=atlas[n]?.[i];if(!loc){focus(n);return;}
    const z=zoom<16?22:zoom;setZoom(z);setPan(bound(loc[1]-600,loc[2]-300,z));
  };
  const assign=(id:string,n:string)=>{
    if(n===player||conqueredCountries.includes(n)){
      setCommanders(prev=>prev.map(c=>c.id===id?{...c,order:"reserve",positionCountry:n,frontCountry:"",airTarget:"",route:[],leg:0}:c));setHint("استقرار در "+shownName(n));
    }else issueCommanderOrder(id,mode==="defend"||mode==="auto"&&!atWarWith.includes(n)?"defend":"attack",n);
    setTacticalCommander("");
  };
  const armyPoint=(c:Commander,place:Country):[number,number]=>{
    const a=c.voyage&&c.order==="attack"&&place.name!==c.frontCountry?harbor(place.name)??toMapPoint(place):toMapPoint(place);
    if(c.order!=="attack")return a;
    const target=atlas[c.frontCountry]?.[fronts[c.frontCountry]?.aim??0];
    if(place.name===c.frontCountry&&target)return pointOf(target);
    const route=c.route??[],next=route[route.indexOf(place.name)+1];
    const b=next===c.frontCountry&&target?pointOf(target):points.get(next);
    return b?[a[0]+(b[0]-a[0])*(c.leg??0),a[1]+(b[1]-a[1])*(c.leg??0)]:a;
  };
  const starter=()=>{
    if(commanders.length)return;
    const make=(name:string,u:Partial<Commander["units"]>):Commander=>({name,id:"corps-"+name,units:{...emptyUnits(),...u},order:"reserve",positionCountry:player,frontCountry:"",org:100});
    setCommanders([make("سپاه یکم",{infantry:8,artillery:3,antiAir:1,antiTank:2}),make("لشکر زرهی",{tank:6,mechanized:4,artillery:2}),make("گروه پرواز",{fighter:5})]);
    setTradeMessage("دو ستون زمینی و یک گروه پرواز آماده شدند.");
  };
  const flyers=commanders.filter(c=>c.units.fighter>0&&c.order==="reserve");
  const wing=flyers.find(c=>c.id===airLeader)??flyers[0];
  const dispatchWing=()=>{
    if(!wing||(!atWar&&wingTask!=="grounded"))return;
    setCommanders(prev=>prev.map(c=>c.id===wing.id?{...c,wing:wingTask,airTarget:wingTask==="grounded"?"":selected}:c));emitWarAudio(wingTask==="grounded"?"air-return":wingTask==="strike"?"air-strike":wingTask==="sweep"?"air-launch":"air-patrol");
    setTradeMessage(wingTask==="grounded"?"بازگشت به پایگاه":wingName[wingTask]+" · "+siteTitle(selected,front.aim??0));
  };
  const bases=room?.zones?[...Object.entries(room.board).filter(([,v])=>v[0]===room.me).map(([n,v])=>({n,i:0,count:v[1]})),...Object.entries(room.zones).filter(([,v])=>v[0]===room.me).map(([k,v])=>({n:k.split(":")[0],i:Number(k.split(":")[1]),count:v[1]}))]:[];
  const source=bases.find(v=>v.n===net.source&&v.i===net.base);
  const isAir=flightTask(task);
  const targets=Object.entries(room?.fleet??{}).filter(([,s])=>room&&!allied(room,s.owner,room.me)&&!s.sunk&&(s.hp??100)>0&&s.ready<=room.elapsed);
  const raid=targets.find(([id])=>id===raidId)?.[1];
  const raidPoint=raid?(raid.zone<0?harbor(raid.port):pointOf(waters[raid.zone])):undefined;
  const targetLabel=(s:Ship)=>shipbook[s.kind][0]+" · "+(s.zone<0?shownName(s.port):waters[s.zone][0])+" · "+shownName(s.owner)+" · "+(s.hp??100)+"٪";
  const flightPlace=(m:Movement)=>m.kind==="raid"&&m.asset?shipbook[m.asset][0]+" · "+((m.zone??-1)<0?shownName(m.dst):waters[m.zone!][0]):siteTitle(m.dst,m.city??0);
  const stock=economyByCountry[player]??makeEconomy(player);
  const quantity=Object.values(draft.units).reduce((acc,v)=>acc+v,0);
  const fee=price(draft.units);
  const bill:[string,number,number][]=[["خزانه",fee.cost,treasury],["نیروی انسانی",fee.manpower,stock.manpower],["فولاد",fee.steel,stock.steel],["نفت",fee.oil,stock.oil],["آلومینیوم",fee.aluminum,stock.aluminum]];
  const issue=!draft.name.trim()?"نام لشکر را وارد کنید":quantity>15||!ground(draft.units)?"حداقل یک یگان زمینی لازم است":commanders.length>=12?"ظرفیت فرماندهان تکمیل است":bill.some(([,v,h])=>v>h)?"کمبود منابع":"";
  function editUnit(k:UnitType,n:number){
    setDesignNote("");
    setDraft(prev=>({...prev,units:{...prev.units,[k]:Math.max(0,prev.units[k]+n)}}));
  }
  function saveDesign(){
    const item={...draft,name:draft.name.trim()};
    setDesigns(prev=>[item,...prev.filter(b=>b.name!==item.name)].slice(0,6));setDesignNote("الگو ذخیره شد.");
  }
  function trainDivision(){
    if(issue)return;
    const id=shortId();saveDesign();
    setTreasury(v=>v-fee.cost);
    setEconomyByCountry(prev=>({...prev,[player]:{...stock,steel:stock.steel-fee.steel,oil:stock.oil-fee.oil,aluminum:stock.aluminum-fee.aluminum,manpower:stock.manpower-fee.manpower}}));
    setCommanders(prev=>[...prev,{...draft,id,order:"reserve",name:draft.name.trim(),org:70,frontCountry:"",positionCountry:player}]);
    setDesigning(false);setTacticalCommander(id);setTradeMessage("لشکر جدید در احتیاط مستقر شد.");
  }
  const seaBase=[player,...conqueredCountries].find(n=>harbor(n));
  const fleet=front.fleet;
  function deployFleet(){
    if(!seaBase||!atWar||!harbor(selected)||stock.steel<24||treasury<120)return;
    setTreasury(t=>t-120);setEconomyByCountry(prev=>({...prev,[player]:{...stock,steel:stock.steel-24}}));
    const travel=1+Math.ceil(seaHours(seaBase,selected)/12);
    changeFront({fleet:{base:seaBase,hp:100,enemy:fleet?.enemy??Math.min(100,40+opponent.fortification*4),travel,remaining:travel,status:"اعزام از "+shownName(seaBase),block:false}});emitWarAudio("naval-move");
  }
  function land(c:Commander){
    if(!fleet?.block||stock.oil<8||!ground(c.units)||c.order!=="reserve")return;
    setEconomyByCountry(prev=>({...prev,[player]:{...stock,oil:stock.oil-8}}));
    setCommanders(prev=>prev.map(v=>v.id===c.id?{...v,airTarget:"",order:"attack",frontCountry:selected,positionCountry:fleet.base,route:[fleet.base,selected],leg:0,voyage:fleet.travel+1}:v));emitWarAudio("naval-landing");
    setTradeMessage("کاروان "+c.name+" در مسیر ساحل است.");
  }
  const [captain,setCaptain]=useState(0),[waterZone,setWaterZone]=useState(0);
  const [vessel,setVessel]=useState(""),[portChoice,setPortChoice]=useState("");
  const ports=room?.fleet?Object.keys(room.board).filter(n=>room.board[n][0]===room.me&&sector[n]!=null):[];
  const port=ports.includes(portChoice)?portChoice:ports[0]??"";
  const owned=Object.entries(room?.fleet??{}).filter(([,s])=>s.owner===room?.me&&!s.sunk&&(s.hp??100)>0);
  const wrecks=Object.entries(room?.fleet??{}).filter(([,s])=>s.owner===room?.me&&s.sunk);
  const chosenShip=room?.fleet?.[vessel];
  const power=(z:number)=>!room?0:Object.values(room.fleet??{}).reduce((v,s)=>s.zone!==z||s.ready>room.elapsed||s.sunk||(s.hp??100)<=0?v:v+(allied(room,room.me,s.owner)?1:-1)*((s.kind==="carrier"?6:s.kind==="sub"?4:3)+(s.capt===1?1:0)),0);
  const shipping=room?.sea?.[selected];
  const onDuty=room&&shipping&&shipping[1]>room.elapsed?shipping:undefined;
  const outside=room?.sea?sites.slice(1).filter((_,i)=>{
    const owner=room.zones?.[selected+":"+(i+1)]?.[0];return owner&&!allied(room,owner,room.board[selected]?.[0]);
  }).length:ringCount(front);
  const closed=room?.sea?onDuty?.[2]==="blockade"&&!allied(room,onDuty[0],room.board[selected]?.[0]):fleet?.block;
  const trapped=outside>=needRing(sites.length)&&(!harbor(selected)||closed)&&!!(room?room.board[selected]:atWar&&front.control?.[0]!==100);
  const naval=navalTask(task);
  const shipOnly=task==="escort"||task==="blockade";
  const seaError=room?.sea?(
    room.fleet&&task==="landing"&&!owned.some(([,s])=>s.kind==="cargo"&&s.port===net.source&&s.ready<=room.elapsed&&net.count<=(s.capt===2?18:12))?"ترابری آماده با ظرفیت کافی لازم است":
    naval&&(!harbor(net.source)||!harbor(selected))?"مبدأ و مقصد باید ساحلی باشند":
    !naval&&!isAir&&separated(net.source,selected)?"پیاده‌سازی دریایی لازم است":
    task==="escort"&&!allied(room,room.board[selected]?.[0],room.me)?"قلمرو خودی یا متحد را انتخاب کنید":
    task==="blockade"&&allied(room,room.board[selected]?.[0],room.me)?"قلمرو غیرخودی را انتخاب کنید":
    naval&&net.source===selected&&task!=="escort"?"مقصد دیگری انتخاب کنید":""):"";

  const mixed=!!room?.comms&&task==="order";
  const expense=mixed?net.tanks*2+net.guns:task==="blockade"?10:task==="escort"?6:task==="landing"?5+Math.ceil(net.count/3):task==="raid"?10:task==="strike"?8:task==="patrol"?5:task==="armor"?3+Math.ceil(net.count/3):0;
  const homeSite=room&&allied(room,cityOwner(selected,site),room.me);
  const helping=homeSite&&cityOwner(selected,site)!==room?.me;
  const same=net.source===selected&&net.base===site;
  const from=atlas[net.source]?.[net.base],to=task==="raid"&&raidPoint?["",...raidPoint] as Site:sites[site];
  const dx=from&&to?Math.abs(from[1]-to[1]):0;
  const distance=from&&to?Math.ceil(Math.hypot(Math.min(dx,1200-dx),from[2]-to[2])/9):14;
  const travelClass=isAir?"jet":task==="armor"||mixed&&net.tanks?"tank":"rifle";
  const mobility=room?.campaign?.designs[room.me+":"+travelClass]?.[2]??0;
  const duration=naval?(room?.fleet?Math.ceil(Math.ceil(route(net.source,selected)?.length??0)/12):seaHours(net.source,selected))+(shipOnly?4:10):isAir?Math.max(2,3+Math.floor(distance/3)-mobility):Math.max(2,(task==="armor"?5+Math.floor(distance/2):9+distance+(mixed?net.guns:0))-mobility-(room?.campaign?.cities[net.source+":"+net.base]?.road??0));
  const defense=site?room?.zones?.[selected+":"+site]?.[1]??3:room?.board[selected]?.[1]??room?.neutral[selected]??5;
  const shield=task==="raid"?(raid?.zone===-1?room?.cover?.[raid.port+":0"]:undefined):room?.cover?.[selected+":"+site];
  const airCount=room?.moves?Object.values(room.moves).filter(m=>m.owner===room.me&&(flightTask(m.kind))).length:0;
  const enemyAir=opponent.units.fighter;
  const supported=commanders.some(c=>c.airTarget===selected&&c.wing==="escort"&&c.units.fighter>0);
  const burn=task==="raid"&&!raid?0:Math.min(100,duration*2+(task==="patrol"?36:18));
  const squadron=room?.wings?.[room.me+":"+flightSlot];
  const flightState=squadron&&room?readiness(squadron,room.elapsed,burn):null;
  const airIssue=task==="raid"&&!raid?"شناور یا اسکله را انتخاب کنید":isAir&&flightState&&!flightState.available?
    (squadron?.hp?"آمادگی تا "+flightState.wait+" ساعت دیگر":"اسکادران را جایگزین کنید"):"";
  const foe40=room?(cityOwner(selected,site)||selected):selected,war40=room?.campaign?.wars[pair(room.me,foe40)];
  const trip40=room?.fleet&&naval?route(net.source,selected):null;
  const issue40=room?.campaign&&source?(
    task==="landing"&&!coastal.has(selected+":"+site)?"شهر ساحلی را انتخاب کن":naval&&!trip40?"مسیر دریایی باز نیست":
    !isAir&&!naval&&!same&&!edges[net.source+":"+net.base]?.[selected+":"+site]?"شهر هم‌مرز را انتخاب کن":
    !homeSite&&task!=="raid"&&task!=="escort"&&task!=="patrol"?(war40===undefined?"ابتدا اعلام جنگ کن":war40>tacticalTime?"مهلت جنگ · "+Math.ceil(war40-tacticalTime)+" ساعت":""):""):"";
  const noOrder=issue40|| (airIssue?airIssue:!source?"مبدأ را انتخاب کنید":mixed&&net.count<=net.tanks+net.guns?"حداقل یک پیاده لازم است":seaError?seaError:task==="patrol"&&!homeSite?"شهر خودی یا متحد را انتخاب کنید":same&&task!=="raid"&&task!=="patrol"&&task!=="escort"?"مقصد دیگری انتخاب کنید":task==="strike"&&homeSite?"هدف غیرخودی را انتخاب کنید":!isAir&&!shipOnly&&(net.count<1||!Number.isInteger(net.count)||net.count>=source.count)?"یک یگان در مبدأ باقی بگذارید":isAir&&airCount>=3?"هر سه گروه در پروازند":expense>(room?.fuel??0)?"سوخت کافی نیست":"");
  const armyCommanders=room?Object.values(room.campaign?.armies?.[room.me]??{}):[];
  const playerFieldUnits=room?Object.entries(room.field??{}).filter(([,u])=>u.owner===room.me):[];
  const onlineStocks=room?room.campaign?.stocks?.[room.me]??{}:{};
  const frontSegments=useMemo(()=> (room?.fronts??[]).flatMap(front=>(FRONT_GEOMETRY.get(pair(front.own,front.enemy))??[]).map(segment=>({...segment,active:front.active}))),[room?.fronts]);
  const assignArmyUnits=(commanderId:string,extraId?:string)=>{
    if(!room)return;
    const ids=Array.from(new Set([...chosen,...(extraId?[extraId]:[])])).filter(id=>{
      const u=room.field?.[id];return !!u&&u.owner===room.me&&u.due<=tacticalTime;
    });
    if(!ids.length){net.setNote("یگان آماده‌ای برای تخصیص انتخاب نشده است.");return;}
    void net.send("assign",commanderId,0,0,JSON.stringify(ids)).then(ok=>{
      if(ok){setTroops(ids);setSelectedArmyCommander(commanderId==="reserve"?"":commanderId);}
    });
  };
  const placeUnitsAtBorder=(segment:FrontSegment)=>{
    if(!room?.field||!room.turn||room.winner){net.setNote("در حال حاضر امکان استقرار نیرو در مرز وجود ندارد.");return;}
    const readyIds=chosen.filter(id=>{
      const unit=room.field?.[id];
      return !!unit&&unit.owner===room.me&&unit.due<=tacticalTime;
    });
    if(!readyIds.length){net.setNote("ابتدا یک یا چند یگان آماده را از نوار نیروها یا فرمانده انتخاب کن.");return;}
    const endpoints=segment.key.split("|");
    const match=readyIds.map(id=>{
      const unit=room.field?.[id];
      if(!unit)return null;
      const source=unit.area+":"+String(unit.site??0);
      const target=endpoints.find(key=>key!==source);
      return endpoints.includes(source)&&target?{id,source,target}:null;
    }).find((item):item is {id:string;source:string;target:string}=>item!==null);
    if(!match){net.setNote("این بخش مرزی به موقعیت فعلی یگان‌های انتخاب‌شده متصل نیست؛ مرز مجاور محل استقرار نیرو را انتخاب کن.");return;}
    const ids=readyIds.filter(id=>{
      const unit=room.field?.[id];
      return !!unit&&unit.area+":"+String(unit.site??0)===match.source;
    });
    const separator=match.target.lastIndexOf(":");
    if(separator<1){net.setNote("اطلاعات این بخش مرزی معتبر نیست.");return;}
    const destination=match.target.slice(0,separator);
    const destinationSite=Number(match.target.slice(separator+1));
    if(!Number.isInteger(destinationSite)){net.setNote("استان مرزی معتبر نیست.");return;}
    const warStart=room.campaign?.wars?.[pair(room.me,destination)];
    if(warStart===undefined){net.setNote("ابتدا جنگ را اعلام کن؛ سپس در مهلت آماده‌سازی نیروها را پشت مرز مستقر کن.");return;}
    if(warStart<=tacticalTime){net.setNote("مهلت مرزچینی تمام شده است؛ برای این جبهه از دستور حمله یا حرکت استفاده کن.");return;}
    void net.send("stage",destination,0,destinationSite,JSON.stringify(ids)).then(ok=>{
      if(ok){
        setTroops(current=>current.filter(id=>!ids.includes(id)));
        setBorderPlacementMode(false);
        net.setNote(ids.length+" یگان برای استقرار در مرز "+shownName(destination)+" اعزام شدند.");
      }
    });
  };
  const selectArmyCommander=(commanderId:string)=>{
    if(!room)return;
    const ids=playerFieldUnits.filter(([,u])=>u.commander===commanderId).map(([id])=>id);
    setSelectedArmyCommander(commanderId);setFieldMode(true);setTheater(true);setOcean(false);setTroops(ids);net.setNote("");
    if(ids.length){const u=room.field?.[ids[0]];if(u){pick(u.area,u.site??0);zoomSite(u.area,u.site??0);}}
    else net.setNote("این فرمانده هنوز یگانی ندارد؛ یگان‌ها را روی تصویر او بکشید.");
  };
  const orderArmyCommander=(commanderId:string)=>{
    if(!room)return;
    const ids=playerFieldUnits.filter(([,u])=>u.commander===commanderId&&u.due<=tacticalTime).map(([id])=>id);
    if(!ids.length){net.setNote("هیچ یگان آماده‌ای زیر فرمان این فرمانده نیست.");return;}
    const friendly=foe40===room.me,hostile=foe40!==room.me&&!allied(room,room.me,foe40);
    if(!friendly&&!hostile){net.setNote("هدف انتخاب‌شده متعلق به متحد است.");return;}
    if(hostile&&war40===undefined){net.setNote("ابتدا اعلام جنگ کنید؛ سپس نیروها را پشت مرز مستقر کنید.");return;}
    const action=friendly?"march":war40!==undefined&&war40<=tacticalTime?"assault":"stage";
    void net.send(action,selected,0,site,JSON.stringify(ids)).then(ok=>{if(ok){setTroops([]);setSelectedArmyCommander(commanderId);}});
  };


  const togglePause=()=>{
    if(room){if(room.moves&&room.host===room.me&&room.turn&&!room.winner)void net.send("speed","",room.rate?0:1);}
    else setSpeed(v=>v?0:1);
  };
  const contextOrder=(e:React.MouseEvent<HTMLDivElement>)=>{
    if(fieldMode&&room?.field&&room.turn&&!room.winner){
      e.preventDefault();if(!chosen.length){net.setNote("ابتدا یگان‌ها را انتخاب کن.");return;}
      const el=(e.target as Element).closest("[data-place]");
      const dest=el?.getAttribute("data-place");
      if(!dest){net.setNote("روی خاک یا شهر مقصد راست‌کلیک کن.");return;}
      const i=Number(el?.getAttribute("data-city")??0);
      const walk=room.campaign?cityOwner(dest,i)===room.me&&el?.hasAttribute("data-district"):room.board[dest]?.[0]===room.me&&!el?.hasAttribute("data-city");
      void net.send(walk?"march":"assault",dest,0,i,JSON.stringify(chosen),walk?point(e.clientX,e.clientY):undefined).then(ok=>{if(ok&&!walk)setTroops([])});
      return;
    }
    if(!room&&tacticalCommander){
      const el=(e.target as Element).closest("[data-place]");const dest=el?.getAttribute("data-place");
      if(dest){e.preventDefault();pick(dest,Number(el?.getAttribute("data-city")??0));assign(tacticalCommander,dest);}
      return;
    }
    if(!room?.moves||!room.turn||room.winner||!net.source)return;
    const to=(e.target as Element).closest("[data-place]")?.getAttribute("data-place");
    if(!to)return;e.preventDefault();chooseCountry(to);
    const hit=(e.target as Element).closest("[data-city]");
    const idx=hit?Number(hit.getAttribute("data-city")):0;
    if(room.zones){
      pick(to,idx);
      if(task==="raid"){net.setNote("هدف دریایی را از فهرست انتخاب کن.");return;}
      if(!net.busy)void net.send(task,to,isAir?(room.wings?flightSlot:0):net.count,idx);
    }
    else if(to!==net.source&&!net.busy)void net.send("order",to);
  };
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.ctrlKey||e.altKey||e.metaKey||(e.target as Element)?.closest?.("input,textarea,select,[contenteditable]"))return;
      if(e.code==="Escape"){if(panel!==null){showPanel(null);return;}setRadioOpen(false);if(net.lobby&&!room)return;setTroops([]);setBox(null);setFieldMode(false);setDesigning(false);net.setLobby(false);setTab("map");setTacticalCommander("");setHint("");return;}
      if(panel!==null||net.lobby||designing||tab!=="map")return;
      const d=46*px;
      switch(e.code){
        case "KeyW":case "ArrowUp":setPan(p=>bound(p.x,p.y-d,zoom));break;
        case "KeyS":case "ArrowDown":setPan(p=>bound(p.x,p.y+d,zoom));break;
        case "KeyA":case "ArrowLeft":setPan(p=>bound(p.x-d,p.y,zoom));break;
        case "KeyD":case "ArrowRight":setPan(p=>bound(p.x+d,p.y,zoom));break;
        case "KeyF":focus(selected);break;
        case "KeyC":if(room?.comms&&room.turn){setIntel(false);setRadioOpen(v=>!v)}break;
        case "KeyB":setTheater(v=>!v);break;
        case "KeyM":setWide(v=>!v);break;
        case "Equal":case "NumpadAdd":zoomBy(1.4);break;
        case "Minus":case "NumpadSubtract":zoomBy(1/1.4);break;
        case "Space":if(!e.repeat)togglePause();break;
        default:return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  });
  const clock=<div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginBlock:8}}>
    <b>روز {day}</b>
    {[0,1,6,20].map(x=><button key={x} aria-pressed={speed===x} style={{background:speed===x?"#e7bf73":"#223343",color:speed===x?"#132130":"white",borderRadius:6,padding:"6px 10px",border:0,cursor:"pointer"}} onClick={()=>setSpeed(x)}>{x?x+"×":"توقف"}</button>)}
    <button style={{borderRadius:6,padding:6,cursor:"pointer"}} onClick={()=>tick.current()}>روز بعد</button>
  </div>;
  return <main className="world-shell" dir="rtl">
    <style>{`@keyframes armyFire{0%,12%{opacity:1}13%,100%{opacity:0}}
@keyframes armyRecoil{0%,30%,100%{transform:translateX(0)}9%{transform:translateX(-2px)}}
@keyframes armySmoke{0%{opacity:.64;transform:translate(0,0)}80%,100%{opacity:0;transform:translate(12px,-10px) scale(1.6)}}
@keyframes armyDust{from{opacity:.45}to{opacity:0;transform:translate(-9px,-3px)}}
.field-piece{cursor:pointer}.field-piece:hover ellipse{stroke:#ffeda8}
.flash{animation:armyFire var(--interval) infinite}.infRecoil{animation:armyRecoil .48s infinite}.powder{animation:armySmoke var(--interval) infinite}.dustWake{animation:armyDust .58s infinite}
.unit-showcase{display:flex;justify-content:space-evenly;align-items:end;background:radial-gradient(ellipse at bottom,#576050 0%,#203334 62%,#102029);border:1px solid #6d7b6877;border-radius:9px;padding:8px 4px;color:#ead9ae}
.unit-showcase>div{text-align:center;width:32%;font-weight:bold}
.unit-showcase svg{display:block;width:100%;height:83px}

.ship-inspector{padding:6px;background:#0b202c;border:1px solid #405c67;border-radius:8px;min-width:0}
.ship-stage{position:relative;display:grid;align-items:center;overflow:hidden;aspect-ratio:1.65;background:linear-gradient(#6998a51a 1px,transparent 1px),linear-gradient(90deg,#6998a51a 1px,transparent 1px),radial-gradient(ellipse,#316475,#102a39 80%);background-size:26px 26px,26px 26px,100% 100%}
.ship-stage canvas{position:absolute;top:50%;transform:translateY(-50%);filter:drop-shadow(0 9px 6px #00111ed9)}
.ship-stage b,.ship-stage span{position:absolute;top:5px;color:#dfebde;font-size:12px;right:9px;pointer-events:none}
.ship-stage span{right:auto;left:7px;color:#a2e7e4;font:bold 11px monospace;letter-spacing:2px}
.ship-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin:4px 0}
.world-shell .ship-choices button,.world-shell .map-radio button{font:inherit;font-size:11px;color:#e8f0e7;border-radius:5px;cursor:pointer;border:1px solid #4a696b;padding:5px;background:#203840}
.world-shell .ship-choices button[aria-pressed=true],.world-shell .map-radio button[aria-pressed=true]{background:#24605e;color:#c2ffeb;border-color:#76c8ba}
.ship-inspector small{color:#adcbc8;font-size:10px}
.world-shell .map-radio{position:absolute;left:12px;bottom:14px;max-height:calc(100% - 25px);width:min(332px,92%);display:flex;flex-direction:column;z-index:8;color:#ecf1e9;font-size:12px;line-height:1.7;border-radius:12px;border:1px solid #749290;background:linear-gradient(135deg,#183842fa,#0a1924fa);box-shadow:-3px 5px 0 #0c171b,0 14px 40px #0008;perspective:760px;user-select:text;animation:radioOpen .2s ease-out}
@keyframes radioOpen{from{transform:perspective(760px) rotateY(14deg) translateY(16px);opacity:.3}}
.radio-head,.radio-entry,.channels{display:flex;align-items:center;gap:6px}
.radio-head{border-bottom:1px solid #42616a;padding:4px 8px}
.radio-head button{margin-right:auto;min-width:28px}
.radio-head b{font-size:14px;color:#f1d394}
.radio-head small{display:block;color:#96dece}
.radio-feed{padding:8px 11px;overflow:auto;overscroll-behavior:contain;height:220px;scrollbar-width:thin;perspective:750px;overflow-wrap:anywhere}
.radio-feed article{width:88%;padding:6px 10px;background:#25404d;border-radius:9px 2px 9px 9px;margin:5px 0 10px;box-shadow:0 3px 0 #091924;transform:rotateY(-3deg);transition:transform .2s}
.radio-feed article.private{background:#16433f;border-right:2px solid #73c1a1}
.radio-feed article.mine{margin-right:auto;transform:rotateY(3deg);border-radius:2px 9px 9px 9px}
.radio-feed article:hover{transform:translateZ(12px)}
.radio-feed article div{color:#adbdc3;font-size:10px}
.radio-feed time{float:left}
.map-radio form{padding:9px;display:grid;gap:5px;background:#0719247a;border-radius:0 0 12px 12px}
.map-radio input{min-width:0;flex:1;background:#081820;border:1px solid #648685;color:white;user-select:text;font:inherit;padding:6px;border-radius:6px}
.map-radio button:disabled{opacity:.6}
.radio-alert{position:absolute;bottom:18px;left:16px;z-index:7;background:#112e38;color:#fbdc93;border:1px solid #9db4ab;font:inherit;padding:9px 12px;box-shadow:0 4px 0 #0d191f;border-radius:6px;cursor:pointer}
@media(prefers-reduced-motion:reduce){.world-shell .map-radio{animation:none}.radio-feed article{transform:none!important}}
@media(max-width:640px){.world-shell .map-radio{left:6px;bottom:8px;width:min(320px,calc(100% - 12px));max-height:58%;}.radio-feed{height:160px}.ship-stage{aspect-ratio:1.9}}
.world-shell .world-map-svg{transform:none;overflow:hidden}
.world-shell .world-country-shape{filter:none;transition:fill .15s;cursor:pointer}
.world-shell .world-country-shape:hover{filter:brightness(1.12)}
.world-shell .world-map-area{min-width:0}
.world-shell .world-map-frame{background:#0e2937;user-select:none}
.world-shell .world-commandbar{overflow-x:auto;flex-shrink:0}
.world-shell .world-commandbar .net-launch{color:#9aefd8;background:#193837;border-bottom:2px solid #60b9a8;font-weight:700}
.world-shell .world-map-scale{display:none}
.world-shell .world-map-controls{top:9px;right:8px}
.world-shell .world-map-controls button{font-size:16px}
.world-shell .ops-shade{position:absolute;inset:0;background:#030c14b8;display:grid;place-items:center;z-index:30;padding:12px}
.ops-lobby,.ops-bar,.ops-dock,.ops-row{display:flex;align-items:center;gap:8px;font-size:12px;color:#e9e4cf}
.ops-row{justify-content:space-between}
.squad-list,.radio-box{display:grid;gap:6px;padding:10px;background:#091c24;border-radius:8px;border:1px solid #41615f}
.radio-scroll{max-height:150px;overflow:auto;overflow-wrap:anywhere;line-height:2.1}
.radio-scroll>div{border-bottom:1px solid #315053;padding:3px}
.ops-lobby .squad-list button,.ops-lobby .radio-box button{padding:3px 7px;margin:2px}
.mix input[type=range]{max-width:60%}
.ops-lobby{width:min(520px,94vw);display:grid;max-height:90dvh;overflow:auto;background:linear-gradient(150deg,#203c41,#101c24);border:1px solid #947f55;padding:20px;box-shadow:0 16px 90px #000a;border-radius:14px;line-height:1.9}
.ops-lobby strong{color:#efcd84;font-size:16px}
.ops-lobby p,.ops-lobby small{margin:4px 0;color:#c0d1cc}
.ops-bar{white-space:nowrap}
.ops-bar select,.ops-dock select,.ops-dock button,.ops-bar button,.ops-bar input,.ops-lobby button,.ops-lobby input,.ops-lobby select,.world-shell .world-map-tools button{font:inherit;padding:7px 10px;background:#1d3940;color:#f4e7c4;border:1px solid #587174;border-radius:6px;cursor:pointer}
.ops-lobby input,.ops-lobby select{display:block;width:100%;margin-block:4px;background:#0e2029}
.ops-bar input{width:60px}
.ops-lobby .gold,.ops-bar button:not(:disabled){background:#efca82;color:#14282b;font-weight:700}
.ops-lobby button:disabled,.ops-bar button:disabled{opacity:.5}
.ops-dock{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);flex-wrap:wrap;width:max-content;max-width:96%;justify-content:center;background:#0b1c25eb;padding:7px 10px;border-radius:9px;border:1px solid #60726e;box-shadow:0 4px 20px #02101955;z-index:2}
.ops-dock select{max-width:145px}
.world-shell .world-main.expanded{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);padding:0}
.expanded .world-detail-panel,.expanded .world-country-panel{display:none}
.world-shell .world-map-footer a{color:#bfcebf}
.world-shell .world-map-footer{justify-content:space-between}
.world-shell .world-map-tools{align-items:center;gap:5px}
.world-shell .world-map-tools button{font-size:11px;padding:5px 8px}
.world-shell .world-unit-sprite{transition:none}
@media(max-width:760px){
.world-shell .world-map-heading h1,.world-shell .world-map-heading small,.world-shell .world-continent-filter{display:none}
.world-shell .world-map-tools{width:100%;justify-content:space-between}
.world-shell .world-map-header{min-width:0}
.world-shell .world-main:not(.expanded){grid-template-rows:95px minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
.world-shell .world-main .world-detail-panel{display:none}
.world-shell .world-country-panel .world-panel-title,.world-shell .world-source{display:none}
.world-shell .world-country-list{display:flex;overflow:auto;flex-direction:row}
.world-shell .world-country-list button{min-width:90px;justify-content:center;white-space:nowrap}
.world-shell .world-country-list button small{display:none}
.ops-dock{gap:4px;font-size:10px;padding:5px;bottom:6px}
.ops-dock button,.ops-dock select{padding:6px;max-width:115px}
.world-shell .world-map-controls{gap:3px;padding:3px}
.world-shell .world-map-footer span:first-child{display:none}
.world-shell .world-map-footer{font-size:9px}
.world-shell .world-commandbar:has(.ops-bar){height:auto;max-height:128px;flex-wrap:wrap;overflow:auto;padding:4px}
.ops-bar{flex-wrap:wrap;gap:4px;font-size:11px}
.ops-bar button,.ops-bar select,.ops-bar input{padding:5px}
}
.world-shell .world-map-frame{isolation:isolate;background:radial-gradient(ellipse,#234655,#0c1f2d)}
.world-shell .world-map-frame:after{content:"";pointer-events:none;position:absolute;inset:0;box-shadow:inset 0 0 60px #04121973}
.world-shell .world-country-shape:hover{filter:brightness(1.13);fill:var(--map-color)!important}
.world-shell .world-map-heading{background:linear-gradient(#263631,#162521);border-bottom:1px solid #a594624d}
.world-shell .world-map-tools button[aria-pressed=true],.world-shell .livebar button[aria-pressed=true]{box-shadow:inset 0 -3px #ecc16b;background:#495344;color:white}
.world-shell .livebar button[aria-pressed=false]{background:#172d33;color:#c3d7d1}
@media(max-width:900px){.pc-keys{display:none!important}.world-shell .world-map-tools{gap:2px}.world-shell .world-map-tools button{font-size:10px;padding:5px 3px}.world-shell .world-map-footer{overflow:auto;white-space:nowrap}}
.campaign-time{color:#f6cb7d;font:bold 16px monospace;min-width:48px}
.war-log{position:absolute;top:14px;left:14px;width:248px;max-height:calc(100% - 100px);overflow:auto;background:#0d1b20ed;border:1px solid #b7a47070;z-index:3;color:#c5d1c8;padding:13px;border-radius:6px;box-shadow:0 8px 34px #050b1055;font-size:12px;line-height:1.9}
.war-log h4,.war-log strong{color:#e4c183;margin:8px 0}
.war-log p{margin:5px 0;border-top:1px solid #acbca135;padding-top:4px;font-size:11px}
.war-log button{font:inherit;background:#2a423f;border:1px solid #70877a5c;color:#ffe8b4;padding:2px 7px;border-radius:4px;cursor:pointer}
.war-log .march{border-right:3px solid;padding:7px;background:#253638;margin-bottom:5px}
.war-log .march>.ops-row{font-size:10px;margin-top:4px}
@media(min-width:1000px){
.world-shell .world-topbar{height:47px;min-height:47px;background:linear-gradient(180deg,#243330,#111e20)}
.world-shell .world-commandbar{height:48px;min-height:48px;padding:0 12px}
.world-shell .world-commandbar>button{padding:0 13px;font-size:12px}
.world-shell .world-commandbar:has(.livebar){height:auto;flex-wrap:wrap;align-items:center;padding:5px;gap:6px}
.world-shell .livebar{flex-wrap:wrap;gap:7px}
.world-shell .livebar button,.world-shell .livebar select{padding:6px 10px}
.world-shell .world-map-heading{height:46px;min-height:46px}
.world-shell .world-map-footer{height:27px;min-height:27px;font-size:11px}
.world-shell .world-map-tools button{font-size:12px}
.world-shell .ops-dock{bottom:16px;border-color:#b7a47098}
.world-shell .world-map-controls{top:18px;right:18px}
.world-shell .world-map-controls button{width:34px;height:34px}
}
.cp-intel{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid #536360;background:#112128;padding:6px 0;border-radius:4px;text-align:center}
.cp-intel b{display:block;font-size:16px;color:#efcf92}.cp-intel div+div{border-right:1px solid #435156}
.command-pocket{position:absolute;right:12px;top:12px;z-index:3;display:flex;flex-direction:column;width:288px;max-height:calc(100% - 78px);color:#e9e6d3;background:linear-gradient(145deg,#203238fa,#111e24f7);border:1px solid #a79362a3;box-shadow:0 12px 32px #02080955;border-radius:7px;overflow:hidden;font-size:12px;line-height:1.65;cursor:default}
.world-map-frame:has(.command-pocket) .world-map-controls{right:310px}
.cp-top,.cp-line,.cp-unit{display:flex;align-items:center;justify-content:space-between;gap:6px}
.cp-top{background:linear-gradient(110deg,#273b36,#34453c);padding:10px 13px;border-bottom:1px solid #b29d6e70}
.cp-top div{flex:1}.cp-top strong{display:block;font-size:17px;line-height:1.4}
.command-pocket .cp-top small{color:#c5b27f;letter-spacing:1.8px;font:10px monospace}
.admiralty{display:block;border:1px solid #537880;background:linear-gradient(145deg,#183941,#0c1e2b);border-radius:7px;padding:9px}
.admiralty summary{font-weight:bold;cursor:pointer;color:#90e5ec}
.command-pocket .admiralty>button,.admiralty>select{width:100%;margin:4px 0}
.admiralty>small,.admiralty button small{display:block;margin:5px 0;line-height:1.65;color:#afd0d2}
.admiralty>.cp-grid{margin:6px 0}
.cp-main{overflow:auto;display:flex;flex-direction:column;gap:8px;padding:12px;scrollbar-width:thin;overscroll-behavior:contain;scrollbar-color:#7e8f7c #18262a}
.command-pocket button,.command-pocket select,.command-pocket input{font:inherit;color:#e6eade;border:1px solid #69807966;border-radius:4px;background:#263a3d;padding:6px 9px;cursor:pointer;min-width:0}
.command-pocket button:hover:not(:disabled){background:#435344;border-color:#c8b77f}
.command-pocket button:disabled{opacity:.56;cursor:default}
.command-pocket button[aria-pressed=true]{color:#ffdf9b;background:#4b4833;border-color:#bca769}
.command-pocket .cp-primary{background:#d9b875;color:#12232a;font-weight:700}
.command-pocket .cp-primary:hover:not(:disabled){background:#f0d194}
.command-pocket small,.cp-line span{color:#adbfbb;font-size:11px}
.cp-main>.cp-line b{color:#dbbf83}.cp-line button{flex:1}
.cp-line input[type=number]{width:60px}.cp-line input[type=range]{flex:1;accent-color:#e1b56e}
.cp-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.cp-sites{display:grid;gap:3px}
.cp-sites button{display:flex;position:relative;gap:8px;align-items:center;background:#14252a;padding:4px 8px;text-align:right}
.cp-sites button span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-sites button i{position:absolute;bottom:0;right:0;height:2px;background:#70cea4}
.cp-note{border-right:2px solid #d7bd83;background:#31453e;padding:6px;color:#fbdb9e}
.cp-unit button:first-child{flex:1;text-align:right}
.cp-unit small{display:block}.cp-main progress{width:100%;accent-color:#76c4a0;height:8px;flex:none}
.command-pocket .cp-main>*{flex-shrink:0}
.world-shell .world-map-frame:has(.command-pocket) .ops-dock{max-width:calc(100% - 310px);left:calc(50% - 140px)}
@media(max-width:980px){.command-pocket{width:min(275px,94%);max-height:73%}.world-shell .world-map-frame:has(.command-pocket) .ops-dock{left:50%;max-width:96%}.world-shell .world-map-tools{overflow-x:auto;white-space:nowrap}.world-map-frame:has(.command-pocket) .world-map-controls{right:auto;left:6px}}
.designer{background:linear-gradient(125deg,#213a3c,#102227);border:1px solid #998562;border-radius:9px;padding:20px;width:min(660px,95vw);max-height:90vh;overflow:auto;color:#ece9db;font-size:13px}
.designer h2{margin:2px 0 9px;color:#f2d18d}
.designer small,.cp-navy small,.supply-card small{display:block;color:#bac9c3;font-size:11px}
.designer button,.designer input{font:inherit;background:#243b40;border:1px solid #536d6d;color:#f2eada;border-radius:5px;padding:7px 11px}
.designer input{width:100%;background:#11272b}
.designer button{cursor:pointer}.designer button:disabled{opacity:.42;cursor:default}
.designer button:hover:not(:disabled){border-color:#d7b56f}.designer .gold{background:#d4b377;color:#11272b;font-weight:bold}
.patterns{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 16px}
.design-cols{display:grid;grid-template-columns:1.1fr 1fr;gap:16px}
.build-row{display:grid;grid-template-columns:1fr auto 22px auto;gap:7px;padding:8px 0;border-bottom:1px solid #ffffff19;align-items:center}
.build-row strong{text-align:center}.budget{display:grid;gap:8px;padding:14px;background:#0e2126;border-radius:5px}
.slots,.ring-bar{display:flex;gap:3px}.slots i,.ring-bar i{height:7px;flex:1;background:#4a5e5f;border-radius:2px}.slots .filled{background:#67c9a9}.ring-bar .taken{background:#d9955c}
.supply-card,.cp-navy{border:1px solid #637574;padding:9px;background:#142328;border-radius:5px}.supply-card.cut{border-color:#d07a52;color:#ffbe99}.ring-bar{margin:5px 0}.cp-navy summary{color:#a4dff3;cursor:pointer}.cp-navy button{width:100%;margin:5px 0}
@media(max-width:620px){.design-cols{grid-template-columns:1fr}.designer{padding:12px}}
`}</style>
{room?.campaign&&panel!==null&&!net.lobby&&<CampaignPanel key={room.pin} room={room} title={siteTitle} selected={selected} site={site} name={shownName} now={tacticalTime} busy={net.busy} note={net.note} send={net.send}
  initial={panel} close={()=>showPanel(null)} locate={(n,i,route)=>{
    pick(n,i);
    if(!route){zoomSite(n,i);return;}
    setTheater(false);setRosterOpen(false);
    const points=route.map(k=>{const [q,j]=k.split(":");return atlas[q]?.[+j]}).filter(Boolean);
    if(!points.length){zoomSite(n,i);return;}
    const xs=points.map(v=>v[1]),ys=points.map(v=>v[2]);
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    const z=Math.max(1.5,Math.min(28,860/(w+5),415/(h+5)));
    setZoom(z);setPan(bound(x+w/2-600,y+h/2-300,z));
  }} apply={(n,a,b)=>{setTheater(true);setOcean(false);setTask("order");net.setCount(n);net.setTanks(a);net.setGuns(b)}}/>}
{designing&&!room&&<div className="ops-shade" onClick={()=>setDesigning(false)}>
 <section className="designer" role="dialog" aria-label="طراحی لشکر" onClick={e=>e.stopPropagation()}>
  <div className="ops-row"><div><small>ARMY GROUP　/　ORGANIZATION</small><h2>طراحی لشکر</h2></div><button onClick={()=>setDesigning(false)}>بستن ×</button></div>
  <div className="patterns">{[...presets,...designs].map((v,i)=><button key={i} onClick={()=>{setDraft(v);setDesignNote("");}}>{v.name}</button>)}</div>
  <div className="design-cols">
   <div><input aria-label="نام لشکر" maxLength={30} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
   {kinds.filter(k=>k!=="fighter").map(k=><div className="build-row" key={k}>
    <div>{unitCatalog[k].label}<small>{unitCatalog[k].cost} خزانه · قدرت {unitCatalog[k].power}</small></div>
    <button aria-label={"کاهش "+unitCatalog[k].label} disabled={!draft.units[k]} onClick={()=>editUnit(k,-1)}>−</button>
    <strong>{draft.units[k]}</strong>
    <button aria-label={"افزایش "+unitCatalog[k].label} disabled={quantity>=15} onClick={()=>editUnit(k,1)}>+</button>
   </div>)}</div>
   <div className="budget">
     <b>{quantity} / ۱۵ یگان · قدرت پایه {kinds.reduce((s,k)=>s+draft.units[k]*unitCatalog[k].power,0)}</b>
     <div className="slots">{Array.from({length:15},(_,i)=><i key={i} className={i<quantity?"filled":""}/>)}</div>
     <span>سرعت حرکت · {draft.units.tank+draft.units.mechanized>draft.units.infantry?"سریع":"عادی"}</span>
     <small>نیاز / موجودی، با احتساب ۲۰۰ خزانه برای فرمانده</small>
     {bill.map(([label,need,have])=><div className="ops-row" key={label}><span>{label}</span><b style={{color:need>have?"#ff9885":"#94dec1"}}>{need} / {have}</b></div>)}
     <button disabled={!draft.name.trim()||!ground(draft.units)} onClick={saveDesign}>ذخیرهٔ الگو</button>
     <button className="gold" disabled={!!issue} onClick={trainDivision}>{issue||"تشکیل و استقرار در احتیاط"}</button>
     <small>{designNote||"۶ الگوی اخیر در این مرورگر ذخیره می‌شوند."}</small>
   </div>
  </div>
 </section>
</div>}

{net.lobby&&<div className="ops-shade" onClick={()=>{if(room)net.setLobby(false)}}>
  <section role="dialog" aria-modal="true" aria-label="بازی آنلاین" className="ops-lobby" onClick={e=>e.stopPropagation()}>
    {room?.campaign&&Object.entries(room.campaign.subjects).map(([q,lord])=><strong key={q}>{shownName(q)} تسلیم شد · دولت تابع {shownName(lord)}</strong>)}
    <div className="ops-row"><strong>{room&&!room.moves?"اتاق کلاسیک":"فرماندهی زنده"} · ۲ تا ۶ نفر</strong>{room&&<button onClick={()=>net.setLobby(false)}>نقشه ×</button>}</div>
    {!room?<><button aria-expanded={gallery} onClick={()=>setGallery(!gallery)}>{gallery?"بازگشت به نیروهای زمینی":"⚓ نمایش سه‌بعدی ناوگان"}</button>{gallery?<ShipShow/>:<Unit3DPreview/>}<small>نبرد آنلاین هم‌زمان · کنترل مستقیم یگان‌ها · کشتی‌سازی و فرماندهی دریایی · رقابت تیمی یا همکاری مقابل رایانه. کشور خودت را انتخاب کن و لینک اتاق را برای دوستانت بفرست. برای ورود به نقشه، یک اتاق آنلاین بساز یا با کد دعوت دوستت وارد شو.</small><label>کشور شما<select value={net.nation} onChange={e=>net.setNation(e.target.value)}>{countries.map(c=><option key={c.name} value={c.name}>{shownName(c.name)}</option>)}</select></label>
      <small>نسخه ۴۵ · خط مقدم، ذخیره و حملهٔ چندمحوره</small>
      <button className="gold" disabled={net.busy||!countries.length} onClick={()=>net.send("create")}>ساخت اتاق خصوصی</button>
      <label>کد دعوت<input dir="ltr" maxLength={12} value={net.pin} placeholder="۱۲ نویسه" onChange={e=>net.setPin(e.target.value.trim().toUpperCase())}/></label>
      <button disabled={net.busy||net.pin.length!==12||!countries.length} onClick={()=>net.send("join")}>پیوستن یا بازگشت به اتاق</button></>:<>
      <div className="ops-row"><b dir="ltr" style={{letterSpacing:2}}>{room.pin}</b><button onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname+"?room="+room.pin);net.setNote("لینک دعوت کپی شد.");}catch{net.setNote("کد بالای صفحه را برای دوستانتان بفرستید.");}}}>کپی لینک دعوت</button></div>
      {room.teams?<OperationsRoom key={room.pin+"-"+!!room.turn} room={room} busy={net.busy} send={net.send} countries={countries}
        name={shownName} siteTitle={siteTitle} locate={(n,i)=>{pick(n,i);zoomSite(n,i);net.setLobby(false)}} close={()=>net.setLobby(false)}/>:room.comms?<><div className="squad-list">
        {room.players.map((n,i)=><div className="ops-row" key={n}>
          <b style={{color:teamColors[i]}}>{room.online.includes(n)?"●":"○"} {shownName(n)} {n===room.me?"· شما":""}</b>
          <span>{room.host===n?"♛ میزبان":room.turn?Object.values(room.board).filter(v=>v[0]===n).length+" / ۱۲":!room.online.includes(n)?"قطع ارتباط":room.ready.includes(n)?"✓ آماده":"منتظر"}</span>
          {room.host===room.me&&n!==room.me&&<div>
            {room.online.includes(n)&&<button disabled={net.busy} onClick={()=>{if(confirm("میزبانی به "+shownName(n)+" منتقل شود؟"))void net.send("transfer",n)}}>واگذاری</button>}
            {!room.turn&&<button disabled={net.busy} onClick={()=>{if(confirm("حذف "+shownName(n)+" از اتاق و پاک کردن گفت‌وگو؟"))void net.send("remove",n)}}>حذف</button>}
          </div>}
        </div>)}
      </div>
      {!room.turn?room.host===room.me?<button className="gold" disabled={net.busy||room.players.length<2||room.players.some(n=>n!==room.me&&(!room.ready.includes(n)||!room.online.includes(n)))} onClick={()=>net.send("start")}>شروع نبرد · {1+room.players.filter(n=>n!==room.me&&room.ready.includes(n)&&room.online.includes(n)).length} آماده از {room.players.length}</button>:<button className="gold" disabled={net.busy} onClick={()=>net.send("ready")}>{room.ready.includes(room.me)?"✓ آماده‌ام · لغو آمادگی":"اعلام آمادگی"}</button>:room.winner&&room.host===room.me?<button className="gold" disabled={net.busy} onClick={()=>net.send("rematch")}>دور جدید با همین بازیکن‌ها</button>:<button onClick={()=>net.setLobby(false)}>بازگشت به نقشه</button>}
      <div className="radio-box">
        <div className="ops-row"><b>گفت‌وگوی عمومی اتاق</b><small>۳۰ پیام آخر · تازه‌ترین بالا</small></div>
        <form className="ops-row" onSubmit={e=>{e.preventDefault();if(message.trim()&&!net.busy)void net.send("chat",message.trim()).then(ok=>{if(ok)setMessage("")})}}>
          <input aria-label="پیام عمومی" value={message} disabled={net.busy} onChange={e=>setMessage(e.target.value)} maxLength={180} placeholder="برای همه بنویس…"/>
          <button disabled={net.busy||!message.trim()}>ارسال</button>
        </form>
        <div className="radio-scroll">{room.comms.map(([n,msg,index,time])=><div key={time}>
          <b style={{color:banner(room,n)}}>{shownName(n)}　</b>
          {index===null?<bdi>{msg}</bdi>:<button onClick={()=>{pick(msg,index);zoomSite(msg,index);net.setLobby(false)}}>◎ {siteTitle(msg,index)} · نمایش</button>}
        </div>)}</div>
      </div></>:
      <>
      {room.players.map((n,i)=><div key={n} className="ops-row"><b style={{color:teamColors[i]}}>{shownName(n)} {n===room.me?"· شما":""} {(room.host||room.players[0])===n?"· میزبان":""}</b><span>{Object.values(room.board).filter(v=>v[0]===n).length} قلمرو {room.ready?.includes(n)?"✓":""}</span></div>)}
      {!room.turn?((room.host||room.players[0])===room.me?<button className="gold" disabled={net.busy||room.players.length<2} onClick={()=>net.send("start")}>شروع بازی با اعضای فعلی</button>:<b>منتظر شروع بازی توسط میزبان</b>):<button onClick={()=>net.setLobby(false)}>بازگشت به نقشه</button>}
      </>}
      {!room.teams&&room.report.map(([n,t,owner,num,idx,kind,_result,attackerLosses=0,defenderLosses=0],i)=><small key={i}>{shownName(n)} · {kind?taskName[kind]:num+" یگان"} به {siteTitle(t,idx??0)} · کنترل {owner?shownName(owner):"بی‌طرف"}{(attackerLosses||defenderLosses)?` · تلفات مهاجم ${attackerLosses} / مدافع ${defenderLosses}`:""}</small>)}
      <button onClick={net.exit}>بازگشت به ورود آنلاین · حفظ جایگاه</button>
    </>}
    {room?.teams?<small>میزبان سرعت را تنظیم می‌کند. برای بازگشت تا ۴۸ ساعت پس از آخرین فعالیت از همین مرورگر و کد اتاق استفاده کن.</small>:(!room||room.zones)?<>
      {(!room||room.sea)&&<small>برای عبور از اقیانوس، از دو قلمرو ساحلی و دستور پیاده‌سازی استفاده کنید. محاصرهٔ ۷۵٪ شهرهای فرعی و بستن مسیر دریا، نیروی کمکی مرکز را قطع می‌کند.</small>}
      <p>ستاد مشترک · برای حمله، نشان مبدأ و سپس شهر هدف را انتخاب کنید. نشان ستاره مرکز فرماندهی است. تصرف آن مالکیت کشور را تغییر می‌دهد. هر شهر فرعی یک پایگاه مستقل با ۳ مدافع است و فتح آن تا ۳ یگان از پادگان مرکز کم می‌کند.</p>
      <small>هر روز ۶ سوخت و ۲ نیروی مرکزی می‌گیرید. بمباران ۸ سوخت و گشت ۵ سوخت مصرف می‌کند. گشت ۳۲ ساعت از یک شهر محافظت می‌کند. حملهٔ هوایی به‌تنهایی شهر را نمی‌گیرد. برای پیروزی ۱۲ مرکز را بگیرید یا آخرین بازیکن باقی‌مانده باشید.</small>
      <small>میزبان سرعت ساعت را کنترل می‌کند. با همین مرورگر و کد اتاق می‌توانید تا ۴۸ ساعت پس از آخرین فعالیت برگردید.</small>
    </>:room.moves?<>
      <p>زمان برای همه مشترک است. هر ثانیه در سرعت عادی یک ساعت بازی است. میزبان می‌تواند زمان را متوقف کند یا سرعت را تغییر دهد. برای هر بازیکن تا ۸ عملیات هم‌زمان مجاز است.</p>
      <small>از نشان قلمرو خودت مبدأ را انتخاب کن و روی کشور مقصد راست‌کلیک کن. هر حمله ۱۴ ساعت و پشتیبانی ۸ ساعت در راه است. هر ۳ ساعت درگیری، تا ۳ یگان از هر طرف کم می‌شود. کشور بی‌طرف ۴ مدافع دارد. هر روز ۲ یگان تا سقف ۱۲۰ در هر قلمرو اضافه می‌شود.</small>
      <small>با تصرف ۱۲ قلمرو یا حذف همهٔ رقبا پیروز می‌شوی. ساعت بعد از قطع اتصال هم جلو می‌رود. اتاق پس از ۴۸ ساعت بی‌فعالیتی منقضی می‌شود. برای ورود دوباره از همین مرورگر استفاده کن.</small>
    </>:<><p>هر نفر یک دستور در هر نوبت دارد. از کشورتان نیرو به هر مقصد بفرستید. کشور بی‌طرف ۴ مدافع دارد. برای فتح، نیروی بیشتری بفرستید. با انتخاب قلمرو خودی آن را تقویت کنید. در پایان نوبت به هر قلمرو ۳ یگان اضافه می‌شود. اولین نفر با ۷ قلمرو یا آخرین بازیکن باقی‌مانده برنده است.</p>
    <small>پس از ۹۰ ثانیه می‌توانید نوبت را با دستورهای ثبت‌شده تمام کنید. اتاق پس از ۴۸ ساعت بی‌فعالیتی منقضی می‌شود. برای بازگشت، با همین مرورگر و کد وارد شوید.</small></>}
    {net.note&&<b role="status">{net.note}</b>}
  </section>
</div>}
    {box&&<div style={{position:"fixed",pointerEvents:"none",zIndex:40,left:Math.min(box[0],box[2]),top:Math.min(box[1],box[3]),width:Math.abs(box[2]-box[0]),height:Math.abs(box[3]-box[1]),border:"1px solid #ffda76",background:"#efd27433"}}/>}
    <header className="world-topbar">
      <a className="world-logo" href="/">♛ <span>KINGDOMS OF WAR</span></a>
      <div className="world-era"><span className="live-dot"/> {room?.moves?"فرماندهی زنده":room?"عملیات دوستانه":"فرماندهی جهانی"} <b>{room?.moves?(room.turn?"روز "+room.turn:"آماده‌سازی"):room?"نوبت "+room.turn:"روز "+day}</b></div>
      {room?<b>{shownName(room.me)}</b>:<div className="world-top-stats"><span>◈ خزانه <b>{treasury.toLocaleString("fa-IR")}</b></span><span>▦ کارخانه <b>{factories.toLocaleString("fa-IR")}</b></span><span>♜ ارتش <b>{army.toLocaleString("fa-IR")}</b></span></div>}
      <button className="world-fullscreen" onClick={makeFull}>⛶ <span>{fullscreen?"خروج از تمام‌صفحه":"تمام‌صفحه"}</span></button>
    </header>
    <WarAudioPanel />
    <nav className="world-commandbar">
<button className="net-launch" onClick={()=>{setTab("map");setTacticalCommander("");net.setLobby(true);}}>{room?"اتاق · "+room.pin:"◉ بازی آنلاین"}</button>
{room?.moves?<div className="ops-bar livebar">
  {room.campaign&&<>
    {Object.entries(room.campaign.wars).filter(([k,t])=>k.split("|").includes(room.me)&&t>tacticalTime).map(([k,t])=><button key={k} onClick={()=>{const q=k.split("|").find(v=>v!==room.me)!;pick(q,0);zoomSite(q,0)}}>⚠ {shownName(k.split("|").find(v=>v!==room.me)!)} · {Math.ceil(t-tacticalTime)} ساعت</button>)}
    <button className="launch40" onClick={()=>showPanel(1)}>▦ ساخت‌وساز</button>
    <button className="launch40" onClick={()=>showPanel(2)}>طراحی و آموزش</button>
    <button className="launch40" onClick={()=>showPanel(6)}>سپاه و عملیات{Object.values(room.campaign.operations??{}).some(o=>o.axes&&o.active)?" ●":""}</button>
    <button onClick={()=>showPanel(0)}>جبهه و دیپلماسی</button>
    <button onClick={()=>showPanel(3)}>اقتصاد · {room.money}</button>
    <button onClick={()=>showPanel(4)}>سرزمین‌ها</button>
    <button onClick={()=>showPanel(5)}>راه‌آهن و تدارکات</button>
    {room.campaign.subjects[room.me]&&<b>تسلیم · تابع {shownName(room.campaign.subjects[room.me])}</b>}
  </>}
  {room.campaign&&<div className="online-economy" aria-label="خزانه و منابع کشور">
    <span>◈ {formatNumber(room.money??0)}</span><span>⛽ {formatNumber(room.fuel??0)}</span>
    <span>⚒ {formatNumber(room.campaign.stocks?.[room.me]?.steel??0)}</span>
    <span>▰ {formatNumber(room.campaign.stocks?.[room.me]?.coal??0)}</span>
    <span>▣ {formatNumber(room.campaign.stocks?.[room.me]?.aluminum??0)}</span>
    <span>♟ {formatNumber(room.campaign.stocks?.[room.me]?.manpower??0)}</span>
  </div>}
  <b style={{color:banner(room,room.me)}}>{teamName(room,room.me,shownName)} · {pointsFor(room,room.me)} / {room.goal??12}</b>
  {!room.turn?<button onClick={()=>net.setLobby(true)}>دعوت و شروع بازی</button>:room.winner?<b>پیروز · {teamName(room,room.winner,shownName)}</b>:<>
    <span>{room.rate?"روز "+room.turn:"متوقف"}</span><LiveTime room={room}/>
    {room.host===room.me?[0,1,2,4].map(n=><button key={n} disabled={net.busy} aria-pressed={room.rate===n} onClick={()=>net.send("speed","",n)}>{n?n+"×":"توقف"}</button>):<span>سرعت {room.rate}×</span>}
    {room.zones?<span>سوخت {room.fuel} · {Object.keys(room.moves).length} عملیات جهان</span>:net.source?<>
     <select aria-label="مبدأ عملیات" value={net.source} onChange={e=>net.setSource(e.target.value)}>{Object.entries(room.board).filter(([,v])=>v[0]===room.me).map(([n,v])=><option key={n} value={n}>{shownName(n)} · {v[1]}</option>)}</select>
     <span>به {shownName(selected)} · {room.board[selected]?.[1]??room.neutral[selected]??4}</span>
     <input aria-label="تعداد نیرو" title="تعداد یگان" type="number" min={1} max={(room.board[net.source]?.[1]??1)-1} value={net.count||""} onChange={e=>net.setCount(Number(e.target.value))}/>
     <button disabled={net.busy||net.source===selected||net.count<1||net.count>=(room.board[net.source]?.[1]??0)} onClick={()=>{void net.send("order",selected).then(ok=>{if(ok)emitWarAudio(room.board[selected]?.[0]===room.me?"move-ground":"attack-ground")})}}>{room.board[selected]?.[0]===room.me?"اعزام پشتیبانی":"آغاز حمله"}</button>
    </>:<b>بدون قلمرو</b>}
  </>}
  {room.field&&!!room.turn&&<button aria-pressed={fieldMode} onClick={()=>{setTheater(true);setOcean(false);setFieldMode(!fieldMode);setTroops([]);net.setNote("");}}>⚔ یگان‌ها {fieldMode?chosen.length:""}</button>}
  {room.wings&&!!room.turn&&!room.winner&&<button aria-pressed={isAir&&theater&&!ocean} onClick={()=>openAir("strike")}>✈ اسکادران‌ها</button>}
  {room.fleet&&!!room.turn&&<button aria-pressed={ocean} onClick={()=>{setTheater(true);setFieldMode(false);setOcean(!ocean);}}>⚓ ناوگان</button>}
  {room.comms&&<button aria-pressed={radioOpen} onClick={()=>{if(!room.turn)net.setLobby(true);else{setIntel(false);setRadioOpen(v=>!v)}}} style={{color:latestTime>readTime?"#ffcb70":"#cbece5"}}>بی‌سیم C {latestTime>readTime?"● "+room.comms.filter(m=>m[3]>readTime).length:""}</button>}
  <button onClick={()=>setIntel(v=>!v)}>{intel?"بستن گزارش":"گزارش عملیات"}</button>
</div>:
room?<div className="ops-bar">
 <b style={{color:banner(room,room.me)}}>{shownName(room.me)} · نوبت {room.turn}</b>
 {room.winner?<b>پیروز · {teamName(room,room.winner,shownName)}</b>:!room.turn?<button onClick={()=>net.setLobby(true)}>دعوت و شروع بازی</button>:!net.source?<b>تماشاگر</b>:<>
 {!room.ready.includes(room.me)?<>
 <select aria-label="مبدأ" value={net.source} onChange={e=>net.setSource(e.target.value)}>{Object.entries(room.board).filter(([,v])=>v[0]===room.me).map(([n,v])=><option key={n} value={n}>{shownName(n)} · {v[1]}</option>)}</select>
 <span>به {shownName(selected)} ({room.zones?defense:room.board[selected]?.[1]??room.neutral?.[selected]??4})</span>
 <input aria-label="تعداد نیرو" type="number" min={1} max={(room.board[net.source]?.[1]??1)-1} value={net.count||""} onChange={e=>net.setCount(Number(e.target.value))}/>
 <button disabled={net.busy||net.source===selected||net.count<1||net.count>=(room.board[net.source]?.[1]??0)} onClick={()=>{void net.send("order",selected).then(ok=>{if(ok)emitWarAudio(room.board[selected]?.[0]===room.me?"move-ground":"attack-ground")})}}>{room.board[selected]?.[0]===room.me?"تقویت":"حمله"}</button>
 <button disabled={net.busy} onClick={()=>net.send("pass")}>انتظار</button></>:<span>آماده · {room.ready.length} دستور</span>}
 {room.wait===0?<button disabled={net.busy} onClick={()=>net.send("advance")}>پایان نوبت</button>:<span>{room.wait} ثانیه</span>}
 </>}
 {net.note&&<span>{net.note}</span>}
</div>:<>
      {menu.map(m=><button key={m.id} className={tab===m.id?"chosen":""} onClick={()=>setTab(m.id)}><span>{m.icon}</span>{m.label}</button>)}
      <div className="world-player"><label>کشور من</label><select disabled={atWarWith.length>0} value={player} onChange={e=>{setPlayer(e.target.value);setSelected(e.target.value);}}>{countries.map(c=><option key={c.id} value={c.name}>{shownName(c.name)}</option>)}</select></div>
    </>}
    </nav>
    <section className={"world-main "+(wide?"expanded":"")}>
      <aside className="world-country-panel">
        <div className="world-panel-title"><div><small>WORLD ATLAS · 50M</small><h2>کشورهای جهان</h2></div><b>{countries.length.toLocaleString("fa-IR")}</b></div>
        <input className="world-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجوی کشور..." />
        <div className="world-country-list">{filtered.map(c=><button key={c.id} className={selected===c.name?"active":""} onClick={()=>{chooseCountry(c.name);focus(c.name);}}><span>{shownName(c.name)}</span><small>{c.name}</small></button>)}</div>
        <div className="world-source">مرزهای جغرافیایی: Natural Earth · World Atlas</div>
      </aside>
      <section className="world-map-area">
        <div className="world-map-heading"><div><small>GLOBAL STRATEGY MAP</small><h1>نقشه سیاسی جهان</h1></div><div className="world-map-tools">
        {!room&&<button title="Space" onClick={togglePause}>{speed?"Ⅱ توقف":"▶ ادامه"}</button>}
        {(!room||room.zones)&&<button aria-pressed={theater} onClick={()=>setTheater(v=>!v)}>ستاد B</button>}<button aria-pressed={relief} onClick={()=>setRelief(v=>!v)}>ناهمواری</button>
        {room?.campaign&&<button aria-pressed={borders} onClick={()=>showBorders(v=>!v)}>مرزها</button>}
        <button aria-pressed={water} onClick={()=>setWater(v=>!v)}>رودها</button>
        <select aria-label="فیلتر قاره" className="world-continent-filter" value={continent} onChange={e=>setContinent(e.target.value)}><option>همه قاره‌ها</option><option>آسیا</option><option>اروپا</option><option>آفریقا</option><option>آمریکای شمالی</option><option>آمریکای جنوبی</option><option>اقیانوسیه</option></select><button onClick={()=>setShowCities(v=>!v)}>{showCities?"شهرها ✓":"شهرها"}</button>{room?.turn&&<button aria-pressed={show3DUnits} onClick={()=>{setShow3DUnits(v=>!v);setThreeReady(false);}}>{show3DUnits?"۳بعدی روشن":"۳بعدی خاموش"}</button>}<button onClick={()=>setWide(v=>!v)}>{wide?"پنل‌ها":"نقشه بزرگ"}</button></div></div>
        <div className="world-map-frame" ref={frame} onContextMenu={contextOrder} onWheel={handleMapWheel} onPointerDown={startMapDrag} onPointerMove={moveMapDrag} onPointerUp={stopMapDrag} onPointerCancel={stopMapDrag}>
          {countries.length>0?<svg className={"world-map-svg "+(tacticalCommander?"world-map-tactical":"")} viewBox={mapViewBox} role="group" aria-label="نقشه واقعی مرز کشورهای جهان">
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
            <g className="world-landmass">{visibleCountries.map(c=><path key={c.id} data-place={c.name} d={c.path} style={{"--map-color":tint(c.name)} as React.CSSProperties} fill={tint(c.name)} fillRule="evenodd" fillOpacity={c.name===selected?1:.93} stroke={c.name===selected?"#fff0b4":"#23323b"} strokeWidth={c.name===selected?2.2:.85} vectorEffect="non-scaling-stroke" className="world-country-shape" onDoubleClick={()=>focus(c.name)}><title>{shownName(c.name)} · {c.name}</title></path>)}</g>
            {relief&&<image href="/atlas/relief.webp" x="0" y="0" width="1200" height="600" preserveAspectRatio="none" pointerEvents="none" opacity={zoom>60?.27:.69} style={{mixBlendMode:"soft-light"}}/>}
            {water&&<g fill="none" pointerEvents="none" stroke="#6fc2de" strokeLinejoin="round">{rivers.map((path,i)=>zoom>=[1,4,9][i]?<path key={i} d={path} vectorEffect="non-scaling-stroke" strokeWidth={Math.min(2,.45+zoom*.07)/(1+i*.4)} opacity=".73"/>:null)}</g>}
            {room?.campaign&&borders&&zoom>=2&&<Borders countries={visibleCountries} room={room} selected={selected} site={site} view={mapView}/>}
            {room?.campaign&&zoom>=1.5&&<RailwayLayer campaign={room.campaign} atlas={atlas} time={tacticalTime} px={1/zoom} player={room.me}/>}
            {room?.fronts?.length&&zoom>=2&&<g className="frontline-map-overlay" pointerEvents={borderPlacementMode?"auto":"none"} style={{cursor:borderPlacementMode?"crosshair":"default"}}>{frontSegments.map(segment=><g key={segment.key}>
              {borderPlacementMode&&<path className="front-deploy-hit" d={"M"+segment.x1+" "+segment.y1+"L"+segment.x2+" "+segment.y2} fill="none" stroke="#fff" strokeOpacity={0.001} strokeWidth={16} pointerEvents="stroke" onClick={e=>{e.stopPropagation();placeUnitsAtBorder(segment);}}/>}
              <path d={"M"+segment.x1+" "+segment.y1+"L"+segment.x2+" "+segment.y2} fill="none" stroke={borderPlacementMode?"#ffe09a":segment.active?"#f06c5e":"#e8c77d"} strokeWidth={borderPlacementMode?3.6:segment.active?2.8:2} strokeDasharray={segment.active?"5 2":"2 4"} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={segment.active?0.98:0.76} pointerEvents="none"/>
              <circle cx={(segment.x1+segment.x2)/2} cy={(segment.y1+segment.y2)/2} r={borderPlacementMode?3.1:1.8} fill={borderPlacementMode?"#fff0b0":segment.active?"#ff8a72":"#f1d99c"} stroke="#162a31" strokeWidth=".7" vectorEffect="non-scaling-stroke" pointerEvents="none"/>
            </g>)}</g>}
            <path pointerEvents="none" d={current?.path} fill="none" stroke="#ffecac" strokeWidth="2.3" vectorEffect="non-scaling-stroke"/>
<g pointerEvents="none" style={{paintOrder:"stroke",strokeLinejoin:"round",fontFamily:"Tahoma,sans-serif"}}>
 {zoom<12&&mapCountries.map(c=>{
   const [x,y]=toMapPoint(c);
   const major=["Russia","China","Brazil","Canada","United States of America","Australia","India","Algeria","Argentina","Kazakhstan","Iran","South Africa","Saudi Arabia","Greenland","Mongolia","Sudan","Mexico"].includes(c.name);
   if(!major&&zoom<3)return null;
   if(!major&&mapCountries.some(o=>o!==c&&o.path.length>c.path.length&&Math.abs(o.center[0]-c.center[0])<px*21&&Math.abs(o.center[1]-c.center[1])<px*5))return null;
   return <text key={c.name} x={x} y={y} fontSize={px*(major?12:10)} fontWeight="bold" textAnchor="middle" fill="#fff5db" stroke="#192830" strokeWidth={px*2.3}>{shownName(c.name)}</text>;
 })}
 {cities.map(([name,x,y,,capital,iso])=><g key={iso+name+x+y} transform={`translate(${x} ${y}) scale(${px})`}>
  <circle r={capital?4:2.3} fill={capital?"#ffda79":"#fff9df"} stroke="#172730" strokeWidth="1.3"/>
  <text textAnchor="middle" y="-7" fontSize={capital?13:11} fontWeight={capital?700:500} stroke="#132027" strokeWidth="2.7" fill={capital?"#ffe096":"white"}>{capital?"★ ":""}{name}</text>
 </g>)}
</g>
{(!room||room.zones)&&<g>
 {!room&&commanders.filter(c=>c.wing&&c.wing!=="grounded"&&c.airTarget&&c.order==="reserve"&&c.units.fighter>0).map(c=>{
   const from=points.get(c.positionCountry||player),n=c.airTarget!,obj=atlas[n]?.[fronts[n]?.aim??0],to=obj?pointOf(obj):points.get(n);if(!from||!to)return null;
   const mid=(from[0]+to[0])/2,top=(from[1]+to[1])/2-Math.min(45*px,14);
   const d=`M${from.join(" ")}Q${mid} ${top} ${to.join(" ")}`;
   return <g key={c.id} pointerEvents="none">
     <path d={d} fill="none" stroke="#9de6ff" strokeDasharray={px*5+" "+px*4} strokeWidth={px*1.8}/>
     <g><animateMotion dur="4s" repeatCount="indefinite" rotate="auto" path={d}/><path d="M12 0L3 -2L-3 -11L-6 -11L-4 -2L-9 -2L-12 -5L-12 5L-9 2L-4 2L-6 11L-3 11L3 2Z" fill="#c5f4ff" stroke="#103749" transform={`scale(${px})`}/></g>
   </g>;
 })}
 {zoom>=3&&Object.entries(atlas).flatMap(([n,rows])=>rows.map(([label,x,y],i)=>{
   const key=n+":"+i,owner=cityOwner(n,i),chosen=n===selected&&site===i;
   if(n!==selected&&!(room?room.zones?.[key]:atWarWith.includes(n))&&zoom<(room?.campaign?7:20))return null;
   if(Math.abs(x-600-pan.x)>1200/zoom+25||Math.abs(y-300-pan.y)>900/zoom+25)return null;
   if(room&&i===0&&room.board[n])return null;
   const color=room?(owner?banner(room,owner):"#e4d6b4"):owner===player?"#6ce4b6":atWarWith.includes(n)?"#fd8a6f":"#e8d3a5";
   return <g className="site-flag" key={key} data-city={i} data-place={n} transform={`translate(${x} ${y}) scale(${px})`} style={{cursor:"pointer"}} onClick={()=>{pick(n,i);if(tacticalCommander&&!room)assign(tacticalCommander,n);}}>
     <circle r={chosen?12:9} fill="#0e1e27" stroke={chosen?"#fff":color} strokeWidth={chosen?2.2:1.4}/>
     <text textAnchor="middle" y="4" fontSize={i?10:13} fontWeight="bold" fill={color}>{i===0?"★":room?.zones?.[key]?.[1]??"◆"}</text>
     {chosen&&<text textAnchor="middle" y="27" fill="#fff9dc" stroke="#12242a" strokeWidth={3} paintOrder="stroke" fontSize={12}>{label}</text>}
     <title>{label+" · "+shownName(n)}</title>
   </g>;
 }))}
</g>}

{(!room||room.sea)&&<g pointerEvents="none">
 {!room&&atWarWith.map(n=>{
  const v=fronts[n]?.fleet,a=v&&harbor(v.base),b=harbor(n);if(!v||!a||!b)return null;
  const f=1-v.remaining/v.travel;
  return <g key={n}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#b0e6fc" strokeDasharray={px*4+" "+px*4} strokeWidth={px*2}/>
    <g transform={`translate(${a[0]+(b[0]-a[0])*f} ${a[1]+(b[1]-a[1])*f}) scale(${px})`}><path d="M-14 -3H14L8 5H-10ZM-6 -3V-8H4V-3M0 -8V-14" fill="#cfedf8" stroke="#10212d" strokeWidth="2"/><rect x="-12" y="7" width={v.hp*.24} height="3" fill="#70dfaf"/></g>
  </g>;
 })}
 {Array.from(new Set([selected,room?net.source:seaBase??player,...(room?Object.keys(room.sea??{}):atWarWith)])).map(n=>{
   const b=harbor(n);if(!b)return null;
   const action=room?room.sea?.[n]:undefined;
   const status=room?action&&action[1]>room.elapsed?action[2]:"":fronts[n]?.fleet?.block?"blockade":"";
   if(!status&&zoom<3)return null;
   return <g key={"port"+n} transform={`translate(${b[0]} ${b[1]}) scale(${px})`}><circle r={status?17:9} fill="#0d2739" stroke={status==="blockade"?"#fb8066":"#7edbff"} strokeDasharray={status?"5 2":"none"} strokeWidth="2"/><text y="4" fill="#d9efff" textAnchor="middle" fontSize="13">⚓</text></g>;
 })}
 {trapped&&sites[0]&&<circle cx={sites[0][1]} cy={sites[0][2]} r={29*px} stroke="#f87252" strokeWidth={px*3} strokeDasharray={px*6+" "+px*3} fill="none"/>}
</g>}

{room?.fleet&&!!room.turn&&<g>
 {ocean&&waters.map(([n,x,y],i)=>{
   const balance=power(i),color=balance>0?"#76e8c5":balance<0?"#ff816f":"#b7dbed";
   return <g key={n} transform={`translate(${x} ${y}) scale(${px})`} style={{cursor:"pointer"}} onClick={e=>{e.stopPropagation();setWaterZone(i);}}>
    <title>{n}</title>
    {i===waterZone&&<circle r="31" stroke="#ffcd72" fill="#efca8222" strokeDasharray="5 4"/>}
    <path d="M0 -13L13 0L0 13L-13 0Z" fill="#0a2233" stroke={color} strokeWidth="2"/>
    <text y="4" textAnchor="middle" fill={color} fontSize="11">{balance||"⚓"}</text>
    {(zoom>=5||i===waterZone)&&<text fill={color} fontSize="11" textAnchor="middle" y="26" stroke="#0b2637" strokeWidth="3" paintOrder="stroke">{n}</text>}
   </g>
 })}
 <NavalLayer threeD={show3DUnits&&threeReady} room={room} zoom={zoom} px={px} open={ocean&&theater} selected={vessel} inspect={(id,s)=>{
    if(s.ready>room.elapsed){net.setNote("شناور هنوز در مسیر است.");return;}
    if(s.owner!==room.me){setRaidId(id);openAir("raid");return;}
    if(s.kind==="cargo"){net.setSource(s.port);net.setBase(0);setTask("landing");setOcean(false);net.setNote("شهر مقصد را انتخاب کن.");return;}
    setVessel(id);setWaterZone(s.zone<0?sector[s.port]:s.zone);net.setNote("");emitWarAudio("naval-select");
 }}/>
</g>}
{room?.moves&&<Paths zoom={zoom} atlas={atlas} room={room} points={points} px={px} threeD={show3DUnits&&threeReady}/>}
{room&&Object.entries(room.board).map(([name,[owner,units]])=>{
 const c=countries.find(x=>x.name===name);if(!c)return null;const [x,y]=room.zones&&atlas[name]?.length?pointOf(atlas[name][0]):toMapPoint(c);
 return <g key={name} className="net-marker" data-city="0" data-place={name} transform={`translate(${x} ${y}) scale(${px})`} style={{cursor:"pointer"}} onClick={()=>{pick(name,0);if(owner===room.me){net.setSource(name);net.setBase(0);}}}>
   <rect x="-18" y="-11" width="36" height="22" rx="4" fill="#10242b" stroke={net.source===name&&!net.base?"#fff":banner(room,owner)} strokeWidth="2"/>
   <text fill="white" textAnchor="middle" fontSize="12" y="4">{units}</text>
 </g>;
})}
{room?.field&&!!room.turn&&(fieldMode||zoom>=7)&&<FieldLayer zoom={zoom} room={room} px={px} ids={chosen} toggle={toggleUnit} active={fieldMode} visual={!(show3DUnits&&threeReady)}/>}
{room?.teams&&room.comms?.filter(m=>m[2]!==null&&(room.serverTime??0)-m[3]<35).slice(0,4).map(([sender,country,index,t,channel])=>{
 const place=atlas[country]?.[index??0],pos=place?pointOf(place):points.get(country);if(!pos)return null;
 const color=channel?banner(room,sender):"#f9cf76";
 return <g key={t} pointerEvents="none" transform={`translate(${pos[0]} ${pos[1]}) scale(${px})`}>
   <circle r="24" stroke={color} strokeWidth="2" strokeDasharray="6 3" fill="none"/>
   <circle r="24" stroke={color} strokeWidth="2" fill="none"><animate attributeName="r" from="24" to="45" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" from="0.9" to="0" dur="2s" repeatCount="indefinite"/></circle>
   <rect x="-56" y="-49" width="112" height="21" rx="4" fill="#0c1e28" stroke={color}/>
   <text textAnchor="middle" fontSize="11" y="-35" fill={color}>{channel?"تیم":"همه"} · {shownName(sender).slice(0,13)}</text>
 </g>;
})}
{!room&&<>            <g className="world-tactical-units">
              {commanders.filter(c=>commanderSize(c)>0).map(c=>{const place=countries.find(x=>x.name===(c.positionCountry||player))??countries.find(x=>x.name===player);if(!place)return null;const basePoint=armyPoint(c,place);const stack=commanders.filter(unit=>commanderSize(unit)>0&&(countries.find(x=>x.name===(unit.positionCountry||player))?.name===place.name));const stackIndex=Math.max(0,stack.findIndex(unit=>unit.id===c.id));const stackAngle=(Math.PI*2*stackIndex)/Math.max(1,stack.length);const stackRadius=stack.length>1?24*px:0;const x=basePoint[0]+Math.cos(stackAngle)*stackRadius;const y=basePoint[1]+Math.sin(stackAngle)*stackRadius;const dominant=(Object.keys(c.units) as UnitType[]).sort((a,b)=>c.units[b]-c.units[a])[0];const tank=dominant==="tank"||dominant==="mechanized";return <g key={"unit-"+c.id} transform={`translate(${x} ${y}) scale(${px})`} className="world-unit-sprite" role="button" tabIndex={0} aria-label={"انتخاب "+c.name} style={{pointerEvents:"all",cursor:"pointer"}} onClick={e=>{e.stopPropagation();setTacticalCommander(c.id);setMode("auto");setHint(c.name);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){setTacticalCommander(c.id);setHint(c.name);}}}>
                <rect x="-20" y="-14" width="40" height="28" rx="4" fill={c.order==="attack"?"#823e33":c.order==="defend"?"#224f65":"#233e37"} stroke={tacticalCommander===c.id?"#ffdf78":"#ede4c9"} strokeWidth={tacticalCommander===c.id?3:1.3}/>
                <rect x="-16" y="-8" width="17" height="12" fill="none" stroke="white"/>
                {dominant==="fighter"?<path d="M-8 -9L-6 -4L1 0V2L-6 0L-8 4L-10 0L-16 2V0L-10 -4Z" fill="#b9ebfa"/>:tank?<ellipse cx="-7.5" cy="-2" rx="7" ry="4" fill="none" stroke="white"/>:dominant==="artillery"?<circle cx="-7.5" cy="-2" r="3" fill="white"/>:<path d="M-16 -8L1 4M1 -8L-16 4" stroke="white"/>}
                <text x="10" y="2" textAnchor="middle" fontSize="11" fill="white">{commanderSize(c)}</text>
                <rect x="-16" y="8" width="32" height="3" fill="#172023"/><rect x="-16" y="8" width={32*(c.org??100)/100} height="3" fill="#80dfaa"/>
                <title>{c.name} · {unitCatalog[dominant].label}</title>
              </g>;})}
              {isDrawingOrder&&tacticalDraft.length>1&&<polyline points={tacticalDraft.map(p=>p.join(",")).join(" ")} className="world-tactical-draft" vectorEffect="non-scaling-stroke"/>}
            </g>
            <g className="world-frontlines">
              {commanders.filter(c=>c.order!=="reserve"&&c.frontCountry).map(c=>{
                const origin=countries.find(x=>x.name===player);
                const target=countries.find(x=>x.name===c.frontCountry);
                if(!origin||!target)return null;
                const attacking=c.order==="attack";
                const routeCountries=(c.route??[]).map(name=>countries.find(x=>x.name===name)).filter((x):x is Country=>!!x);
                const routePoints=attacking&&routeCountries.length>1?routeCountries.map(toMapPoint):[toMapPoint(origin),toMapPoint(target)];
                if(attacking&&atlas[target.name]?.length)routePoints[routePoints.length-1]=pointOf(atlas[target.name][fronts[target.name]?.aim??0]??atlas[target.name][0]);
                if(attacking&&c.voyage&&routePoints.length&&harbor(c.route?.[0]??player))routePoints[0]=harbor(c.route?.[0]??player)!;
                const routePath=routePoints.map(([x,y],i)=>(i?"L ":"M ")+x+" "+y).join(" ");
                return <g key={c.id}><path d={routePath} markerEnd="url(#ops-arrow)" className={attacking?"world-frontline-attack":"world-frontline-defend"}/></g>;
              })}
            </g>
            <defs><marker id="ops-arrow" markerUnits="userSpaceOnUse" markerWidth={12*px} markerHeight={12*px} viewBox="0 0 10 10" refX="10" refY="5" orient="auto"><path d="M0 0L10 5L0 10L3 5Z" fill="#ffe199"/></marker></defs>
          </>}
            {room?.campaign?.operations&&zoom>=1.5&&<OperationsLayer plans={room.campaign.operations} atlas={atlas} px={px}/>}
          {room?.campaign&&zoom>=4&&<Engagements room={room} px={px} atlas={atlas} time={tacticalTime}/>}
          </svg>:<div className="world-loading">{loadError||"در حال دریافت نقشه دقیق کشورهای جهان..."}</div>}
          {room?.turn&&show3DUnits&&<Tactical3DLayer units={tacticalUnits} effects={tacticalEffects} viewBox={mapView} onReady={setThreeReady}/>}
          <div className="world-map-controls"><button onClick={()=>zoomBy(1.65)} aria-label="بزرگ‌نمایی">＋</button><button onClick={()=>zoomBy(1/1.65)} aria-label="کوچک‌نمایی">−</button><button onClick={()=>{setZoom(1);setPan({x:0,y:0});}} aria-label="بازنشانی نقشه">↺</button><small>{Number(zoom.toFixed(1))}×</small></div><div className="world-map-compass">N<br/>▲</div>
{theater&&(!room||room.zones)&&tab==="map"&&<section className="command-pocket" onWheel={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
  <div className="cp-top"><div><small>JOINT COMMAND　/　{room?"LIVE":"SOLO"}</small><strong>{shownName(selected)}</strong></div>
    <button onClick={()=>zoomSite(selected,site)} title="تمرکز روی هدف">◎</button><button onClick={()=>setTheater(false)} title="بستن ستاد">×</button>
  </div>
  <div className="cp-main">
    {room?.campaign&&<div className="front40">
      <b>{siteTitle(selected,site)} · {room.campaign.subjects[selected]?"تابع "+shownName(room.campaign.subjects[selected]):shownName(foe40)}</b>
      {sites.length>0&&<small>کنترل شما · {Math.round(sites.filter((_,i)=>cityOwner(selected,i)===room.me).length*100/sites.length)}٪ شهرهای راهبردی</small>}
      {war40!==undefined&&<span>{war40>tacticalTime?"آغاز جنگ تا "+Math.ceil(war40-tacticalTime)+" ساعت":"جنگ فعال"}</span>}
      <button onClick={()=>showPanel(foe40===room.me?1:0)}>{foe40===room.me?"ساخت، آموزش و مدیریت":"جبهه، اعلام جنگ و همسایه‌ها"}</button>
      {room.campaign.jobs[selected+":"+site]&&<span>پایان پروژه تا {Math.max(0,Math.ceil(room.campaign.jobs[selected+":"+site].due-tacticalTime))} ساعت</span>}
      {chosen.length>0&&fieldMode&&<>
       <small>مبدأ {siteTitle(room.field![chosen[0]].area,room.field![chosen[0]].site??0)} · {chosen.length} یگان</small>
       <button disabled={net.busy} onClick={()=>{void net.send("stage",selected,0,site,JSON.stringify(chosen)).then(ok=>{if(ok)emitWarAudio("move-ground")})}}>استقرار پشت مرز {siteTitle(selected,site)}</button>
       <button disabled={net.busy} onClick={()=>{void net.send(foe40===room.me?"march":"assault",selected,0,site,JSON.stringify(chosen)).then(ok=>{if(ok){emitWarAudio(foe40===room.me?"move-ground":"attack-ground");setTroops([])}})}}>{foe40===room.me?"حرکت به شهر":"حمله با یگان‌های منتخب"}</button>
      </>}
      <small>خط‌چین تیره مرز استان است. خط روشن مرز منطقهٔ نبرد است. نواحی هم‌مرز با انتخاب شما طلایی هستند.</small>
      {room.campaign.offers[pair(room.me,foe40)]?.startsWith(foe40+":")&&<button onClick={()=>showPanel(0)}>پیشنهاد دیپلماتیک دریافتی</button>}
      {room.campaign.deals[pair(room.me,foe40)]?.[0]===foe40&&<button onClick={()=>showPanel(3)}>پیشنهاد معامله دریافتی</button>}
      {net.note&&<span role="status">{net.note}</span>}
    </div>}
    {room?.field&&!!room.turn&&!room.winner&&<div className="supply-card">
      <button aria-pressed={fieldMode} onClick={()=>{setOcean(false);setFieldMode(!fieldMode);setTroops([])}}>{fieldMode?"پایان کنترل مستقیم":"⚔ کنترل مستقیم یگان‌ها"}</button>
      {fieldMode&&<>
       <div className="cp-line"><b>پادگان {shownName(selected)}</b><span>{room.board[selected]?.[0]===room.me?room.board[selected][1]:0} یگان</span></div>
       <small>مرکز خودی را انتخاب کن. هر یگان از پادگان جدا می‌شود. تانک ۲ و ضدتانک ۱ سوخت مصرف می‌کند.</small>
       <div className="cp-line">تعداد {batch}<input type="range" min="1" max="8" value={batch} onChange={e=>setBatch(+e.target.value)}/></div>
       <div style={{display:"flex",gap:3}}>{(Object.keys(corps) as Model[]).map(k=><button style={{flex:1,padding:3}} key={k} disabled={net.busy||room.board[selected]?.[0]!==room.me||room.board[selected]?.[1]<=batch} onClick={()=>net.send("muster",k,batch,0,selected)}>
        <svg viewBox="-33 -40 66 60" width="62" height="56"><Figure kind={k} color={banner(room,room.me)}/></svg><br/>{corps[k]}</button>)}</div>
       <b>انتخاب شده · {chosen.length}</b>
       <small>کلیک یا کشیدن کادر برای انتخاب، Shift برای افزودن، Alt و کشیدن برای جابه‌جایی نقشه. روی خاک خودی برای حرکت و روی شهر برای حمله یا پیوستن به پادگان راست‌کلیک کن.</small>
       <small>یگان‌های نزدیک شهر هنگام حمله به دفاع می‌پیوندند. ضدتانک یک زرهی را متوقف می‌کند.</small>
       <div className="cp-line"><button onClick={()=>setTroops(Object.keys(room.field??{}).filter(id=>room.field?.[id].owner===room.me&&room.field[id].area===selected))}>همهٔ این کشور</button><button onClick={()=>setTroops([])}>لغو انتخاب</button></div>
       {chosen.length>0&&<button disabled={net.busy} onClick={()=>net.send("return",room.field![chosen[0]].area,0,0,JSON.stringify(chosen))}>بازگشت به پادگان</button>}
       {net.note&&<b role="status">{net.note}</b>}
      </>}
    </div>}
{room?.fleet&&!!room.turn&&<details className="admiralty" open={ocean} onToggle={e=>setOcean(e.currentTarget.open)}>
  <summary>⚓ فرماندهی دریایی　·　{room.money} اعتبار</summary>
  {ocean&&<ShipShow initial={chosenShip?.kind??"war"} health={chosenShip?.hp??100} destroyed={!!chosenShip?.sunk}/> }
  <div className="cp-line"><b>کشتی‌سازی</b><small>روزانه ۴ اعتبار پایه</small></div>
  <select aria-label="بندر ساخت" value={port} onChange={e=>setPortChoice(e.target.value)}>
    {ports.map(n=><option key={n} value={n}>{shownName(n)} · {waters[sector[n]][0]}</option>)}
  </select>
  {!port?<small>برای ساخت کشتی ابتدا مرکز یک کشور ساحلی را تصرف کن.</small>:<>
  <select aria-label="فرمانده کشتی" value={captain} onChange={e=>setCaptain(+e.target.value)}>
    {admirals.map((n,i)=><option key={n} value={i}>{n} · {["حرکت سریع‌تر","قدرت محاصره ۱+","ترابری ۱۸ یگان"][i]}</option>)}
  </select>
  <div className="cp-grid">{Object.entries(shipbook).map(([k,[title,cost]])=>{
    const m=shipMaterials[k],stock=room.campaign?.stocks?.[room.me]??{};
    const affordable=(room.money??0)>=cost&&(stock.steel??0)>=m.steel&&(stock.coal??0)>=m.coal&&(stock.aluminum??0)>=m.aluminum&&(room.fuel??0)>=m.fuel;
    return <button key={k} disabled={net.busy||!!room.winner||!affordable||k==="dock"&&owned.some(([,v])=>v.kind==="dock"&&v.port===port)} onClick={()=>net.send("build",k,captain,0,port)}>
      {title} · {cost}<small>{m.steel} فولاد · {m.coal} زغال · {m.aluminum} آلومینیوم · {m.fuel} سوخت</small>
    </button>;
  })}</div>
  <small>عدد روی دکمه هزینه و زمان ساخت به ساعت است. اسکلهٔ فعال هر روز ۹ اعتبار و ۲ سوخت از تجارت خودکار می‌دهد.</small>
  </>}
  <div className="cp-line"><b>ناوگان من</b><span>{owned.length} / ۲۴</span></div>
  {owned.map(([id,s])=>{
    const left=Math.ceil(s.ready-room.elapsed),isDock=s.kind==="dock",cargo=s.kind==="cargo",z=s.zone<0?sector[s.port]:s.zone;
    const state=room.sea?.[s.port];
    const blocked=power(z)<0||state?.[2]==="blockade"&&state[1]>room.elapsed&&!allied(room,s.owner,state[0]);
    return <button key={id} aria-pressed={vessel===id} disabled={isDock||left>0} onClick={()=>{
      if(cargo){net.setSource(s.port);net.setBase(0);setTask("landing");setOcean(false);net.setNote("شهر ساحلی مقصد را انتخاب کن.");}
      else {setVessel(id);setWaterZone(z);net.setNote("");}
    }}>{shipbook[s.kind][0]} · {shownName(s.port)} {isDock?"":"· "+admirals[s.capt]}
    <small>{left>0?(s.zone>=0?"حرکت":cargo?"آماده‌سازی یا بازگشت":"ساخت")+" · "+left+" ساعت":isDock?room.board[s.port]?.[0]!==room.me?"بندر از دست رفت":blocked?"تجارت متوقف":"تجارت فعال":cargo?"حمل تا "+(s.capt===2?18:12)+" یگان · انتخاب مبدأ":s.zone<0?"آماده در بندر":waters[z][0]}</small></button>
  })}
  {!!wrecks.length&&<small style={{color:"#f4b4a0"}}>شناورهای غرق‌شده: {wrecks.map(([,s])=>shipbook[s.kind][0]).join("، ")}</small>}
  {chosenShip&&!route(chosenShip.zone<0?chosenShip.port:chosenShip.zone,waterZone)&&<small>هیچ مسیر آبی پیوسته‌ای تا مقصد وجود ندارد.</small>}
  <b>کنترل دریا · {waters[waterZone][0]}</b>
  <select aria-label="محدوده محاصره" value={waterZone} onChange={e=>setWaterZone(+e.target.value)}>{waters.map(([n],i)=><option key={n} value={i}>{n}</option>)}</select>
  <small>برتری تیم {power(waterZone)} · {Object.keys(sector).filter(n=>sector[n]===waterZone).map(shownName).join("، ")||"آب‌های آزاد"}</small>
  <button className="cp-primary" disabled={!chosenShip||!route(chosenShip.zone<0?chosenShip.port:chosenShip.zone,waterZone)||chosenShip.ready>room.elapsed||chosenShip.zone===waterZone||!!room.winner||net.busy||(room.fuel??0)<4} onClick={()=>{void net.send("sail",vessel,0,waterZone).then(ok=>{if(ok)emitWarAudio("naval-move")})}}>{chosenShip?"اعزام "+shipbook[chosenShip.kind][0]+" · ۴ سوخت":"یک شناور رزمی آماده انتخاب کن"}</button>
  <small>روی لوزی دریا کلیک کن. قدرت ناو جنگی ۳، زیردریایی ۴ و هواپیمابر ۶ است. برتری دشمن تجارت را قطع و نیروی ورودی را نصف می‌کند. هواپیمابر مستقر ۳ آسیب به حملهٔ هوایی ساحلی اضافه می‌کند.</small>
  {net.note&&<b role="status">{net.note}</b>}
</details>}

    {room?.comms&&!!room.turn&&<div className="cp-line">
      {room.teams?.[room.me]&&<button style={{color:banner(room,room.me)}} disabled={net.busy} onClick={()=>net.send("ping",selected,0,site)}>◎ نشان تیمی</button>}
      <button disabled={net.busy} onClick={()=>net.send("signal",selected,0,site)}>◎ نشان عمومی</button>
    </div>}
    <div className="cp-line"><b>اهداف راهبردی</b><span>{room?defense+" مدافع":atWar?(front.control??[]).filter(v=>v===100).length+" شهر در کنترل":"انتخاب شهر"}</span></div>
    {!room&&atWarWith.length>0&&<select aria-label="جابه‌جایی بین جبهه‌ها" value={atWar?selected:""} onChange={e=>{if(e.target.value){chooseCountry(e.target.value);focus(e.target.value);}}}><option value="">جبهه‌های فعال · {atWarWith.length}</option>{atWarWith.map(n=><option key={n} value={n}>{shownName(n)} · {fronts[n]?.progress??0}٪</option>)}</select>}
    {sites.length?<div className="cp-sites">{sites.map(([label],i)=>{
      const own=cityOwner(selected,i),held=own===(room?.me??player),level=held?100:atWar&&!room?front.control?.[i]??0:0;
      return <button key={i} aria-pressed={i===site} onClick={()=>{pick(selected,i);zoomSite(selected,i);}}>
        <em style={{color:held?"#66edc0":room&&own?banner(room,own):"#e2b96e"}}>{i?"◆":"★"}</em>
        <span>{label}{room?.campaign&&coastal.has(selected+":"+i)?" ⚓":""}</span><small>{room?own?shownName(own):"بی‌طرف":held?"✓":atWar?level+"٪":i?"شهر":"مرکز"}</small>
        {level>0&&<i style={{width:level+"%"}}/>}
      </button>;
    })}</div>:<small>{mapError?"خطای دریافت شهرها":Object.keys(atlas).length?"عملیات در سطح قلمرو":"در حال بارگذاری شهرها…"}</small>}
    {((room?.sea&&room.turn>0)||(!room&&atWar))&&<div className={"supply-card "+(trapped?"cut":"")}>
      <div className="cp-line"><b>{trapped?"محاصرهٔ کامل":outside>=needRing(sites.length)?"مسیر دریایی باز است":"وضعیت تدارکات"}</b>{sites.length>=3&&<span>{outside} / {needRing(sites.length)} شهر</span>}</div>
      {sites.length>=3&&<div className="ring-bar">{sites.slice(1).map((row,i)=><i key={i} title={row[0]} className={(room?room.zones?.[selected+":"+(i+1)]?.[0]&&!allied(room,room.zones?.[selected+":"+(i+1)]?.[0],room.board[selected]?.[0]):front.control?.[i+1]===100)?"taken":""}/>)}</div>}
      <small>{trapped?room?"توقف نیروی کمکی · روزانه ۲ مدافع کمتر تا حداقل ۱":"توقف جذب نیرو · افت روحیه و دفاع":sites.length<3?"تعداد شهرها برای محاصره کافی نیست.":"برای محاصره، ۷۵٪ شهرهای فرعی را بگیر"+(harbor(selected)?" و مسیر دریایی را ببند.":".")}</small>
      {onDuty&&room&&<small>⚓ {taskName[onDuty[2]]} · {shownName(onDuty[0])} · {Math.ceil(onDuty[1]-room.elapsed)} ساعت</small>}
    </div>}
    {!room&&atWar&&harbor(selected)&&<details className="cp-navy" open={!!fleet||separated(player,selected)}>
      <summary>⚓ فرماندهی دریایی · {fleet?.status??"آماده‌سازی"}</summary>
      {fleet&&<><small>سلامت ناوگان {fleet.hp}٪ · مقاومت دشمن {fleet.enemy}٪</small><progress max="100" value={fleet.hp}/></>}
      {(!fleet||fleet.hp<=0)?<button disabled={!seaBase||stock.steel<24||treasury<120} onClick={deployFleet}>{!seaBase?"ابتدا یک ساحل به دست بیاور":(fleet?"تعمیر و اعزام":"اعزام ناوگان")+" · ۱۲۰ خزانه و ۲۴ فولاد"}</button>:<button onClick={()=>changeFront({fleet:undefined})}>فراخوان ناوگان</button>}
      <small>مصرف روزانه ۴ نفت · پیاده‌سازی از احتیاط پس از بستن مسیر، ۸ نفت برای هر لشکر</small>
      {fleet?.block&&commanders.filter(c=>ground(c.units)&&c.order==="reserve").map(c=><button key={c.id} disabled={stock.oil<8} onClick={()=>land(c)}>پیاده‌سازی {c.name} · {fleet.travel+1} روز</button>)}
    </details>}

    {room?<>{!room.turn?<button className="cp-primary" onClick={()=>net.setLobby(true)}>دعوت از دوستان و شروع</button>:room.winner?<strong>پیروز · {teamName(room,room.winner,shownName)}</strong>:<>
      <div className="cp-line"><b>مبدأ عملیات</b><span>{source?.count??0} یگان</span></div>
      <select aria-label="انتخاب پایگاه" value={net.source+":"+net.base} onChange={e=>{const [n,i]=e.target.value.split(":");net.setSource(n);net.setBase(+i);net.setNote("");}}>
       {bases.map(b=><option key={b.n+b.i} value={b.n+":"+b.i}>{siteTitle(b.n,b.i)} · {shownName(b.n)} ({b.count})</option>)}
      </select>
      <div className="cp-grid">{((room.sea?["order","armor","strike","patrol","blockade","escort","landing",...(room.wings?["raid"]:[])]:["order","armor","strike","patrol"]) as Task[]).map((t,i)=><button key={t} aria-pressed={task===t} onClick={()=>{if(flightTask(t)){setFieldMode(false);setOcean(false);}setTask(t);net.setNote("");}}>{["▤","◆","✈","◈","⚓","◇","⇥","✈"][i]}　{taskName[t]}</button>)}</div>
      {task==="raid"&&<>
        <select className="air-target" aria-label="هدف دریایی" value={raid?raidId:""} onChange={e=>{setRaidId(e.target.value);net.setNote("")}}>
          <option value="">{targets.length?"انتخاب شناور یا اسکله":"هیچ هدف آماده‌ای در دسترس نیست"}</option>
          {targets.map(([id,s])=><option key={id} value={id}>{targetLabel(s)} · {id.slice(0,4)}</option>)}
        </select>
        {raid&&<small>{targetLabel(raid)}</small>}
      </>}
      {shipOnly?<small>{task==="escort"?"اسکورت ۳۶ ساعت مسیر را باز نگه می‌دارد و نیمی از موج پیاده‌سازی را دفع می‌کند.":"محاصره ۷۲ ساعت راه دریایی را می‌بندد. اسکورت فعال می‌تواند آن را دفع کند."}</small>:isAir?room.wings?<AirGroup wings={room.wings} me={room.me} time={room.elapsed} burn={burn} slot={flightSlot}
        choose={n=>{setFlightSlot(n);net.setNote("");emitWarAudio("air-select")}} service={()=>net.send("service","",flightSlot)} money={room.money??0} busy={net.busy}/>:<div className="cp-line"><b>گروه‌های آماده</b><span>{3-airCount} از ۳</span></div>:<div className="cp-line"><input type="range" min="1" max={Math.max(1,(source?.count??1)-1)} aria-label="تعداد نیرو" value={net.count} onChange={e=>net.setCount(+e.target.value)}/><input type="number" min="1" aria-label="یگان‌های اعزامی" value={net.count||""} onChange={e=>net.setCount(+e.target.value)}/></div>}
      {room.comms&&task==="order"&&<div className="supply-card mix">
        <div className="cp-line"><b>ترکیب ستون زمینی</b><span>پیاده {Math.max(0,net.count-net.tanks-net.guns)}</span></div>
        <div className="cp-line">تانک · {net.tanks}<input type="range" aria-label="تانک" min={0} max={6} value={net.tanks} onChange={e=>net.setTanks(+e.target.value)}/></div>
        <div className="cp-line">توپخانه · {net.guns}<input type="range" aria-label="توپخانه" min={0} max={6} value={net.guns} onChange={e=>net.setGuns(+e.target.value)}/></div>
        <small>هر جفت تانک یا یک تانک تنها، سقف ضربه را یک واحد افزایش می‌دهد. هر توپ یک مدافع را در آغاز نبرد حذف می‌کند و یک ساعت به مسیر اضافه می‌کند.</small>
        <button onClick={()=>{net.setTanks(0);net.setGuns(0)}}>فقط پیاده</button>
      </div>}
      {helping&&!isAir&&!shipOnly&&<small>با رسیدن به شهر متحد، فرماندهی این نیروها به او منتقل می‌شود.</small>}
      {(task!=="raid"||raid)&&<div className="cp-line"><span>{duration} ساعت تا هدف</span><span>{expense} سوخت از {room.fuel}</span></div>}
      {shield&&shield[1]>room.elapsed&&<small>پوشش هوایی {shownName(shield[0])} · {Math.ceil(shield[1]-room.elapsed)} ساعت</small>}
      {((isAir&&!room.wings)||Object.values(room.moves??{}).some(m=>flightTask(m.kind)))&&<div className="supply-card mix air-ops" aria-live="polite"><div className="cp-line"><b>عملیات هوایی آنلاین</b><span>{airCount} پرواز شما</span></div>{Object.entries(room.moves??{}).filter(([,m])=>flightTask(m.kind)).slice(0,6).map(([id,m])=><div className="cp-line" key={id}><span>{taskName[m.kind!]} · {flightPlace(m)} · {shownName(m.owner)}</span><b>{m.fighting?"درگیری":Math.max(0,Math.ceil(m.due-room.elapsed))+" ساعت"}</b></div>)}{!Object.values(room.moves??{}).some(m=>flightTask(m.kind))&&<small>در حال حاضر هیچ پرواز فعالی وجود ندارد.</small>}<small>گشت دفاعی از شهر و بندر آن محافظت می‌کند.</small></div>}
      <button disabled={net.busy||!!noOrder} className="cp-primary" onClick={()=>{void net.send(task,task==="raid"?raidId:selected,isAir?(room.wings?flightSlot:0):net.count,site).then(ok=>{if(!ok)return;if(isAir)emitWarAudio(task==="patrol"?"air-patrol":"air-strike");else if(task==="landing")emitWarAudio("naval-landing");else if(shipOnly)emitWarAudio("naval-command");else if(task==="armor")emitWarAudio("attack-ground");else emitWarAudio("move-ground")})}}>{noOrder||(task==="raid"?"اعزام برای حمله به "+(raid?shipbook[raid.kind][0]:"هدف دریایی"):((homeSite&&!isAir&&!shipOnly?(helping?"واگذاری به متحد":"تقویت"):taskName[task])+" · "+(shipOnly?shownName(selected):siteTitle(selected,site))))}</button>
      <small>{shipOnly?"حداکثر دو مأموریت دریایی هم‌زمان":task==="landing"?"پیش از پیاده‌سازی ساحل را محاصره کن تا هنگام ورود یک یگان از دست ندهی.":task==="raid"?"با تغییر موقعیت هدف، حمله خطا می‌رود. گشت شهر از بندر هم دفاع می‌کند.":task==="strike"?"آسیب به پادگان به سلامت اسکادران بستگی دارد. گشت دشمن می‌تواند حمله را دفع کند.":task==="patrol"?"۳۲ ساعت پوشش دفاعی بر فراز شهر خودی.":site?"فتح شهر، دفاع مرکز را تضعیف می‌کند و مبدأ تازه‌ای می‌دهد.":"با تصرف مرکز، کنترل کشور تغییر می‌کند."}</small>
      {net.note&&<div className="cp-note">{net.note}</div>}
    </>}</>:<>
      <button onClick={()=>{setDesignNote("");setDesigning(true);}}>▤ طراحی لشکر · الگوها</button>
      {!commanders.length&&<button className="cp-primary" onClick={starter}>دریافت رایگان ارتش آغازین · ۳ گروه</button>}
      {selected!==player&&!conqueredCountries.includes(selected)&&!atWar&&<button onClick={declareWar}>اعلام جنگ به {shownName(selected)} · ۱۰۰</button>}
      {atWar&&<><div className="cp-line"><b>جبهه · {siteTitle(selected,front.aim??0)}</b><span>{front.progress}٪</span></div><progress value={front.progress} max="100"/>
      <div className="cp-intel"><div><small>نیروی حاضر</small><b>{arrivedAttackers.reduce((n,c)=>n+commanderSize(c),0)}</b></div><div><small>جنگندهٔ حریف</small><b>{enemyAir}</b></div><div><small>پدافند حریف</small><b>{opponent.units.antiAir}</b></div></div>
      <div className="cp-line"><span>تلفات ما {front.lost} · حریف {front.killed}</span><span>{supported?"پشتیبانی هوایی":"تدارکات "+clamp(preview.supply*100)+"٪"}</span></div><small>{front.report} · هدف پیروزی، مرکز و حداقل {required(sites.length)} شهر با احتساب مرکز</small></>}
      {!!commanders.length&&<>
      <div className="cp-line"><b>نیروی زمینی</b><button onClick={()=>setTab("army")}>مدیریت ارتش</button></div>
      {commanders.filter(c=>ground(c.units)>0).map(c=><div className="cp-unit" key={c.id}>
       <button aria-pressed={tacticalCommander===c.id} onClick={()=>{const selecting=tacticalCommander!==c.id;setTacticalCommander(selecting?c.id:"");if(selecting)emitWarAudio("select-ground")}}>{c.name} · {commanderSize(c)}<small>{c.order==="reserve"?"احتیاط":c.order==="defend"?"دفاع":c.positionCountry===c.frontCountry?"رسیده":c.voyage?"دریا "+Math.round((c.leg??0)*100)+"٪":"در حرکت"} · {c.org??100}٪</small></button>
       {atWar&&<button onClick={()=>issueCommanderOrder(c.id,"attack",selected)} disabled={c.order==="attack"&&c.frontCountry===selected}>اعزام</button>}
       {c.order!=="reserve"&&<button onClick={()=>issueCommanderOrder(c.id,"reserve","")}>برگشت</button>}
      </div>)}
      {atWar&&<button className="cp-primary" disabled={!front.active&&!arrivedAttackers.length} onClick={launchBattle}>{front.active?"توقف پیشروی":arrivedAttackers.length?"آغاز پیشروی · ۵۰":"منتظر رسیدن نیروها"}</button>}
      <div className="cp-line"><b>✈ فرماندهی هوایی</b><span>نفت {(economyByCountry[player]??makeEconomy(player)).oil}</span></div>
      {wing?<>
       <select aria-label="گروه پرواز" value={wing.id} onChange={e=>setAirLeader(e.target.value)}>{flyers.map(c=><option key={c.id} value={c.id}>{c.name} · {c.units.fighter} جنگنده</option>)}</select>
       <div className="cp-grid">{(["escort","strike","sweep","grounded"] as Wing[]).map(w=><button key={w} aria-pressed={wingTask===w} onClick={()=>setWingTask(w)}>{wingName[w]}</button>)}</div>
       <small>{wingTask==="escort"?"افزایش قدرت پیشروی زمینی":wingTask==="strike"?"کاهش استحکامات و روحیهٔ دشمن":wingTask==="sweep"?"درگیری با جنگنده‌های دشمن":"پایان مأموریت و بازیابی آمادگی"} · هر پرواز ۳ نفت</small>
       <button disabled={!atWar&&wingTask!=="grounded"} onClick={dispatchWing}>{wingTask==="grounded"?"بازگشت به پایگاه":"صدور دستور پرواز"}</button>
       {wing.airTarget&&<small>{wingName[wing.wing??"grounded"]} · {shownName(wing.airTarget)} · {fronts[wing.airTarget]?.airReport}</small>}
      </>:<small>یک فرمانده با جنگنده در وضعیت احتیاط لازم است.</small>}
      </>}
      {tradeMessage&&<div className="cp-note" role="status">{tradeMessage}</div>}
      <div className="cp-line"><button onClick={()=>setSpeed(speed?0:6)}>{speed?"توقف":"ادامه"}</button><button onClick={()=>setSpeed(20)}>سرعت ۲۰×</button><button onClick={()=>tick.current()}>روز بعد</button></div>
    </>}
  </div>
</section>}

{room?.comms&&!!room.turn&&!net.lobby&&(radioOpen?<MapRadio key={room.pin} room={room} send={net.send} busy={net.busy} note={net.note} close={()=>setRadioOpen(false)} name={shownName} place={siteTitle} focus={(n,i)=>{pick(n,i);zoomSite(n,i)}}/>:
 latestTime>readTime&&room.comms[0]?.[0]!==room.me&&<button className="radio-alert" onClick={()=>{setIntel(false);setRadioOpen(true)}}>◉ {room.comms[0]?.[4]?"پیام تیمی":"پیام عمومی"} · {shownName(room.comms[0][0])}</button>)}
{room?.moves&&intel&&<section className="war-log" onPointerDown={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
  <div className="ops-row"><strong>مرکز عملیات</strong><button onClick={()=>setIntel(false)}>×</button></div>
  {room.players.map((n,i)=><div key={n} className="ops-row"><span style={{color:banner(room,n)}}>{room.bots?.includes(n)?"⚙":room.online.includes(n)?"●":"○"} {shownName(n)} {room.host===n?"♛":""}</span><span>{Object.values(room.board).filter(a=>a[0]===n).length} قلمرو</span></div>)}
  <h4>در حال اجرا · {Object.keys(room.moves).length}</h4>
  {!Object.keys(room.moves).length&&<small>مبدأ را با کلیک چپ روی نشان خودت انتخاب کن. برای اعزام سریع روی مقصد راست‌کلیک کن.</small>}
  {Object.entries(room.moves).map(([id,m])=><div key={id} className="march" style={{borderRightColor:banner(room,m.owner)}}>
   <button onClick={()=>focus(m.dst)}>{m.kind?taskName[m.kind]:""} {shownName(m.src)} ← {flightPlace(m)}</button>
   {m.fighting&&<small>سلامت مهاجم {combatHealth(room,m).attack} · سلامت پادگان {combatHealth(room,m).defense} · تا تبادل بعدی {Math.max(0,Math.ceil(m.due-tacticalTime))} ساعت</small>}
   {m.axis!==undefined&&<small>محور {m.axis} · امتیاز آتش از آمادگی +{m.planning??0} · سلامت ستون {Math.round(m.hp??0)}</small>}
   {m.effectiveness!==undefined&&<small>توان رزمی ستون · {m.effectiveness}٪</small>}
   {!!(m.tanks||m.guns)&&<small>ترکیب اولیه · {m.tanks} تانک و {m.guns} توپ</small>}
   <div className="ops-row">{m.units} یگان · {m.fighting?"درگیری":"حرکت"} · {Math.ceil(m.due-room.elapsed)} ساعت
    {m.owner===room.me&&!m.fighting&&(m.base?room.zones?.[m.src+":"+m.base]?.[0]:room.board[m.src]?.[0])===room.me&&<button disabled={net.busy} onClick={()=>net.send("recall",id)}>فراخوان</button>}</div>
  </div>)}
  {!!room.report.length&&<h4>رویدادهای اخیر</h4>}
  {room.report.map(([n,t,owner,num,idx,kind,result,attackerLosses=0,defenderLosses=0],i)=><p key={i}>{shownName(n)} · {kind?taskName[kind]:num+" یگان"} · {result??(siteTitle(t,idx??0)+" · کنترل "+(owner?shownName(owner):"بی‌طرف"))}{(attackerLosses||defenderLosses)?<small className="field-loss-report"> · تلفات مهاجم {attackerLosses} / مدافع {defenderLosses}</small>:null}</p>)}
</section>}
          <div className="ops-dock">
  {room?.moves&&!theater&&net.note&&<small role="status">{net.note}</small>}
  <b>{room?shownName(selected)+" · "+(room.zones?defense:room.board[selected]?.[1]??room.neutral?.[selected]??4):hint||shownName(selected)}</b>
  {room?.field&&!!room.turn&&!room.winner&&!rosterOpen&&<button className="field-roster-open" aria-pressed={rosterOpen} onClick={()=>setRosterOpen(v=>!v)}>نمایش فرماندهان</button>}
  {room?.field&&!!room.turn&&!room.winner&&rosterOpen&&<section className="field-command-center" aria-label="فرماندهی یگان‌ها">
    <div className="field-command-head">
      <div><strong>فرماندهان ارتش</strong><small>{borderPlacementMode?"حالت مرزچینی فعال · "+chosen.length+" یگان انتخاب‌شده؛ روی خط مرزی کلیک کن.":chosen.length+" یگان انتخاب‌شده · برای الحاق، یگان را روی تصویر فرمانده بکشید یا انتخاب کنید."}</small></div>
      <button className="field-front-toggle" aria-pressed={borderPlacementMode} disabled={!room?.fronts?.length} title="انتخاب یگان‌ها و کلیک روی خط مرزی برای استقرار" onClick={()=>{setBorderPlacementMode(v=>!v);setFieldMode(true);setTheater(true);setOcean(false);if(zoom<2)zoomBy(2/Math.max(zoom,1));}}>{borderPlacementMode?"خروج از مرزچینی":"مرزچینی"}</button>
      <button onClick={()=>showPanel(6)}>سازمان سپاه و عملیات</button>
      <button className="field-roster-close" title="بستن پنل فرماندهان" aria-label="بستن پنل فرماندهان" onClick={()=>{setRosterOpen(false);setBorderPlacementMode(false);}}>× بستن</button>
      <div className="field-new-commander">
        <input aria-label="نام فرمانده جدید" value={newMarshalName} maxLength={25} placeholder="نام فرمانده" onChange={e=>setNewMarshalName(e.target.value)}/>
        <button disabled={net.busy||armyCommanders.length>=8||(room.money??0)<12||(onlineStocks.manpower??0)<2} onClick={()=>void net.send("marshal",newMarshalName.trim()||"فرمانده جدید",0).then(ok=>{if(ok)setNewMarshalName("");})}>+ استخدام · ۱۲</button>
      </div>
    </div>
    <div className="field-unit-roster" aria-label="یگان‌های آماده">
      {playerFieldUnits.map(([id,u])=>{
        const key=u.class??u.kind,assigned=armyCommanders.find(c=>c.id===u.commander),moving=u.due>tacticalTime;
        return <button key={id} className="field-unit-card" draggable={!moving} disabled={moving} aria-pressed={chosen.includes(id)} title={fieldLabels[key]??corps[u.kind]}
          onClick={e=>{setFieldMode(true);setTheater(true);setOcean(false);toggleUnit(id,e.shiftKey||e.ctrlKey);}}
          onDragStart={e=>{e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move";if(!chosen.includes(id))setTroops([id]);}}>
          <span className="field-unit-icon"><FieldUnitGlyph kind={key}/></span><b>{fieldLabels[key]??corps[u.kind]}</b>
          <small>{siteTitle(u.area,u.site??0)}</small><small className="field-unit-supply">تدارکات {Math.round(u.supply??100)}٪</small><em>{assigned?.name??"نیروی آزاد"}</em>
        </button>;
      })}
      {!playerFieldUnits.length&&<small>هنوز یگان میدانی ندارید؛ از «طراحی و آموزش» نیرو بسازید یا از پادگان مستقر کنید.</small>}
    </div>
    <div className="field-commander-roster">
      {armyCommanders.map(c=>{
        const assigned=playerFieldUnits.filter(([,u])=>u.commander===c.id),ids=assigned.map(([id])=>id);
        const friendly=foe40===room.me,hostile=foe40!==room.me&&!allied(room,room.me,foe40);
        const ready=assigned.filter(([,u])=>u.due<=tacticalTime).length;
        const orderLabel=friendly?"دفاع / تقویت":hostile&&war40!==undefined&&war40<=tacticalTime?"حمله":hostile&&war40!==undefined?"استقرار":"انتخاب هدف";
        const traitLabel=c.trait===0?"تهاجمی":c.trait===1?"دفاعی":"تدارکات";
        return <article key={c.id} className={"field-commander-card"+(selectedArmyCommander===c.id?" selected":"")}
          onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect="move";}}
          onDrop={e=>{e.preventDefault();assignArmyUnits(c.id,e.dataTransfer.getData("text/plain"));}}>
          <button className="field-commander-face" aria-label={"انتخاب یا الحاق نیرو به "+c.name} onClick={()=>chosen.length?assignArmyUnits(c.id):selectArmyCommander(c.id)}>
            <CommanderPortrait trait={c.trait}/>
          </button>
          <div className="field-commander-info"><b>{c.name}</b><small>{traitLabel} · {ids.length} یگان</small><small>{ready} آماده</small></div>
          <button className="field-commander-select" onClick={()=>selectArmyCommander(c.id)}>انتخاب</button>
          <button className="field-commander-order" disabled={net.busy||!ready||(!friendly&&(!hostile||war40===undefined))} onClick={()=>orderArmyCommander(c.id)}>{orderLabel}</button>
          <div className="field-commander-progression">
            <div className="field-commander-xp"><b>سطح {c.level??1}</b><span>XP {c.xp??0} · امتیاز مهارت {c.skillPoints??0}</span></div>
            <div className="field-xp-track"><span style={{width:Math.min(100,(c.xp??0)%100)+"%"}}/></div>
            <small className="field-commander-record">{c.battles??0} درگیری · {c.wins??0} پیروزی · {c.losses??0} یگان ازدست‌رفته</small>
            <div className="field-skill-grid">
              {([
                ["attack","حمله",c.skills?.attack??(c.trait===0?1:0)],
                ["defense","دفاع",c.skills?.defense??(c.trait===1?1:0)],
                ["armor","زره",c.skills?.armor??0],
                ["logistics","تدارکات",c.skills?.logistics??(c.trait===2?1:0)]
              ] as const).map(([skill,label,rank])=><button key={skill} className="field-skill-button" disabled={net.busy||(c.skillPoints??0)<1||rank>=5}
                title={(c.skillPoints??0)<1?"برای ارتقا به امتیاز مهارت نیاز است.":rank>=5?"حداکثر سطح مهارت":"مصرف یک امتیاز مهارت و ۱۰ اعتبار"}
                onClick={()=>void net.send("upgrade",skill,0,0,c.id)}>{label} {rank}<b>+</b></button>)}
            </div>
          </div>
        </article>;
      })}
      <button className="field-unassigned-drop" onClick={()=>chosen.length&&assignArmyUnits("reserve")}
        onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect="move";}}
        onDrop={e=>{e.preventDefault();assignArmyUnits("reserve",e.dataTransfer.getData("text/plain"));}}>
        <strong>نیروهای آزاد</strong><b>{playerFieldUnits.filter(([,u])=>!u.commander).length}</b><small>برای خارج کردن نیرو از فرمانده، اینجا رها کنید.</small>
      </button>
    </div>
    <div className="field-front-section">
      <div className="field-front-heading"><strong>خطوط مقدم</strong><small>{(room.fronts??[]).filter(front=>front.active).length} جبهه فعال · خطوط مرزی روی نقشه</small></div>
      {!!room.fronts?.length?<div className="field-front-roster">
        {room.fronts.map(front=><button key={front.id} className="field-front-card" onClick={()=>{pick(front.enemy,front.enemySite);zoomSite(front.enemy,front.enemySite);setFieldMode(true);setOcean(false);}}>
          <span className="field-front-title">{shownName(front.own)} ↔ {shownName(front.enemy)}</span>
          <span className={front.active?"field-front-status active":"field-front-status"}>{front.active?"جنگ فعال":"آغاز جنگ در "+front.remaining+" ساعت"}</span>
          <span className="field-front-progress"><i style={{width:Math.min(100,Math.max(0,front.progress))+"%"}}/></span>
          <small>{front.progress}% پیشروی · {front.segments} بخش مرزی</small>
          <small>{front.friendlyTroops} نیرو در برابر {front.enemyTroops} · {front.status}</small>
          <em>انتخاب جبهه و شهر مرزی</em>
        </button>)}
      </div>:<small className="field-front-empty">جبهه زمینی ندارید. پس از اعلام جنگ با کشور هم‌مرز، اینجا محل انتخاب جبهه خواهد بود.</small>}
    </div>
  </section>}
  {!room&&!theater&&commanders.some(c=>commanderSize(c)>0)&&<select aria-label="انتخاب نیروی روی نقشه" value={tacticalCommander} onChange={e=>{setTacticalCommander(e.target.value);setHint("");}}>
   <option value="">انتخاب نیرو</option>{commanders.filter(c=>commanderSize(c)>0).map(c=><option key={c.id} value={c.id}>{c.name} · {commanderSize(c)}</option>)}
  </select>}
  {!room&&tacticalCommander&&<>
   <select aria-label="نوع دستور" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="auto">خودکار</option><option value="attack">حمله</option><option value="defend">دفاع</option></select>
   <span>مقصد را لمس کن</span><button onClick={()=>{setTacticalCommander("");setHint("");}}>لغو</button>
  </>}
  {!room&&atWarWith.includes(selected)&&!tacticalCommander&&<button onClick={()=>setTab("war")}>عملیات · {front.progress}٪</button>}
  <button onClick={()=>focus(selected)}>تمرکز</button>
</div>

        </div>
        <div className="world-map-footer"><span>{room?.moves?"راست‌کلیک روی مقصد · اعزام سریع":"طلایی · قلمرو شما   /   قرمز · دشمن"}</span><span className="pc-keys">WASD حرکت · F تمرکز · M نقشه · Space توقف</span><span>{failed?"خطای دریافت شهرها":!showCities?"شهرها خاموش":zoom<3?"برای دیدن شهرها زوم کنید":cities.length+" شهر در نما"}</span><a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a><a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 · adapted</a></div>
      </section>
      <aside className="world-detail-panel">
        <small>COUNTRY INTELLIGENCE</small>
        <div className="world-country-emblem">{currentInfo?.flag?<img src={currentInfo.flag} alt={"پرچم "+shownName(selected)} referrerPolicy="no-referrer"/>:<span>{currentInfo?.cca2?String.fromCodePoint(...currentInfo.cca2.toUpperCase().split("").map(c=>127397+c.charCodeAt(0))):"♜"}</span>}</div>
        <h2>{current?shownName(current.name):shownName(selected)}</h2>
        <p className="world-country-en">{selected}</p>
        <div className="world-detail-rule"/>
        <div className="world-detail-row"><span>وضعیت</span><b>{room?(room.board[selected]?shownName(room.board[selected][0]):"بی‌طرف"):selected===player?"کشور تحت فرمان شما":"کشور مستقل"}</b></div>
        <div className="world-detail-row"><span>پایتخت</span><b>{currentInfo?.capital??"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>جمعیت</span><b>{currentInfo?formatNumber(currentInfo.population):"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>مساحت (km²)</span><b>{currentInfo?formatNumber(currentInfo.area):"در حال دریافت"}</b></div>
        <div className="world-detail-row"><span>قاره</span><b>{currentInfo?.region??(current?continentOf(current):"—")}</b></div>
        <div className="world-detail-row"><span>منطقه جغرافیایی</span><b>{currentInfo?.subregion??"—"}</b></div>
        {room?<b>یگان‌ها · {room.zones?defense:room.board[selected]?.[1]??room.neutral?.[selected]??4}</b>:<><div className="world-economy-box"><div className="world-economy-title"><span>اقتصاد و منابع بازی</span><small>موجودی · تولید روزانه</small></div>{([["نفت","oil","oilRate"],["فولاد","steel","steelRate"],["زغال‌سنگ","coal","coalRate"],["آلومینیوم","aluminum","aluminumRate"],["نیروی انسانی","manpower","manpowerRate"]] as const).map(([label,key,rate])=><div className="world-economy-row" key={key}><span>{label}</span><b>{formatNumber(currentEconomy[key])}</b><small>+{formatNumber(currentEconomy[rate])}/روز</small></div>)}<div className="world-economy-industry"><span>ظرفیت صنعتی</span><b>{formatNumber(currentEconomy.industry)}</b></div></div>
        <button disabled={atWarWith.length>0} className="world-select-country" onClick={()=>{setPlayer(selected);setTab("map");}}>♛ انتخاب به‌عنوان کشور من</button>
        </>}<p className="world-detail-hint">کشور دلخواه را از فهرست یا مستقیماً روی نقشه انتخاب کنید.</p>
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
<button className="world-war-peace" disabled={!atWarWith.includes(selected)} onClick={makePeace}>درخواست صلح · ۱۵۰ خزانه</button></div></>}{conqueredCountries.length>0&&<div className="world-war-conquests"><b>قلمروهای تصرف‌شده</b><div>{conqueredCountries.map(name=><span key={name}>{shownName(name)}</span>)}</div></div>}{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}<small className="world-market-note">سنگر دفاعی هر روز تقویت می‌شود. ضدتانک مقابل زرهی و پدافند مقابل جنگنده مؤثر است. فقط نیروهای زمینی می‌توانند سرزمین بگیرند. پیشرفت جنگ به‌صورت خودکار ذخیره می‌شود.</small></div>:<div className="world-army-center"><div className="world-market-head"><b>ستاد کل نیروهای مسلح</b><small>ظرفیت هر فرمانده: ۱۵ یگان</small></div>{clock}<div className="world-tactical-command"><b>فرمان مستقیم روی نقشه</b><small>فرمانده را انتخاب کنید، سپس مسیر حرکت را با ماوس روی نقشه بکشید تا نیرو به سمت آن جبهه حرکت کند.</small><select value={tacticalCommander} onChange={e=>{setTacticalCommander(e.target.value);setMode("auto");if(e.target.value)setTab("map");}}><option value="">انتخاب فرمانده برای دستور نقشه</option>{commanders.filter(c=>commanderSize(c)>0).map(c=><option key={c.id} value={c.id}>{c.name} · {commanderSize(c)} یگان</option>)}</select><span>{tacticalCommander?"حالا روی نقشه از محل نیرو به سمت مقصد بکشید.":"ابتدا یک فرمانده دارای یگان انتخاب کنید."}</span></div><div className="world-army-overview"><div><span>فرماندهان</span><b>{commanders.length}</b></div><div><span>کل یگان‌ها</span><b>{commanders.reduce((s,c)=>s+commanderSize(c),0)}</b></div><div><span>یگان‌های مستقر</span><b>{commanders.filter(c=>c.order!=="reserve").reduce((s,c)=>s+commanderSize(c),0)}</b></div></div><div className="world-commander-create"><label>نام فرمانده</label><input value={commanderName} onChange={e=>setCommanderName(e.target.value)} maxLength={32}/><button onClick={createCommander} disabled={commanders.length>=12}>استخدام فرمانده · ۲۰۰ خزانه</button></div><div className="world-recruit-box"><b>تولید یگان</b><select value={unitToRecruit} onChange={e=>setUnitToRecruit(e.target.value as UnitType)}>{(Object.keys(unitCatalog) as UnitType[]).map(t=><option key={t} value={t}>{unitCatalog[t].label} · {unitCatalog[t].cost} خزانه</option>)}</select><small>نیاز منابع: {unitCatalog[unitToRecruit].manpower} نیروی انسانی · {unitCatalog[unitToRecruit].steel} فولاد · {unitCatalog[unitToRecruit].oil} نفت · {unitCatalog[unitToRecruit].aluminum} آلومینیوم</small></div>{commanders.length===0?<p className="world-market-message">فرمانده‌ای ندارید؛ ابتدا فرمانده استخدام کنید.</p>:<div className="world-commanders-list">{commanders.map(c=><article className="world-commander-card" key={c.id}><div className="world-commander-title"><b>{c.name}</b><span>{commanderSize(c)} / ۱۵</span></div><div className="world-commander-units">{(Object.keys(unitCatalog) as UnitType[]).filter(t=>c.units[t]>0).map(t=><span key={t}>{unitCatalog[t].label}: {c.units[t]}</span>)}{commanderSize(c)===0&&<small>بدون یگان</small>}</div><div className="world-commander-meter"><i style={{width:(commanderSize(c)/15*100)+"%"}}/></div><button className="world-recruit-button" disabled={commanderSize(c)>=15} onClick={()=>recruitUnit(c.id)}>ساخت یگان انتخاب‌شده</button><small>آمادگی {c.org??100}٪ · سنگر {c.dig??0} از ۵ · بازیابی روزانه در احتیاط ۱۶٪</small><label>استقرار در مرز</label><select value={c.frontCountry} onChange={e=>setCommanders(prev=>prev.map(x=>x.id===c.id?{...x,frontCountry:e.target.value,order:"reserve",positionCountry:player,route:[],dig:0}:x))}><option value="">بدون استقرار</option>{countries.filter(x=>x.name!==player&&!conqueredCountries.includes(x.name)).map(x=><option key={x.id} value={x.name}>{shownName(x.name)}</option>)}</select><div className="world-commander-orders"><button className={c.order==="reserve"?"active":""} onClick={()=>issueCommanderOrder(c.id,"reserve","")}>احتیاط</button><button className={c.order==="defend"?"active":""} disabled={!c.frontCountry} onClick={()=>issueCommanderOrder(c.id,"defend",c.frontCountry)}>دفاع</button><button className={c.order==="attack"?"active":""} disabled={!c.frontCountry||!atWarWith.includes(c.frontCountry)} onClick={()=>issueCommanderOrder(c.id,"attack",c.frontCountry)}>حمله</button></div><small>ماموریت: {c.order==="reserve"?"احتیاط":c.order==="defend"?"دفاع از مرز":"پیشروی به "+shownName(c.frontCountry)}{c.order==="attack"&&c.route?.length? " · موقعیت: "+shownName(c.positionCountry??player)+(c.positionCountry===c.frontCountry?" · رسیده به جبهه":" · "+Math.max(0,c.route.length-1-(c.route.indexOf(c.positionCountry??player)))+" مرحله تا هدف"): ""}</small></article>)}</div>}{tradeMessage&&<p className="world-market-message">{tradeMessage}</p>}<small className="world-market-note">هر یگان یک جایگاه از ۱۵ ظرفیت فرمانده را می‌گیرد. هزینه تولید از منابع کشور شما کم می‌شود.</small></div>}<button className="world-drawer-close" onClick={()=>setTab("map")}>بازگشت به نقشه ×</button></section>}
  </main>;
}

