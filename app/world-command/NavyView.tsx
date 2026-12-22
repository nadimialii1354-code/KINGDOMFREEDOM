"use client";
import {useState,useRef,useEffect} from "react";
import {project} from "./shipmesh";
import {banner,type CoalitionState} from "./OperationsRoom";

const vessels:Record<string,string>={war:"ناو جنگی",carrier:"ناو هواپیمابر",sub:"زیردریایی",cargo:"ترابری"};
function draw(canvas:HTMLCanvasElement,kind:string,yaw:number,tilt:number){
 const ctx=canvas.getContext("2d");if(!ctx)return;
 const n=canvas.width,data=ctx.createImageData(n,n);
 data.data.set(project(kind,yaw,tilt,n));ctx.putImageData(data,0,0)
}
const frames=new Map<string,string>();
function frame(kind:string,angle:number){
 const key=kind+":"+angle;
 const prev=frames.get(key);if(prev)return prev;
 const c=document.createElement("canvas");c.width=c.height=176;
 draw(c,kind,angle*Math.PI/12,.58);
 const url=c.toDataURL();frames.set(key,url);return url
}
export function ShipIcon({kind,dx,dy,color,moving,chosen=false}:{kind:string;dx:number;dy:number;color:string;moving:boolean;chosen?:boolean}){
 const angle=Math.round(Math.atan2(-dy/.548,dx)*12/Math.PI);
 const [image,setImage]=useState("");
 useEffect(()=>{setImage(frame(kind,angle))},[kind,angle]);
 return <g>
   <ellipse rx="28" ry="12" cy="5" fill="#00182985" stroke={chosen?"#ffde83":color} strokeWidth={chosen?2.4:1}/>
   {moving&&<g transform={`rotate(${Math.atan2(dy,dx)*180/Math.PI})`} stroke="#b4edff" strokeWidth="1.7" strokeDasharray="5 4" fill="none" opacity=".7">
    <path d="M-9 -2Q-25 -3 -46 -10M-9 2Q-25 3 -46 10M-14 0H-44"><animate attributeName="stroke-dashoffset" from="0" to="-18" dur="1s" repeatCount="indefinite"/></path>
   </g>}
   {image&&<image href={image} x="-32" y="-32" width="64" height="64" pointerEvents="none"/>}
 </g>
}

function Model({kind,small=false}:{kind:string;small?:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const start=useRef<number[]|null>(null);
 const [view,setView]=useState([-.48,small?.19:.43]);
 useEffect(()=>{
  const id=requestAnimationFrame(()=>{if(canvas.current)draw(canvas.current,kind,view[0],view[1])});
  return()=>cancelAnimationFrame(id)
 },[kind,view]);
 return <canvas width={small?144:540} height={small?144:540} ref={canvas}
  style={{touchAction:"none",cursor:"grab",width:small?50:"100%",height:small?50:"auto",display:"block"}}
  tabIndex={0} aria-label={small?"بی‌سیم سه‌بعدی":"نمای سه‌بعدی "+vessels[kind]}
  onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);start.current=[e.clientX,e.clientY,...view]}}
  onPointerMove={e=>{const s=start.current;if(s)setView([s[2]+(e.clientX-s[0])*.022,Math.max(.07,Math.min(1.48,s[3]+(e.clientY-s[1])*.014))])}}
  onLostPointerCapture={()=>{start.current=null}}
  onDoubleClick={()=>setView([-.48,small?.19:.43])}
  onKeyDown={e=>{if(e.key.startsWith("Arrow")){e.stopPropagation();e.preventDefault();setView(([a,t])=>[a+(e.key==="ArrowLeft"?-.18:e.key==="ArrowRight"?.18:0),Math.min(1.48,Math.max(.07,t+(e.key==="ArrowUp"?.1:e.key==="ArrowDown"?-.1:0)))])}}}
 />
}

