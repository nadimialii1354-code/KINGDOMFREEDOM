"use client";
import {useState} from "react";
import type {ArmyCommander, WorldAtlas} from "./Campaign";
import "./corps.css";

type Sector={src:string;dst:string};
type Axis=Sector & {
  status:string; count?:number; readyIds?:string[]; stock?:number; bonus?:number; since?:number|null;
  sent?:string; committed?:number; remaining?:number; power?:number; fighting?:boolean;
};
export type Operation = {
  axes?:Axis[]; foe?:string; prepare?:number; reserve?:number; execute?:boolean;
  name:string; mode:"attack"|"defend"; officers:string[]; path:string[];
  step:number; active:boolean; status:string;
};
export type FieldUnit = {
  owner:string; area:string; site?:number; commander?:string; brigade?:number;
  class?:string; kind:string; due:number; supply?:number; isolated?:boolean; hp?:number;
};
type Props = {
  nation:(q:string)=>string; alliedTo:(q:string)=>boolean; war:(q:string)=>number|undefined; peace:(q:string)=>number;
  plans:Record<string,Operation>; armies:Record<string,ArmyCommander>; units:Record<string,FieldUnit>;
  edges:Record<string,Record<string,number[]>>; owner:(k:string)=>string; player:string;
  selected:string; place:(k:string)=>string; locate:(k:string,route:string[])=>void;
  ammo:number; fuel:number; now:number; disabled:boolean; garrison:number;
  send:(action:string,target:string,value:number,city:number,origin:string)=>Promise<boolean|undefined>;
};
const status:Record<string,string>={
  front:"استقرار چندمحوره",changed:"کنترل مقصد تغییر کرد",regroup:"نیاز به طرح تازه",reserve:"همه در ذخیره",preparing:"آماده‌سازی",
  ready:"در انتظار دستور بعدی",moving:"در حال تجمع و استقرار",holding:"در حال دفاع",battle:"عملیات در جریان",
  paused:"متوقف",empty:"یگانی در اختیار فرماندهان نیست",complete:"هدف نهایی تصرف شد",lost:"نقطهٔ تجمع از دست رفت",
  retreat:"عقب‌نشینی برای حفظ نیروها",supply:"تدارکات زیر ۱۵٪ است",ally:"مقصد در اختیار متحد است",
  isolated:"مسیر تجمع قطع است",declare:"منتظر اعلام جنگ",countdown:"منتظر پایان مهلت جنگ",
  foothold:"ابتدا یک شهر غیرپایتخت را بگیر",limit:"ظرفیت عملیات پر است",sea_required:"عبور زمینی ممکن نیست",
  adjacent:"مسیر پیوسته نیست",choose:"یگان آماده نیست",
};
const kinds:Record<string,string>={rifle:"پیاده",mechanized:"مکانیزه",tank:"تانک",at:"ضدتانک",guns:"توپخانه",aa:"پدافند"};
const slots=["1","2","3","4"];
const fa=(n:number)=>n.toLocaleString("fa-IR");

export function CorpsPanel(props:Props){
  const [slot,pick]=useState(()=>slots.find(s=>props.plans[s]?.axes)??"1");
  return <div className="staff44">
    <div className="slots44">{slots.map(s=>{
      const op=props.plans[s];
      return <button key={s} onClick={()=>pick(s)} aria-pressed={slot===s}>
        <b>{op?.name||"＋ سپاه "+fa(+s)}</b>
        <small>{op?status[op.status]??"بررسی مسیر":"جایگاه آزاد"}</small>
      </button>;
    })}</div>
    <Editor key={slot} slot={slot} {...props}/>
  </div>;
}

