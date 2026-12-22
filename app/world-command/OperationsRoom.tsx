"use client";

import { useState } from "react";

export type CoalitionState = {
  teams?: Record<string, "blue" | "red">;
  bots?: string[];
  goal?: number;
  serverTime?: number;
  comms?: [string,string,number|null,number,("blue"|"red"|null)?][];
  board: Record<string,[string,number,number?]>;
  players: string[];
  online: string[];
  ready: string[];
  me: string;
  host: string;
  winner: string|null;
  turn: number;
};
type Name = (country:string)=>string;
type Props = {
  room: CoalitionState;
  busy: boolean;
  send: (action:string, target?:string, value?:number, city?:number)=>Promise<boolean|undefined>;
  countries: {name:string}[];
  name: Name;
  siteTitle: (country:string,index:number)=>string;
  locate: (country:string,index:number)=>void;
  close: ()=>void;
};
const colors = ["#47bda2","#de795d","#8c92ec","#e1b452","#d480b9","#61bce8"];
const side = (r:CoalitionState,n:string) => r.teams?.[n] || n;
export function allied(r:CoalitionState,n?:string|null,m?:string|null) {
  return !!n && !!m && side(r,n)===side(r,m);
}
export const teamName = (r:CoalitionState,n:string,name:Name)=>
  r.teams?.[n]==="red"?"تیم سرخ":r.teams?.[n]==="blue"?"تیم آبی":name(n);
export const pointsFor = (r:CoalitionState,n:string)=>
  Object.values(r.board).filter(([owner])=>allied(r,n,owner)).length;
export function banner(r:CoalitionState,n:string){
  const team=r.teams?.[n];
  return team==="blue"?"#60bdf5":team==="red"?"#f57d72":colors[r.players.indexOf(n)] || "#e5cf9d";
}

