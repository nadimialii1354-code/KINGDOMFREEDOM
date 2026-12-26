"use client";
import {useMemo} from "react";
import {edges,type Campaign,type WorldAtlas} from "./Campaign";

type Point={x:number;y:number};
type Curve={a:Point;b:Point;c:Point};
type TrackGeometry={id:string;owner:string;level:number;path:string;rails:[string,string];sleepers:string};
type TrainSprite={id:string;owner:string;slot:number;x:number;y:number;angle:number;moving:boolean;cargo:number;fuel:number};

function cityPoint(key:string,atlas:WorldAtlas):Point|null{
 const [country,index]=key.split(":");
 const site=atlas[country]?.[Number(index)];
 return site?{x:site[1],y:site[2]}:null;
}
function curveFor(from:string,to:string,atlas:WorldAtlas):Curve|null{
 const a=cityPoint(from,atlas),c=cityPoint(to,atlas),edge=edges[from]?.[to]??edges[to]?.[from];
 if(!a||!c||!edge)return null;
 return {a,b:{x:edge[0],y:edge[1]},c};
}
function pointOn(q:Curve,t:number):Point{
 const u=1-t;
 return {x:u*u*q.a.x+2*u*t*q.b.x+t*t*q.c.x,y:u*u*q.a.y+2*u*t*q.b.y+t*t*q.c.y};
}
function tangentOn(q:Curve,t:number):Point{
 return {x:2*(1-t)*(q.b.x-q.a.x)+2*t*(q.c.x-q.b.x),y:2*(1-t)*(q.b.y-q.a.y)+2*t*(q.c.y-q.b.y)};
}
function linePath(points:Point[]){
 return points.map((p,i)=>(i?"L":"M")+p.x.toFixed(2)+" "+p.y.toFixed(2)).join("");
}
function geometry(id:string,owner:string,level:number,q:Curve):TrackGeometry{
 const center=Array.from({length:25},(_,i)=>pointOn(q,i/24));
 const offset=(sign:number)=>center.map((p,i)=>{
  const t=i/24,v=tangentOn(q,t),len=Math.hypot(v.x,v.y)||1,nx=-v.y/len,ny=v.x/len;
  return {x:p.x+nx*sign*1.9,y:p.y+ny*sign*1.9};
 });
 const sleepers:string[]=[];
 for(let t=.04;t<.98;t+=.075){
  const p=pointOn(q,t),v=tangentOn(q,t),len=Math.hypot(v.x,v.y)||1,nx=-v.y/len,ny=v.x/len;
  sleepers.push("M"+(p.x-nx*4.2).toFixed(2)+" "+(p.y-ny*4.2).toFixed(2)+"L"+(p.x+nx*4.2).toFixed(2)+" "+(p.y+ny*4.2).toFixed(2));
 }
 return {id,owner,level,path:linePath(center),rails:[linePath(offset(-1)),linePath(offset(1))],sleepers:sleepers.join("")};
}
function trainSprite(id:string,train:NonNullable<Campaign["trains"]>[string],time:number,atlas:WorldAtlas):TrainSprite|null{
 const route=train.route??[];
 if(train.status==="moving"&&route.length>1){
  const duration=Math.max(.001,(train.due??time+1)-(train.start??time));
  const progress=Math.max(0,Math.min(.999999,(time-(train.start??time))/duration));
  const segments=route.length-1,global=progress*segments,index=Math.min(segments-1,Math.floor(global)),local=global-index;
  const q=curveFor(route[index],route[index+1],atlas);
  if(q){
   const p=pointOn(q,local),v=tangentOn(q,local);
   return {id,owner:train.owner,slot:train.slot,x:p.x,y:p.y,angle:Math.atan2(v.y,v.x)*180/Math.PI,moving:true,cargo:train.cargo,fuel:train.fuel};
  }
 }
 const at=cityPoint(train.at,atlas);
 return at?{id,owner:train.owner,slot:train.slot,x:at.x,y:at.y,angle:0,moving:false,cargo:train.cargo,fuel:train.fuel}:null;
}
export function RailwayLayer({campaign,atlas,time,px,player}:{campaign:Campaign;atlas:WorldAtlas;time:number;px:number;player:string}){
 const tracks=useMemo(()=>{
  const rows:TrackGeometry[]=[];
  for(const [id,line] of Object.entries(campaign.railways??{})){
   const q=curveFor(line.from,line.to,atlas);if(q)rows.push(geometry(id,line.owner,line.level,q));
  }
  return rows;
 },[campaign.railways,atlas]);
 const construction=useMemo(()=>{
  const rows:{id:string;owner:string;path:string}[]=[];
  for(const [from,job] of Object.entries(campaign.jobs??{})){
   if(job.act!=="rail"||!job.to)continue;
   const q=curveFor(from,job.to,atlas);if(!q)continue;
   rows.push({id:from+"|"+job.to,owner:job.owner,path:"M"+q.a.x+" "+q.a.y+"Q"+q.b.x+" "+q.b.y+" "+q.c.x+" "+q.c.y});
  }
  return rows;
 },[campaign.jobs,atlas]);
 const hubs=useMemo(()=>Object.entries(campaign.hubs??{}).flatMap(([id,hub])=>{
  const p=cityPoint(id,atlas);return p?[{id,hub,...p}]:[];
 }),[campaign.hubs,atlas]);
 const trains=useMemo(()=>Object.entries(campaign.trains??{}).flatMap(([id,train])=>{
  const sprite=trainSprite(id,train,time,atlas);return sprite?[sprite]:[];
 }),[campaign.trains,atlas,time]);
 return <g className="railway-layer" pointerEvents="none">
  {tracks.map(line=><g key={line.id} className={line.owner===player?"rail-track-own":"rail-track-other"}>
   <path d={line.path} fill="none" stroke="#101a20" strokeWidth="8" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
   <path d={line.path} fill="none" stroke="#564a3c" strokeWidth="5.4" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
   <path d={line.sleepers} fill="none" stroke="#9b8260" strokeWidth="2.2" strokeLinecap="square" vectorEffect="non-scaling-stroke"/>
   {line.rails.map((rail,i)=><g key={i}>
    <path d={rail} fill="none" stroke="#27363c" strokeWidth="3.1" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
    <path d={rail} fill="none" stroke={line.owner===player?"#d8e1dd":"#9ca9a9"} strokeWidth="1.45" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
   </g>)}
  </g>)}
  {construction.map(line=><path key={line.id} d={line.path} fill="none" stroke="#e8c77d" strokeWidth="2.4" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" opacity=".9"/>)}
  {hubs.map(({id,hub,x,y})=><g key={id} transform={"translate("+x+" "+y+") scale("+px+")"} className="rail-hub-marker">
   <circle r="13" fill="#0b1c23" stroke={hub.owner===player?"#6fe1b2":"#ed9b7c"} strokeWidth="1.8"/>
   <path d="M-9 -3L0 -10L9 -3V7H-9Z" fill="#29464b" stroke="#d6e2dc" strokeWidth="1.1"/>
   <path d="M-10 -3H10M-5 -1V5M0 -1V5M5 -1V5" fill="none" stroke="#e9c989" strokeWidth="1.3"/>
   <rect x="-2.2" y="1" width="4.4" height="6" rx=".5" fill="#10232a"/>
   <circle cx="8" cy="-9" r="2.1" fill={hub.stock>0?"#67e3b2":"#d58a68"} className="rail-hub-light"/>
  </g>)}
  {trains.map(train=><g key={train.id} transform={"translate("+train.x+" "+train.y+") rotate("+train.angle+") scale("+px+")"} className="rail-train-sprite">
   <ellipse cx="-5" cy="8" rx="27" ry="4.5" fill="#071116" opacity=".55"/>
   <rect x="-34" y="-5" width="15" height="10" rx="2" fill="#304a4d" stroke="#d1b77e" strokeWidth="1"/>
   <rect x="-17" y="-6" width="15" height="11" rx="2" fill="#40585a" stroke="#d1b77e" strokeWidth="1"/>
   <rect x="-31" y="-3" width="8" height="5" rx="1" fill="#d0a65f"/>
   <rect x="-14" y="-4" width="9" height="6" rx="1" fill="#d0a65f"/>
   <rect x="-1" y="-7" width="20" height="13" rx="2.2" fill="#1d5551" stroke="#e4c17c" strokeWidth="1.25"/>
   <path d="M2 -7V-12H12L17 -7Z" fill="#31766c" stroke="#e4c17c" strokeWidth="1"/>
   <rect x="5" y="-10" width="4" height="3" rx=".5" fill="#c7e4df"/>
   <rect x="12" y="-10" width="3" height="3" rx=".5" fill="#c7e4df"/>
   <path d="M19 -4L23 -2V4L19 5Z" fill="#d1a65f" stroke="#f5d99a" strokeWidth=".8"/>
   <rect x="0" y="-2" width="3" height="4" rx=".5" fill="#e3bd6e"/>
   {[-29,-17,-11,2,14].map((x,i)=><g key={i}><circle cx={x} cy="6" r="3.2" fill="#111a20" stroke="#d3d8d2" strokeWidth=".9"/><circle cx={x} cy="6" r="1.15" fill="#a7b6b1"/></g>)}
   <circle cx="22" cy="0" r="2.1" fill="#fff1b7" className="rail-train-headlight"/>
   {train.moving&&<g className="rail-smoke"><circle cx="7" cy="-16" r="3.2" fill="#dce4df" opacity=".7"/><circle cx="13" cy="-20" r="2.4" fill="#dce4df" opacity=".48"/><circle cx="18" cy="-24" r="1.8" fill="#dce4df" opacity=".3"/></g>}
   <title>قطار {train.slot} · {train.cargo} تدارکات</title>
  </g>)}
 </g>;
}
