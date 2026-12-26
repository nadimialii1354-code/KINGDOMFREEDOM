type Point = [number,number];
export type Squadron = {
  hp:number; fuel:number; ready:number; depart?:number; arrival?:number|null; result?:string;
  src?:string; dst?:string; base?:number; city?:number; aim?:Point|null;
  kind?:"strike"|"patrol"|"raid";
};
export function readiness(s:Squadron, time:number, burn:number){
  const remaining=Math.max(0,Math.ceil(s.ready-time));
  const fuel=Math.min(100,s.fuel+Math.floor(Math.max(0,time-s.ready)*3));
  const wait=Math.ceil(remaining+Math.max(0,(burn-fuel)/3));
  const status=!s.hp?"سقوط":!remaining?(wait?"سوخت‌گیری":"آماده"):
    !s.arrival?s.result:time<s.arrival?"پرواز":
    s.kind==="patrol"&&s.result!=="هدف تغییر کرد"&&time<(s.depart??s.arrival+32)?"گشت":"بازگشت";
  return {remaining,fuel,wait,status,available:s.hp>0&&!wait};
}

// Once the order has resolved, the server clock drives both the orbit and the return leg.
export function returningFlights(wings:Record<string,Squadron>|undefined,atlas:Record<string,[string,number,number][]>,time:number){
  return Object.entries(wings??{}).flatMap(([key,s])=>{
    if(!s.arrival||!s.src||!s.dst||!s.hp||time<s.arrival||time>=s.ready||s.result==="در مسیر")return [];
    const base=atlas[s.src]?.[s.base??0],dest=atlas[s.dst]?.[s.city??0];
    if(!base||(!dest&&!s.aim))return [];
    const [tx,ty]=s.aim??[dest[1],dest[2]];
    const depart=s.depart??s.arrival+(s.kind==="patrol"&&s.result!=="هدف تغییر کرد"?32:0);
    const orbit=time<depart,theta=(time-s.arrival)*Math.PI/4;
    const f=orbit?0:(time-depart)/Math.max(1,s.ready-depart);
    const x=orbit?tx+3*Math.sin(theta):tx+(base[1]-tx)*f;
    const y=orbit?ty+2*(1-Math.cos(theta)):ty+(base[2]-ty)*f;
    const angle=orbit?Math.atan2(2*Math.sin(theta),3*Math.cos(theta)):Math.atan2(base[2]-ty,base[1]-tx);
    return [{key,owner:key.split(":")[0],x,y,angle,orbit,hp:s.hp}];
  });
}

export function AirGroup({wings,me,time,burn,slot,choose,service,money,busy}:{
  wings:Record<string,Squadron>;me:string;time:number;burn:number;slot:number;
  choose:(slot:number)=>void; service:()=>void;money:number;busy:boolean;
}){
  const current=wings[me+":"+slot];
  if(!current)return null;
  const canRepair=current.hp<100&&current.ready<=time;
  return <section className="air-hangar" aria-label="اسکادران‌های من">
    <div className="cp-line"><b>اسکادران پرواز</b>{burn>0&&<span>مصرف مخزن {burn}٪</span>}</div>
    <div className="air-slots">{[1,2,3,4,5,6].map(i=>{
      const s=wings[me+":"+i]; if(!s)return null;
      const {fuel,status,wait}=readiness(s,time,burn);
      return <button key={i} aria-pressed={slot===i} onClick={()=>choose(i)}>
        <b>✈ {i}</b><small>{status} {wait>0&&s.hp>0?wait+" س":""}</small>
        <span>سلامت {s.hp}٪</span><progress aria-label={"سلامت "+i} max={100} value={s.hp} style={{accentColor:s.hp<40?"#ff9466":"#69d7ac"}}/>
        <span>سوخت {fuel}٪</span><progress aria-label={"سوخت "+i} max={100} value={fuel} style={{accentColor:"#6fc7f7"}}/>
      </button>;
    })}</div>
    {current.result&&<small>اسکادران {slot} · {current.result}</small>}
    {canRepair&&<><button disabled={busy||money<12} onClick={service}>{current.hp?"تعمیر":"جایگزینی"} · ۱۲ اعتبار · ۱۶ ساعت</button>
      <small>موجودی {money} اعتبار</small></>}
    <small>پس از فرود، هر ساعت ۳٪ از مخزن پر می‌شود.</small>
  </section>;
}