export function ShipShow({initial="carrier",health=100,destroyed=false}:{initial?:string;health?:number;destroyed?:boolean}){
 const [kind,setKind]=useState(initial);
 useEffect(()=>{if(vessels[initial])setKind(initial)},[initial]);
 const condition=Math.max(0,Math.min(100,health));
 const tone=destroyed?"#7d8791":condition<30?"#f87171":condition<65?"#fbbf24":"#5bd6a7";
 return <section className="ship-inspector">
  <div className="ship-stage"><Model kind={kind}/><b>{destroyed?"غرق‌شده":vessels[kind]}</b><span>3D</span>
   {(condition<100||destroyed)&&<div aria-label={"سلامت شناور "+Math.round(condition)+" درصد"} style={{position:"absolute",left:8,right:8,bottom:7,zIndex:2,display:"grid",gap:3,padding:"4px 7px",borderRadius:5,background:"#071a22d9",color:"#e5f2ee"}}>
    <div style={{display:"flex",justifyContent:"space-between",fontSize:10}}><small>سلامت شناور</small><strong>{destroyed?"غرق‌شده":Math.round(condition)+"٪"}</strong></div>
    <div style={{height:4,background:"#0b141a",borderRadius:4,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:condition+"%",background:tone}}/></div>
   </div>}
  </div>
  <div className="ship-choices">{Object.entries(vessels).map(([k,name])=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{name}</button>)}</div>
  <small>با کشیدن موس بچرخان · دو کلیک برای نمای اولیه</small>
 </section>
}

type RadioProps={room:CoalitionState;send:(action:string,target?:string)=>Promise<boolean|undefined>;busy:boolean;note:string;close:()=>void;name:(n:string)=>string;place:(n:string,i:number)=>string;focus:(n:string,i:number)=>void};
export function MapRadio({room,send,busy,note,close,name,place,focus}:RadioProps){
 const [team,setTeam]=useState(!!room.teams?.[room.me]);
 const [draft,setDraft]=useState(["",""]);
 const index=team?1:0, input=draft[index];
 const edit=(s:string)=>setDraft(old=>old.map((v,i)=>i===index?s:v));
 const list=useRef<HTMLDivElement>(null);
 const near=useRef(true);
 const newest=room.comms?.[0]?.[3];
 useEffect(()=>{if(near.current&&list.current)list.current.scrollTop=list.current.scrollHeight},[newest]);
 return <aside className="map-radio" aria-label="بی‌سیم میدان" onPointerDown={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}
  onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape")close()}}>
   <div className="radio-head"><Model kind="radio" small/><div><b>بی‌سیم میدان</b><small>{room.online.length} بازیکن متصل</small></div>
    <button onClick={close} aria-label="بستن بی‌سیم">×</button></div>
   <div className="radio-feed" ref={list} role="log" onScroll={e=>{const el=e.currentTarget;near.current=el.scrollHeight-el.scrollTop-el.clientHeight<20}}>
    {!room.comms?.length&&<p>پیام‌های اتاق و نشان‌های نقشه اینجا نمایش داده می‌شوند.</p>}
    {room.comms?.slice().reverse().map(([n,msg,city,time,privateTeam])=><article key={time} className={(n===room.me?"mine ":"")+(privateTeam?"private":"")}>
      <div><b style={{color:banner(room,n)}}>{name(n)}</b> · {privateTeam?"تیمی":"عمومی"} <time>{new Date(time*1000).toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit"})}</time></div>
      {city===null?<bdi>{msg}</bdi>:<button onClick={()=>focus(msg,city)}>◎ نمایش {place(msg,city)}</button>}
    </article>)}
   </div>
   <form onSubmit={e=>{e.preventDefault();if(!busy&&input.trim()){near.current=true;void send(team?"radio":"chat",input.trim()).then(ok=>{if(ok)edit("")})}}}>
    <div className="channels">
     {room.teams?.[room.me]&&<button type="button" aria-pressed={team} onClick={()=>setTeam(true)}>فقط تیم</button>}
     <button type="button" aria-pressed={!team} onClick={()=>setTeam(false)}>همهٔ اتاق</button>
    </div>
    <div className="radio-entry"><input autoFocus dir="auto" aria-label="متن پیام" maxLength={180} readOnly={busy} value={input} onChange={e=>edit(e.target.value)} placeholder={team?"برای تیم خودت…":"همه می‌خوانند…"}/>
      <button disabled={busy||!input.trim()}>{team?"ارسال تیمی":"ارسال عمومی"}</button></div>
    {note&&<small role="status">{note}</small>}
   </form>
 </aside>
}
