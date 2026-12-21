"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type Kind = "audio" | "video";
type Signal = {from:string; to?:string; type:"hello"|"bye"|"sdp"|"ice"|"reset"; description?:RTCSessionDescriptionInit; candidate?:RTCIceCandidateInit};
type Peer = {started:number;pc:RTCPeerConnection; stream:MediaStream; pending:RTCIceCandidateInit[]; senders:Partial<Record<Kind,RTCRtpSender>>};

function Tile({stream, local=false}:{stream:MediaStream;local?:boolean}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const el=ref.current!;
    el.srcObject=stream;
    const play=()=>{void el.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));};
    stream.addEventListener("addtrack",play);
    if(stream.getTracks().length) play();
    return ()=>{stream.removeEventListener("addtrack",play);el.srcObject=null;};
  },[stream]);
  return <div className={local?"kf-self":"kf-peer"}>
    <video ref={ref} autoPlay playsInline muted={local}/>
    {blocked && <button onClick={()=>void ref.current?.play().then(()=>setBlocked(false)).catch(()=>{})}>پخش صدا و تصویر</button>}
  </div>;
}

export default function BrowserCall({topic,audio,video,retry}:{topic:string;audio:boolean;video:boolean;retry:()=>void}) {
  const [mine]=useState(()=>new MediaStream());
  const [others,setOthers]=useState<Record<string,MediaStream>>({});
  const [status,setStatus]=useState("در حال برقراری اتصال مستقیم…");
  const [warning,setWarning]=useState("");
  const [enabled,setEnabled]=useState({audio:false,video:false});
  const toggle=useRef<(kind:Kind)=>void>(()=>{});
  useEffect(()=>{
    if(!supabase) return;
    const db=supabase;
    const id=crypto.randomUUID();
    const peers=new Map<string,Peer>();
    const busy=new Set<Kind>();
    let closed=false, ready=false;
    const channel=db.channel("rtc-"+topic);
    const send=(signal:Omit<Signal,"from">)=>{
      if(ready && !closed) void channel.send({type:"broadcast",event:"rtc",payload:{...signal,from:id}});
    };
    function remove(key:string) {
      const peer=peers.get(key);
      if(!peer) return;
      peers.delete(key);
      peer.pc.close();
      setOthers(old=>{const next={...old};delete next[key];return next;});
      if(!peers.size) setStatus("منتظر طرف مقابل…");
    }
    async function change(kind:Kind) {
      if(busy.has(kind)||closed) return;
      busy.add(kind);
      try {
        const old=mine.getTracks().find(t=>t.kind===kind);
        if(old) {old.stop();mine.removeTrack(old);}
        else {
          const stream=await navigator.mediaDevices.getUserMedia(kind==="audio"?{audio:true}:{video:{width:{ideal:640},facingMode:"user"}});
          const track=stream.getTracks()[0];
          if(closed){track.stop();return;}
          mine.addTrack(track);
          track.onended=()=>{mine.removeTrack(track);setEnabled(prev=>({...prev,[kind]:false}));};
          setWarning("");
        }
        const track=mine.getTracks().find(t=>t.kind===kind)??null;
        setEnabled(prev=>({...prev,[kind]:!!track}));
        await Promise.all([...peers.values()].map(p=>p.senders[kind]?.replaceTrack(track)));
      } catch {
        setWarning((kind==="audio"?"میکروفون":"دوربین")+" در دسترس نیست. مجوز مرورگر را بررسی کن.");
      } finally {busy.delete(kind);}
    }
    toggle.current=kind=>void change(kind);
    if(audio) void change("audio");
    if(video) void change("video");
    async function receive(s:Signal) {
      const key=s?.from;
      if(closed||typeof key!=="string"||key===id||(s.to&&s.to!==id)) return;
      if(s.type==="bye"||s.type==="reset"){remove(key);return;}
      let peer=peers.get(key);
      if(!peer){
        if(s.type!=="hello"&&s.description?.type!=="offer")return;
        const pc=new RTCPeerConnection({iceServers:[{urls:["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}]});
        const stream=new MediaStream();
        const sender=(kind:Kind)=>pc.addTransceiver(mine.getTracks().find(t=>t.kind===kind)??kind,{direction:"sendrecv"}).sender;
        peer={started:Date.now(),pc,stream,pending:[],senders:id<key?{audio:sender("audio"),video:sender("video")}:{}};
        peers.set(key,peer);
        pc.onicecandidate=e=>{if(e.candidate)send({type:"ice",to:key,candidate:e.candidate.toJSON()});};
        pc.ontrack=e=>{stream.addTrack(e.track);};
        pc.onconnectionstatechange=()=>{
          if(closed||peers.get(key)?.pc!==pc)return;
          if(pc.connectionState==="connected"){
            setOthers(old=>({...old,[key]:stream}));
            setStatus("اتصال مستقیم برقرار است");
          }else if(pc.connectionState==="failed"){
            send({type:"reset",to:key});remove(key);
            setStatus("اتصال مستقیم ناموفق بود. شبکه را تغییر بده یا سرور را دوباره امتحان کن.");
          }else if(pc.connectionState==="disconnected")setStatus("در حال بازیابی ارتباط…");
        };
        setStatus("در حال اتصال به طرف مقابل…");
        if(id<key){
          await pc.setLocalDescription(await pc.createOffer());
          send({type:"sdp",to:key,description:pc.localDescription!});
        }else if(s.type==="hello")send({type:"hello",to:key});
      }
      const {pc,pending}=peer;
      if(s.type==="ice"&&s.candidate){
        if(!pc.remoteDescription)pending.push(s.candidate);
        else await pc.addIceCandidate(s.candidate);
      }
      if(s.type==="sdp"&&s.description){
        if(s.description.type==="offer" && pc.currentRemoteDescription && pc.localDescription) {
          send({type:"sdp",to:key,description:pc.localDescription});
          return;
        }
        if(s.description.type==="answer" && pc.signalingState!=="have-local-offer") return;
        await pc.setRemoteDescription(s.description);
        for(const candidate of pending.splice(0))await pc.addIceCandidate(candidate);
        if(s.description.type==="offer"){
          for(const transceiver of pc.getTransceivers()) {
            const kind=transceiver.receiver.track.kind as Kind;
            peer.senders[kind]=transceiver.sender;
            transceiver.direction="sendrecv";
            await transceiver.sender.replaceTrack(mine.getTracks().find(t=>t.kind===kind)??null);
          }
          await pc.setLocalDescription(await pc.createAnswer());
          send({type:"sdp",to:key,description:pc.localDescription!});
        }
      }
    }
    channel.on("broadcast",{event:"rtc"},({payload})=>{
      void receive(payload).catch(()=>{if(!closed)setStatus("ارتباط ناپایدار است. دوباره تلاش کن.");});
    }).subscribe(state=>{
      if(closed)return;
      ready=state==="SUBSCRIBED";
      if(ready){if(!peers.size)setStatus("منتظر اتصال طرف مقابل…");send({type:"hello"});}
      else if(!peers.size)setStatus("اتصال به سرویس هماهنگی قطع شد. در حال تلاش مجدد…");
    });
    const timer=setInterval(()=>{
      for(const [key,{pc,started}] of peers) {
        if(pc.connectionState!=="connected" && Date.now()-started>22000){
          send({type:"reset",to:key});
          remove(key);
          setStatus("ارتباط برقرار نشد. شبکه را عوض کن یا دوباره تلاش کن.");
          continue;
        }
        if(pc.signalingState==="have-local-offer"&&pc.localDescription)send({type:"sdp",to:key,description:pc.localDescription});
      }
      send({type:"hello"});
    },4000);
    return ()=>{
      send({type:"bye"});closed=true;clearInterval(timer);
      for(const {pc} of peers.values())pc.close();
      mine.getTracks().forEach(t=>{t.stop();mine.removeTrack(t);});
      void db.removeChannel(channel);
    };
  },[topic,mine,audio,video]);
  return <div className="kf-direct" dir="rtl">
    <div className="kf-status" role="status">{status}</div>
    <div className="kf-grid">
      {Object.entries(others).map(([key,stream])=><Tile key={key} stream={stream}/>)}
      <Tile local stream={mine}/>
    </div>
    {warning&&<div className="kf-warning">{warning}</div>}
    <div className="kf-pad">
      <button aria-pressed={enabled.audio} onClick={()=>toggle.current("audio")}>میکروفون {enabled.audio?"روشن":"خاموش"}</button>
      <button aria-pressed={enabled.video} onClick={()=>toggle.current("video")}>دوربین {enabled.video?"روشن":"خاموش"}</button>
      <button onClick={retry}>اتصال مجدد</button>
    </div>
  </div>;
}