function Editor({slot,plans,armies,nation,alliedTo,war,peace,units,edges,owner,player,selected,place,locate,ammo,fuel,now,disabled,garrison,send}:Props&{slot:string}){
  const saved=plans[slot], home=player+":0";
  const friendly=Object.keys(edges).filter(k=>owner(k)===player);
  const border=friendly.find(k=>edges[k][selected]);
  const start=owner(selected)===player&&edges[selected]?selected:border??home;
  const [name,rename]=useState(saved?.name??"سپاه "+fa(+slot));
  const sectors=friendly.flatMap(src=>Object.keys(edges[src]).filter(dst=>!alliedTo(owner(dst))).map(dst=>({src,dst})));
  const foes=[...new Set(sectors.map(a=>owner(a.dst)))].sort((a,b)=>nation(a).localeCompare(nation(b),"fa"));
  const [foe,setFoe]=useState(saved?.foe??(foes.includes(owner(selected))?owner(selected):foes.find(f=>war(f)!==undefined)??foes[0]??""));
  const choices=sectors.filter(a=>owner(a.dst)===foe).sort((a,b)=>Number(a.dst.endsWith(":0"))-Number(b.dst.endsWith(":0")));
  const [axes,setAxes]=useState<Sector[]>(()=>saved?.axes?.map(({src,dst})=>({src,dst}))??[]);
  const [prepare,setPrepare]=useState(saved?.prepare??12),[reserve,setReserve]=useState(saved?.reserve??1);
  const [confirmWar,askWar]=useState(false);
  const [mode,order]=useState<Operation["mode"]|"front">(saved?.axes?"front":saved?.mode??(foes.length?"front":border&&owner(selected)!==player?"attack":"defend"));
  const [path,setPath]=useState(saved?.path??(mode==="attack"?[start,selected]:[start]));
  const [officers,setOfficers]=useState<string[]>(saved?.officers??[]);
  const [division,setDivision]=useState(saved?.officers[0]??Object.keys(armies)[0]??"");
  const [brigade,setBrigade]=useState(1),[selection,select]=useState<string[]>([]);
  const [confirm,ask]=useState(false);
  const roster=Object.entries(units).filter(([,u])=>u.owner===player);
  const ready=roster.filter(([,u])=>u.due<=now), ids=ready.filter(([id])=>selection.includes(id)).map(([id])=>id);
  const attached=roster.filter(([,u])=>officers.includes(u.commander??""));
  const supply=attached.length?Math.round(attached.reduce((sum,[,u])=>sum+(u.supply??100),0)/attached.length):0;
  const locked=(id:string)=>Object.entries(plans).some(([s,op])=>s!==slot&&op.officers.includes(id));
  const toggle=(arr:string[],id:string)=>arr.includes(id)?arr.filter(x=>x!==id):[...arr,id];
  const next=Object.keys(edges[path[path.length-1]]??{}).filter(k=>!path.includes(k));
  const issue=!name.trim()?"نام سپاه را بنویس":!officers.length?"دست‌کم یک لشکر انتخاب کن":
    mode==="front"?(!axes.length?"حداقل یک محور مرزی انتخاب کن":axes.some(a=>owner(a.src)!==player||owner(a.dst)!==foe||alliedTo(foe))?"مرز تغییر کرده، محورها را دوباره انتخاب کن":""):
    owner(path[0])!==player?"مبدأ را به یک شهر خودی تغییر بده":mode==="attack"&&path.length<2?"هدف اول را انتخاب کن":"";
  const command=(action:string)=>send("corps",slot,0,0,JSON.stringify(action==="save"?{name,mode,path,officers,...(mode==="front"?{axes,prepare,reserve}:{})}:{mode:action}));
  const savedFront=saved?.axes, enemy=saved?.foe??"", deadline=war(enemy);
  const planPoints=savedFront?.flatMap(a=>[a.src,a.dst])??saved?.path??[];
  const fullLine=()=>{
    const group:Sector[]=[];
    for(const a of choices)if(!a.dst.endsWith(":0")&&!group.some(b=>b.dst===a.dst)&&group.length<4)group.push(a);
    setAxes(group.length?group:choices.slice(0,1));
  };
  const assign=async(id:string)=>{
    if(await send("assign",id,0,brigade,JSON.stringify(ids))){
      select([]);
      if(id!=="reserve"&&!officers.includes(id))setOfficers([...officers,id]);
    }
  };
  return <>
    {saved&&<div className="toolbar44">
      <b>{status[saved.status]??"بررسی مسیر"} · {savedFront?nation(enemy):place(saved.path[saved.step])}</b>
      <button onClick={()=>locate(savedFront?.[0]?.dst??saved.path[saved.step+1]??saved.path[saved.step],planPoints)}>روی نقشه</button>
      <button disabled={disabled} onClick={()=>command(saved.active?"pause":"resume")}>{saved.active?"توقف فرمانده":"ادامهٔ خودکار"}</button>
      <button disabled={disabled} onClick={async()=>{if(!confirm){ask(true);return;}
        if(await command("delete")){ask(false);setOfficers([]);setPath([start]);setAxes([]);order("defend");rename("سپاه "+fa(+slot));}
      }}>{confirm?"تأیید انحلال":"انحلال"}</button>
    </div>}
    {savedFront&&<section className="front45" aria-label="وضعیت خط مقدم">
      <div className="heading45"><b>{saved.name} · {nation(enemy)}</b>
        <span>{deadline===undefined?"صلح":deadline>now?"تا شروع جنگ "+fa(Math.ceil(deadline-now))+" ساعت":"جنگ فعال"}</span>
      </div>
      <div className="lanes45">{savedFront.map((a,i)=><div key={a.dst} className="lane45" data-state={a.status}>
        <b>{fa(i+1)} · {place(a.src).split(" · ")[0]} ← {place(a.dst).split(" · ")[0]}</b>
        <span>{a.fighting?"درگیری":a.status==="battle"?"ستون در حرکت":status[a.status]??a.status}</span>
        <small>{a.sent?"اعزام "+fa(a.committed??0)+" · توان "+fa(a.power??100)+"٪"+(a.status==="battle"?" · باقی "+fa(a.remaining??0):""):
          "مستقر "+fa(a.readyIds?.length??0)+" از "+fa(a.count??0)+" · تدارکات "+(a.readyIds?.length?fa(a.stock??0)+"٪":"—")}</small>
        <progress max={30} value={a.bonus??0} aria-label={"آمادگی محور "+(i+1)}/>
        <small>امتیاز آتش +{fa(a.bonus??0)} از ۳۰{a.status==="preparing"&&a.since!=null?" · "+fa(Math.max(0,Math.ceil(a.since+(saved.prepare??0)-now)))+" ساعت مانده":""}</small>
      </div>)}</div>
      <div className="toolbar44">
        {deadline===undefined&&saved.active&&!alliedTo(enemy)&&<button disabled={disabled||peace(enemy)>now} onClick={async()=>{
          if(!confirmWar){askWar(true);return;}
          await send("declare",enemy,0,0,player);askWar(false);
        }}>{peace(enemy)>now?"آتش‌بس فعال":confirmWar?"تأیید اعلام جنگ به "+nation(enemy):"اعلام جنگ · مهلت ۲۴ ساعت"}</button>}
        {saved.active&&savedFront.some(a=>!a.sent&&a.status!=="complete")&&
          <button className="execute45" disabled={disabled||(!saved.execute&&deadline===undefined)} onClick={()=>command(saved.execute?"standby":"launch")}>
            {saved.execute?"لغو اعزام‌های بعدی":"اجرای حمله پس از آمادگی"}
          </button>}
      </div>
      <small>{!saved.active?"این طرح غیرفعال است.":saved.execute?"صدور فرمان فعال است. هر محور پس از آمادگی و آغاز جنگ جداگانه حرکت می‌کند.":"استقرار دفاعی فعال است. برای عبور از مرز، دستور حمله بده."} هر محور یک موج می‌فرستد. توقف، ستون اعزام‌شده را برنمی‌گرداند.</small>
    </section>}
    <div className="stats44">
      <span>یگان میدانی <b>{fa(attached.length)}</b></span><span>تدارکات <b>{attached.length?fa(supply)+"٪":"—"}</b></span>
      <span>مهمات <b>{fa(ammo)}</b></span><span>سوخت <b>{fa(fuel)}</b></span>
    </div>
    <div className="columns44">
      <div>
        <h3>۱ · سازمان سپاه</h3>
        <input aria-label="نام سپاه" value={name} onChange={e=>rename(e.target.value)} maxLength={28}/>
        <p>هر فرمانده یک لشکر دارد. برای عملیات مشترک چند لشکر را انتخاب کن.</p>
        {Object.values(armies).map(c=>{
          const members=roster.filter(([,u])=>u.commander===c.id);
          return <button className="division44" key={c.id} aria-pressed={officers.includes(c.id)} disabled={locked(c.id)}
            onClick={()=>{setOfficers(toggle(officers,c.id));setDivision(c.id)}}>
            <b>{officers.includes(c.id)?"✓ ":""}{c.name}</b> · {fa(members.length)} یگان
            <small>{locked(c.id)?"در سپاه دیگر":([1,2,3].map(n=>"تیپ "+fa(n)+" · "+fa(members.filter(([,u])=>(u.brigade??1)===n).length)).join("　"))}</small>
          </button>;
        })}
        <details open={!roster.length||!attached.length}>
          <summary>تشکیل تیپ و انتقال یگان‌ها</summary>
          <div className="toolbar44">
            <select aria-label="لشکر مقصد" value={division} onChange={e=>setDivision(e.target.value)}>
              {Object.values(armies).map(c=><option key={c.id} value={c.id} disabled={locked(c.id)}>{c.name}</option>)}
            </select>
            <select aria-label="تیپ مقصد" value={brigade} onChange={e=>setBrigade(+e.target.value)}>
              {[1,2,3].map(n=><option value={n} key={n}>تیپ {fa(n)}</option>)}
            </select>
          </div>
          <button disabled={disabled||garrison<5} onClick={()=>send("muster","rifle",4,0,player)}>۴ پیاده از پادگان پایتخت</button>
          <button disabled={disabled||!ready.length} onClick={()=>select(ready.filter(([,u])=>!u.commander).map(([id])=>id))}>انتخاب نیروهای آزاد</button>
          <div className="units44">{roster.map(([id,u])=><button key={id} disabled={u.due>now} aria-pressed={ids.includes(id)} onClick={()=>select(toggle(selection,id))}>
            {kinds[u.class??u.kind]??u.kind} · {place(u.area+":"+(u.site??0))}
            <small>{u.commander?armies[u.commander]?.name+" / "+fa(u.brigade??1):"آزاد"} · {fa(u.supply??100)}٪ {u.isolated?" · محاصره":""}</small>
          </button>)}</div>
          <button disabled={disabled||!ids.length||!division||locked(division)} onClick={()=>assign(division)}>الحاق {fa(ids.length)} یگان</button>
          <button disabled={disabled||!ids.length} onClick={()=>assign("reserve")}>خروج از تیپ</button>
        </details>
      </div>
      <div>
        <h3>۲ · نقشهٔ عملیات</h3>
        <div className="toolbar44">
          <button aria-pressed={mode==="front"} onClick={()=>order("front")}>خط مقدم چندمحوره</button>
          <button aria-pressed={mode==="defend"} onClick={()=>{order("defend");setPath(path.slice(0,1))}}>دفاع از شهر</button>
          <button aria-pressed={mode==="attack"} onClick={()=>order("attack")}>پیشروی مرحله‌ای</button>
        </div>
        {mode==="front"?<>
          <label>مرز با
            <select value={foe} aria-label="حریف مرزی" onChange={e=>{setFoe(e.target.value);setAxes([])}}>
              {!foes.includes(foe)&&<option value={foe}>{foe?nation(foe):"بدون مرز زمینی"}</option>}
              {foes.map(q=><option key={q} value={q}>{nation(q)}{war(q)!==undefined?" · جنگ":""}</option>)}
            </select>
          </label>
          <div className="toolbar44">
            <button disabled={!choices.length} onClick={fullLine}>چینش خودکار مرز</button>
            <button onClick={()=>setAxes([])}>پاک‌کردن</button>
            <small>{fa(axes.length)} از ۴ محور</small>
          </div>
          <div className="choices45">{choices.map(a=>{
            const pos=axes.findIndex(b=>a.dst===b.dst&&a.src===b.src);
            const rest=axes.filter(b=>a.dst!==b.dst);
            return <button key={a.src+"|"+a.dst} disabled={pos<0&&rest.length>=4} aria-pressed={pos>=0} onClick={()=>setAxes(pos>=0?rest:[...rest,a])}>
              <span>{pos>=0?fa(pos+1):"＋"}</span> {place(a.src).split(" · ")[0]} ← {place(a.dst).split(" · ")[0]}{a.dst.endsWith(":0")?" ★":""}
            </button>;
          })}</div>
          <div className="settings45">
            <label>آماده‌سازی<select aria-label="زمان آمادگی" value={prepare} onChange={e=>setPrepare(+e.target.value)}>
              <option value={0}>فوری</option><option value={12}>۱۲ ساعت</option><option value={24}>۲۴ ساعت</option>
            </select></label>
            <label>ذخیره در هر محور<select aria-label="ذخیره هر محور" value={reserve} onChange={e=>setReserve(+e.target.value)}>
              {[0,1,2].map(v=><option key={v} value={v}>{fa(v)} یگان</option>)}
            </select></label>
          </div>
          <small>{axes.length>0&&attached.length<axes.length*(reserve+1)?"برای حمله در همهٔ محورها دست‌کم "+fa(axes.length*(reserve+1))+" یگان لازم است. ":""}پس از استقرار، هر ۴ ساعت ۵ امتیاز آتش تا سقف ۳۰ می‌گیری. هر محور حداکثر ۸ یگان اعزام می‌کند. برای پایتخت ★ ابتدا یک شهر مرزی بگیر.</small>
        </>:<><label>نقطهٔ تجمع در خاک خودی
          <select aria-label="نقطهٔ تجمع" value={path[0]} onChange={e=>setPath([e.target.value])}>
            {friendly.map(k=><option key={k} value={k}>{place(k)}</option>)}
          </select>
        </label>
        <ol className="route44">{path.map((k,i)=><li key={k} data-held={owner(k)===player}>
          <span>{fa(i+1)}</span><b>{place(k)}</b><small>{i===0?"تجمع":owner(k)===player?"خودی":"هدف"}</small>
        </li>)}</ol>
        {mode==="attack"&&<>
          <label>افزودن شهر هم‌مرز
            <select aria-label="افزودن شهر هم‌مرز" value="" disabled={path.length>=9} onChange={e=>{if(e.target.value)setPath([...path,e.target.value])}}>
              <option value="">انتخاب مرحلهٔ بعد…</option>
              {next.map(k=><option key={k} value={k}>{place(k)}{k.endsWith(":0")?" ★":""}</option>)}
            </select>
          </label>
          <button disabled={path.length<2} onClick={()=>setPath(path.slice(0,-1))}>حذف آخرین مرحله</button>
          <p>پیش از پایتخت ★ یک شهر مرزی بگیر. فرمانده برای ورود به خاک دشمن منتظر اعلام جنگ و پایان مهلت می‌ماند.</p>
        </>}
        {mode==="defend"&&<p>فرمانده نیروها را به شهر می‌رساند. اگر دفاع در خطر سقوط باشد، یگان‌های آسیب‌دیده از مسیر باز عقب می‌نشینند.</p>}
        </>}
        <button className="deploy44" disabled={disabled||!!issue} onClick={async e=>{const article=e.currentTarget.closest("article");if(await command("save"))article?.scrollTo({top:0})}}>{mode==="front"?(saved?"جایگزینی و استقرار دوباره":"ثبت جبهه و استقرار"):saved?"جایگزینی و اجرای نقشه":"ثبت و اجرای عملیات"}</button>
        <small>{issue||(!attached.length?"تا الحاق یگان، عملیات منتظر می‌ماند.":"فرمانده هر ۴ ساعت بازی تصمیم می‌گیرد. توقف، حرکت‌های قبلی را لغو نمی‌کند.")}</small>
        <details><summary>اثر تدارکات بر نبرد</summary>
          <p>هر ۴ یگان یک مهمات و هر ۲ یگان موتوری یک سوخت مصرف می‌کنند. کشور روزانه ۲ مهمات و به ازای هر سطح منطقهٔ صنعتی ۴ مهمات بیشتر می‌سازد. قطع مسیر زمینی پایتخت، کمبود سوخت، مهمات یا تدارکات توان حمله را کم می‌کند. زیر ۱۵٪ تدارکات، پیشروی خودکار متوقف می‌شود.</p>
        </details>
      </div>
    </div>
  </>;
}