export function OperationsRoom({room:r,busy,send,countries,name,siteTitle,locate,close}:Props) {
  const [bot,setBot]=useState("");
  const [text,setText]=useState("");
  const [broadcast,setBroadcast]=useState(false);
  const host=r.me===r.host, setup=host&&!r.turn;
  const bots=r.bots??[], humans=r.players.filter(n=>!bots.includes(n));
  const ready=humans.filter(n=>n===r.host || (r.online.includes(n)&&r.ready.includes(n))).length;
  const sides=r.players.filter((n,i)=>r.players.findIndex(m=>allied(r,n,m))===i);
  const vacancies=countries.filter(c=>!r.players.includes(c.name));
  const canRadio=!!r.turn && !!r.teams?.[r.me];
  const privateChat=canRadio&&!broadcast;
  const goal=r.goal??12;
  const blocked=humans.length<2?"منتظر بازیکن دوم":sides.length<2?"یک حریف انتخاب کن":ready<humans.length?"منتظر آمادگی بازیکنان":"";
  const newBot=vacancies.some(c=>c.name===bot)?bot:"";
  return <div className="coalition">
    <style>{`
    .ops-lobby:has(.coalition){width:min(930px,95vw);padding:18px 22px;background:linear-gradient(145deg,#18333d,#101f29 65%);border-color:#516960}
    .coalition{display:grid;gap:12px;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);align-items:start}
    .coalition>section{min-width:0;display:grid;gap:9px;align-content:start}
    .coalition .radio-box{height:100%;grid-template-rows:auto 1fr auto}
    .coalition .radio-scroll{max-height:306px;min-height:120px;line-height:1.8}
    .coalition .radio-scroll>div{padding:7px 5px}
    .coalition .radio-scroll button{white-space:normal}
    .coalition .private{background:#173439;border-right:2px solid #64cdba}
    .coalition .ops-row{flex-wrap:wrap;gap:5px}
    .coalition .squad-list{gap:3px}
    .coalition select,.coalition input{min-width:0;width:auto;max-width:100%;flex:1;padding:5px}
    .coalition .player{display:grid;grid-template-columns:minmax(90px,1fr) 80px minmax(56px,auto) auto;gap:5px;align-items:center;padding:5px 8px;border-right:3px solid;border-bottom:1px solid #233d47;background:#122732}
    .coalition .player select{width:100%;font-size:11px}
    .coalition .player button{margin:2px;padding:3px 5px}
    .coalition .score{display:grid;gap:5px;grid-template-columns:repeat(2,minmax(0,1fr))}
    .coalition .score>div{background:#081921;padding:6px 10px;border-radius:5px}
    .coalition .score i{display:block;min-width:3px;height:3px;border-radius:2px}
    .coalition button[aria-pressed=true]{background:#214e50;color:#9affde;border-color:#73ccbc}
    .coalition .warning{color:#f7cf86}
    .coalition .victor{text-align:center;padding:10px;background:#332f1d;border:1px solid #937d4c;border-radius:6px}
    @media(max-width:780px){.coalition{grid-template-columns:minmax(0,1fr)}.coalition .player{grid-template-columns:minmax(72px,1fr) 75px auto}.coalition .player>div{grid-column:1/-1}.ops-lobby:has(.coalition){padding:10px}}
    `}</style>
    <section>
      {r.winner&&<strong className="victor">پیروزی {teamName(r,r.winner,name)}</strong>}
      <div className="ops-row">
        <b>آرایش نیروها · {humans.length} بازیکن و {bots.length} رایانه</b>
        {setup?<label className="ops-row">هدف
          <select aria-label="هدف پیروزی" value={goal} disabled={busy} onChange={e=>send("goal","",+e.target.value)}>
            {[12,24,48].map(v=><option key={v} value={v}>{v} قلمرو</option>)}
          </select></label>:<small>هدف · {goal} قلمرو یا حذف رقبا</small>}
      </div>
      {!!r.turn&&<div className="score">{sides.map(n=>{
        const score=pointsFor(r,n);
        return <div key={n}><div className="ops-row"><b style={{color:banner(r,n)}}>{teamName(r,n,name)}</b>
          <span dir="ltr">{score} / {goal}</span></div>
          <i style={{width:Math.min(100,100*score/goal)+"%",background:banner(r,n)}}/></div>;
      })}</div>}
      <div className="squad-list">
        {r.players.map(n=>{
          const ai=bots.includes(n),color=banner(r,n);
          return <div key={n} className="player" style={{borderColor:color}}>
            <b style={{color}}>{ai?"⚙":r.online.includes(n)?"●":"○"} {name(n)} {n===r.me?"· شما":""} {n===r.host?"♛":""}</b>
            {setup?<select aria-label={"تیم "+name(n)} disabled={busy} value={r.teams?.[n]==="blue"?1:r.teams?.[n]==="red"?2:0} onChange={e=>send("side",n,+e.target.value)}>
              <option value={0}>مستقل</option><option value={1}>آبی</option><option value={2}>سرخ</option>
            </select>:<span>{r.teams?.[n]?teamName(r,n,name):"مستقل"}</span>}
            <small>{ai?"رایانه":!r.online.includes(n)?"قطع ارتباط":r.turn?Object.values(r.board).filter(([o])=>o===n).length+" قلمرو":n===r.host?"میزبان":r.ready.includes(n)?"✓ آماده":"منتظر"}</small>
            {host&&n!==r.me&&<div>
              {!ai&&r.online.includes(n)&&<button disabled={busy} title="واگذاری میزبانی" onClick={()=>{if(confirm("میزبانی به "+name(n)+" منتقل شود؟"))void send("transfer",n)}}>واگذاری</button>}
              {setup&&<button aria-label={"حذف "+name(n)} disabled={busy} onClick={()=>{if(confirm("حذف "+name(n)+" و پاک کردن گفت‌وگوی اتاق؟"))void send("remove",n)}}>حذف</button>}
            </div>}
          </div>;
        })}
        {setup&&r.players.length<6&&bots.length<4&&<div className="ops-row">
          <select aria-label="کشور رایانه" value={newBot} onChange={e=>setBot(e.target.value)}>
            <option value="">کشور تحت کنترل رایانه</option>
            {vacancies.map(c=><option key={c.name} value={c.name}>{name(c.name)}</option>)}
          </select><button disabled={busy||!newBot} onClick={()=>send("bot",newBot)}>＋ افزودن حریف</button>
        </div>}
      </div>
      {!r.turn?<>{host?<button className="gold" disabled={busy||!!blocked} onClick={()=>send("start")}>{blocked||"شروع نبرد"} · {ready} از {humans.length} آماده</button>
        :<button className="gold" disabled={busy} onClick={()=>send("ready")}>{r.ready.includes(r.me)?"✓ آماده‌ام · لغو آمادگی":"اعلام آمادگی"}</button>}
        <small className="warning">حداقل دو بازیکن واقعی لازم است. برای همکاری، میزبان هر دو نفر را هم‌رنگ کند و یک کشور رقیب اضافه کند. با تغییر تنظیمات باید دوباره اعلام آمادگی کنید.</small></>
        :r.winner&&host?<button className="gold" disabled={busy} onClick={()=>send("rematch")}>دور بعد با همین بازیکن‌ها</button>:<button className="gold" onClick={close}>بازگشت به نقشه</button>}
      {!!r.turn&&<small>نیروی ارسالی به متحد به پادگان او می‌پیوندد. گشت، اسکورت و پشتیبانی هوایی برای کل تیم عمل می‌کنند.</small>}
    </section>
    <section className="radio-box">
      <div className="ops-row"><b>پیام‌ها و نشان‌ها</b><small>جدیدترین در بالا</small></div>
      <div className="radio-scroll" aria-live="polite">
        {!r.comms?.length&&<small>از روی نقشه شهر را انتخاب کن و نشان بفرست. هم‌تیمی‌ها با زدن نشان روی همان شهر زوم می‌کنند.</small>}
        {r.comms?.map(([n,msg,index,time,team])=><div key={time} className={team?"private":""}>
          <b style={{color:banner(r,n)}}>{name(n)}</b><small> · {team?"تیمی":"عمومی"}　</small>
          {index===null?<bdi>{msg}</bdi>:<button onClick={()=>locate(msg,index)}>◎ {siteTitle(msg,index)} · نمایش</button>}
        </div>)}
      </div>
      <form onSubmit={e=>{e.preventDefault();if(text.trim()&&!busy)void send(privateChat?"radio":"chat",text.trim()).then(ok=>{if(ok)setText("")})}}>
        {canRadio&&<div className="ops-row"><button type="button" aria-pressed={privateChat} onClick={()=>setBroadcast(false)}>فقط تیم</button>
          <button type="button" aria-pressed={!privateChat} onClick={()=>setBroadcast(true)}>همهٔ اتاق</button></div>}
        <div className="ops-row"><input aria-label={privateChat?"پیام تیمی":"پیام عمومی"} maxLength={180} value={text} onChange={e=>setText(e.target.value)} disabled={busy} placeholder={privateChat?"فقط برای هم‌تیمی‌ها…":"برای همه بنویس…"} />
          <button disabled={busy||!text.trim()}>{privateChat?"ارسال تیمی":"ارسال عمومی"}</button></div>
      </form>
    </section>
  </div>;
}
