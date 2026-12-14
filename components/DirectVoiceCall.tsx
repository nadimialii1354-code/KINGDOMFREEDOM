"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type IncomingCall = { call_id: string; caller_id: string; callee_id: string };
type Signal = { type: string; callId?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

export default function DirectVoiceCall({ userId, peerId, peerName }: { userId: string; peerId: string; peerName: string }) {
  const [incoming, setIncoming] = useState<IncomingCall | null>(null);
  const [callId, setCallId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const callIdRef = useRef<string | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);

  const cleanup = useCallback(async () => {
    pcRef.current?.close(); pcRef.current = null;
    localRef.current?.getTracks().forEach(t => t.stop()); localRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    if (channelRef.current && supabase) await supabase.removeChannel(channelRef.current);
    channelRef.current = null; callIdRef.current = null; setCallId(null); setMuted(false); setBusy(false);
  }, []);

  const endCall = useCallback(async (notify = true) => {
    const id = callIdRef.current;
    if (notify && channelRef.current && id) await channelRef.current.send({ type: "broadcast", event: "signal", payload: { type: "hangup", callId: id } });
    if (supabase && id) await supabase.from("call_sessions").update({ status: "ended", updated_at: new Date().toISOString() }).eq("id", id);
    await cleanup(); setStatus("تماس پایان یافت.");
  }, [cleanup]);

  const joinRoom = useCallback(async (id: string, caller: boolean) => {
    if (!supabase) throw new Error("اتصال برقرار نیست.");
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] });
    pcRef.current = pc;
    // Request microphone access before joining the private signaling room.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localRef.current = stream; stream.getTracks().forEach(track => pc.addTrack(track, stream));
    await supabase.realtime.setAuth();
    const channel = supabase.channel("call:" + id, { config: { private: true } });
    channelRef.current = channel;
    channel.on("broadcast", { event: "signal" }, async ({ payload }) => {
      const signal = payload as Signal; const pc = pcRef.current;
      if (!pc || signal.callId !== id) return;
      try {
        if (signal.type === "accepted" && caller) {
          const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
          await channel.send({ type: "broadcast", event: "signal", payload: { type: "offer", callId: id, description: offer } });
        } else if (signal.type === "offer" && !caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
          await channel.send({ type: "broadcast", event: "signal", payload: { type: "answer", callId: id, description: answer } });
          for (const ice of pendingIce.current) await pc.addIceCandidate(ice); pendingIce.current = [];
        } else if (signal.type === "answer" && caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          for (const ice of pendingIce.current) await pc.addIceCandidate(ice); pendingIce.current = [];
        } else if (signal.type === "ice" && signal.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate); else pendingIce.current.push(signal.candidate);
        } else if (signal.type === "hangup") { await cleanup(); setStatus("طرف مقابل تماس را پایان داد."); }
      } catch (e) { setStatus(e instanceof Error ? e.message : "خطا در اتصال تماس."); }
    });
    const ready = await new Promise<boolean>(resolve => channel.subscribe(s => { if (s === "SUBSCRIBED") resolve(true); if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") resolve(false); }));
    if (!ready) throw new Error("اتصال امن تماس برقرار نشد. دسترسی کانال تماس رد شد یا ارتباط قطع است.");
    pc.ontrack = event => { if (audioRef.current) { audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]); void audioRef.current.play().catch(() => setStatus("برای شنیدن صدا روی پخش بزن.")); } };
    pc.onicecandidate = event => { if (event.candidate) void channel.send({ type: "broadcast", event: "signal", payload: { type: "ice", callId: id, candidate: event.candidate.toJSON() } }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "connected") setStatus("تماس صوتی برقرار است."); if (pc.connectionState === "failed" || pc.connectionState === "disconnected") setStatus("اتصال ناپایدار شد."); };
    return channel;
  }, [cleanup]);

  useEffect(() => {
    const trigger = () => { if (peerId && peerId !== userId) void startCall(); };
    window.addEventListener("kingdom:start-direct-call", trigger);
    return () => window.removeEventListener("kingdom:start-direct-call", trigger);
  }, [peerId, userId, startCall]);

  useEffect(() => {
    if (!supabase) return;
    let channel: RealtimeChannel | null = null; let cancelled = false;
    void (async () => {
      await supabase.realtime.setAuth(); if (cancelled) return;
      channel = supabase.channel("user:" + userId, { config: { private: true } })
        .on("broadcast", { event: "incoming_direct_call" }, ({ payload }) => {
          const call = payload as IncomingCall;
          if (call.caller_id !== userId && call.callee_id === userId) {
            setIncoming(call); setStatus("تماس صوتی ورودی داری.");
            try {
              if ("Notification" in window && Notification.permission === "granted") new Notification("تماس صوتی ورودی", { body: "یک عضو KINGDOMFREEDOM با شما تماس گرفته است.", tag: call.call_id });
              const context = new AudioContext(); const oscillator = context.createOscillator(); const gain = context.createGain();
              oscillator.type = "sine"; oscillator.frequency.value = 740; gain.gain.value = 0.12;
              oscillator.connect(gain); gain.connect(context.destination);
              if (context.state === "suspended") void context.resume();
              oscillator.start(); oscillator.stop(context.currentTime + 0.55); oscillator.onended = () => { void context.close(); };
            } catch {}
          }
        }).subscribe();
    })().catch(e => setStatus(e instanceof Error ? e.message : "دریافت تماس ممکن نشد."));
    return () => { cancelled = true; if (channel) void supabase?.removeChannel(channel); };
  }, [userId]);

  useEffect(() => () => { pcRef.current?.close(); localRef.current?.getTracks().forEach(t => t.stop()); if (channelRef.current && supabase) void supabase.removeChannel(channelRef.current); }, []);

  async function startCall() {
    if (!supabase || busy || callId) return;
    setBusy(true); setStatus("در حال تماس با " + peerName + "...");
    try {
      const { data, error } = await supabase.from("call_sessions").insert({ caller_id: userId, callee_id: peerId }).select("id").single();
      if (error) throw error;
      callIdRef.current = data.id; setCallId(data.id);
      await joinRoom(data.id, true);
      await supabase.realtime.setAuth();
      const inbox = supabase.channel("user:" + peerId, { config: { private: true, broadcast: { ack: true } } });
      const subscribed = await new Promise<boolean>(resolve => inbox.subscribe(s => {
        if (s === "SUBSCRIBED") resolve(true);
        if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") resolve(false);
      }));
      if (!subscribed) {
        await supabase.removeChannel(inbox);
        throw new Error("ارتباط با صندوق تماس طرف مقابل برقرار نشد.");
      }
      const sent = await inbox.send({
        type: "broadcast",
        event: "incoming_direct_call",
        payload: { call_id: data.id, caller_id: userId, callee_id: peerId }
      });
      await supabase.removeChannel(inbox);
      if (sent !== "ok") throw new Error("اعلان تماس به طرف مقابل ارسال نشد.");
      setStatus("در حال زنگ زدن...");
    } catch (e) { await cleanup(); setStatus(e instanceof Error ? e.message : "شروع تماس ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function answerCall() {
    if (!supabase || !incoming || busy) return;
    setBusy(true);
    try {
      const id = incoming.call_id; const channel = await joinRoom(id, false);
      const { error } = await supabase.from("call_sessions").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      callIdRef.current = id; setCallId(id);
      await channel.send({ type: "broadcast", event: "signal", payload: { type: "accepted", callId: id } });
      setIncoming(null); setStatus("در حال اتصال تماس...");
    } catch (e) {
      await cleanup();
      setIncoming(null);
      setStatus(e instanceof Error ? e.message : "پاسخ دادن ممکن نشد.");
    }
    finally { setBusy(false); }
  }

  async function rejectCall() {
    if (!supabase || !incoming) return;
    await supabase.from("call_sessions").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", incoming.call_id);
    setIncoming(null); setStatus("تماس رد شد.");
  }

  function toggleMute() {
    const next = !muted; localRef.current?.getAudioTracks().forEach(t => { t.enabled = !next; }); setMuted(next);
  }

  return <div className="direct-call-wrap direct-call-inbox-only">
    <audio ref={audioRef} autoPlay />
    {incoming && !callId && <div className="direct-call-alert"><b>تماس صوتی ورودی</b><span>یک کاربر می‌خواهد با شما صحبت کند.</span><div><button className="approve" onClick={() => void answerCall()} disabled={busy}>پاسخ</button><button className="reject" onClick={() => void rejectCall()} disabled={busy}>رد</button></div></div>}
    {callId && <div className="direct-call-active"><span>● {status || "تماس برقرار است"}</span><button className="outline" onClick={toggleMute}>{muted ? "روشن‌کردن صدا" : "بی‌صدا"}</button><button className="reject" onClick={() => void endCall()}>پایان تماس</button></div>}
    {status && !callId && !incoming && <span className="direct-call-status">{status}</span>}
  </div>;
}