export function OperationsLayer({plans,atlas,px}:{plans:Record<string,Operation>;atlas:WorldAtlas;px:number}){
  return <g pointerEvents="none" className="plans44">
    {Object.entries(plans).map(([id,op])=>{
      if(op.axes)return <g key={id} opacity={op.active?1:.55}>{op.axes.map((a,i)=>{
        const point=(k:string)=>{const [n,j]=k.split(":");return atlas[n]?.[+j]};
        const base=point(a.src),target=point(a.dst);if(!base||!target)return null;
        const dx=target[1]-base[1],dy=target[2]-base[2],length=Math.hypot(dx,dy);
        if(length>600||length<.01)return null;
        const angle=Math.atan2(dy,dx)*180/Math.PI;
        const color=a.status==="complete"?"#7fe4b1":a.status==="battle"?"#ff8661":op.execute?"#ffcd75":"#77d9ec";
        const size=Math.min(px,length/38);
        return <g key={a.dst} transform={`translate(${base[1]} ${base[2]}) rotate(${angle})`}>
          <title>{op.name} · {status[a.status]??a.status}</title>
          <path d={`M0 0H${length}`} stroke="#071923" strokeWidth={size*6}/>
          <path d={`M0 0H${length}`} stroke={color} strokeWidth={size*3} strokeDasharray={op.execute?undefined:`${size*6} ${size*3}`}/>
          <g transform={`translate(${length*.79} 0) scale(${size})`}>
            <path d="M-6 -6L7 0L-6 6L-3 0Z" fill={color} stroke="#08202a" strokeWidth={1}/>
          </g>
          <g transform={`translate(${length*.44} 0) rotate(${-angle}) scale(${size})`}>
            <circle r="10" fill="#0e222b" stroke={color} strokeWidth="1.5"/>
            <circle r="12" fill="none" stroke={color} strokeWidth="2" pathLength="30" strokeDasharray={`${a.bonus??0} 30`} transform="rotate(-90)"/>
            <text fill="#fff" y={4} fontSize={11} textAnchor="middle">{fa(i+1)}</text>
          </g>
        </g>
      })}</g>;
      const points=op.path.map(k=>{const [n,i]=k.split(":");return atlas[n]?.[+i]});
      if(points.some(p=>!p))return null;
      const color=op.active?(op.mode==="attack"?"#ffc474":"#6aefcc"):"#bccad0";
      return <g key={id} opacity={op.active?1:.6}><title>{op.name}</title>
        {points.map(([,x,y],i)=>{
          const prev=points[i-1];
          return <g key={i}>
            {prev&&<line x1={prev[1]} y1={prev[2]} x2={x} y2={y} stroke={i<=op.step?"#6aefcc":color} strokeWidth={2.2*px} strokeDasharray={i<=op.step?undefined:5*px+" "+3*px}/>}
            <g transform={`translate(${x} ${y}) scale(${px}) translate(18 -18)`}>
              <path d="M-18 18L0 0" stroke={color} strokeWidth={1.6}/>
              <circle r={i===op.step?11:8} stroke={color} fill="#10222b" strokeWidth={2}/>
              <text y={3.5} textAnchor="middle" fill={color} fontSize={10} fontWeight="bold">{fa(i+1)}</text>
            </g>
          </g>;
        })}
      </g>;
    })}
  </g>;
}
