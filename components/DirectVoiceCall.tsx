"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type IncomingCall = { call_id: string; caller_id: string; callee_id: string; caller_name?: string };
type Signal = { type: "accepted" | "offer" | "answer" | "ice" | "hangup" | "rejected"; callId: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
type StartCallDetail = { peerId: string; peerName: string };

export default function DirectVoiceCall({ userId }: { userId: string }) {
  const [incoming, setIncoming] = useState<IncomingCall | null>(null);
  const [active, setActive] = useState(false);
  const [peerName, setPeerName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const roomRef = useRef<RealtimeChannel | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const callIdRef = useRef<string | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const durationRef = useRef<number | null>(null);
  const [seconds, setSeconds] = useState(0);

  const cleanup = useCallback(async () => {
    if (durationRef.current) window.clearInterval(durationRef.current);
    durationRef.current = null;
    pcRef.current?.close(); pcRef.current = null;
    localRef.current?.getTracks().forEach(track => track.stop()); localRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    if (roomRef.current && supabase) await supabase.removeChannel(roomRef.current);
    roomRef.current = null; callIdRef.current = null; pendingIce.current = [];
    setActive(false); setIncoming(null); setBusy(false); setMuted(false); setSeconds(0);
  }, []);

  const sendSignal = useCallback(async (type: Signal["type"], id: string, extra: Partial<Signal> = {}) => {
    if (!roomRef.current) return;
    await roomRef.current.send({ type: "broadcast", event: "signal", payload: { type, callId: id, ...extra } });
  }, []);

  const joinRoom = useCallback(async (id: string, caller: boolean) => {
    if (!supabase) throw new Error("اتصال سایت برقرار نیست.");
    await supabase.realtime.setAuth();
    const channel = supabase.channel("call:" + id, { config: { private: true } });
    roomRef.current = channel;
    channel.on("broadcast", { event: "signal" }, async ({ payload }) => {
      const signal = payload as Signal; const pc = pcRef.current;
      if (!pc || signal.callId !== id) return;
      try {
        if (signal.type === "accepted" && caller) {
          const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
          await sendSignal("offer", id, { description: offer });
          setStatus("در حال اتصال...");
        } else if (signal.type === "offer" && !caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
          await sendSignal("answer", id, { description: answer });
          for (const candidate of pendingIce.current) await pc.addIceCandidate(candidate);
          pendingIce.current = [];
        } else if (signal.type === "answer" && caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          for (const candidate of pendingIce.current) await pc.addIceCandidate(candidate);
          pendingIce.current = [];
        } else if (signal.type === "ice" && signal.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
          else pendingIce.current.push(signal.candidate);
        } else if (signal.type === "rejected") {
          await cleanup(); setStatus("تماس توسط طرف مقابل رد شد.");
        } else if (signal.type === "hangup") {
          await cleanup(); setStatus("تماس پایان یافت.");
        }
      } catch (error) { setStatus(error instanceof Error ? error.message : "خطا در برقراری تماس."); }
    });
    const ready = await new Promise<boolean>(resolve => channel.subscribe(state => {
      if (state === "SUBSCRIBED") resolve(true);
      if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve(false);
    }));
    if (!ready) throw new Error("اتصال امن تماس برقرار نشد.");
    const pc = new RTCPeerConnection({ iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ] });
    pcRef.current = pc;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    localRef.current = stream;
    stream.getAudioTracks().forEach(track => pc.addTrack(track, stream));
    pc.ontrack = event => {
      if (audioRef.current) {
        audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        void audioRef.current.play().catch(() => setStatus("برای شنیدن صدای تماس، صفحه را لمس کن."));
      }
    };
    pc.onicecandidate = event => {
      if (event.candidate) void sendSignal("ice", id, { candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatus("تماس برقرار است");
        if (!durationRef.current) durationRef.current = window.setInterval(() => setSeconds(value => value + 1), 1000);
      } else if (pc.connectionState === "failed") setStatus("اتصال برقرار نشد؛ شبکه را بررسی کنید.");
      else if (pc.connectionState === "disconnected") setStatus("ارتباط ناپایدار است...");
    };
    return channel;
  }, [cleanup, sendSignal]);

  const startCall = useCallback(async ({ peerId, peerName: name }: StartCallDetail) => {
    if (!supabase || busy || active || !peerId || peerId === userId) return;
    setBusy(true); setPeerName(name || "عضو KINGDOMFREEDOM"); setActive(true); setStatus("در حال آماده‌سازی تماس...");
    try {
      const { data, error } = await supabase.from("call_sessions").insert({ caller_id: userId, callee_id: peerId }).select("id").single();
      if (error) throw error;
      callIdRef.current = data.id;
      await joinRoom(data.id, true);
      const inbox = supabase.channel("user:" + peerId, { config: { private: true } });
      await new Promise<void>((resolve, reject) => {
        inbox.subscribe(state => {
          if (state === "SUBSCRIBED") resolve();
          if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") reject(new Error("ارسال اعلان تماس ممکن نشد."));
        });
      });
      const sent = await inbox.send({ type: "broadcast", event: "incoming_direct_call", payload: { call_id: data.id, caller_id: userId, callee_id: peerId, caller_name: name } });
      await supabase.removeChannel(inbox);
      if (sent !== "ok") throw new Error("اعلان تماس به طرف مقابل نرسید.");
      setStatus("در حال زنگ خوردن...");
    } catch (error) {
      await cleanup();
      setStatus(error instanceof Error ? error.message : "شروع تماس ناموفق بود.");
    } finally { setBusy(false); }
  }, [active, busy, cleanup, joinRoom, userId]);

  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<StartCallDetail>).detail;
      if (detail) void startCall(detail);
    };
    window.addEventListener("kingdom:start-direct-call", listener);
    return () => window.removeEventListener("kingdom:start-direct-call", listener);
  }, [startCall]);

  useEffect(() => {
    if (!supabase) return;
    let inbox: RealtimeChannel | null = null; let cancelled = false;
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      inbox = supabase.channel("user:" + userId, { config: { private: true } })
        .on("broadcast", { event: "incoming_direct_call" }, ({ payload }) => {
          const call = payload as IncomingCall;
          if (call.callee_id === userId && call.caller_id !== userId && !callIdRef.current) {
            setIncoming(call); setPeerName(call.caller_name || "عضو KINGDOMFREEDOM"); setStatus("تماس صوتی ورودی");
            if ("Notification" in window && Notification.permission === "granted") {
              try { new Notification("تماس صوتی ورودی", { body: (call.caller_name || "یک عضو") + " با شما تماس می‌گیرد.", tag: call.call_id }); } catch {}
            }
          }
        }).subscribe();
    })().catch(error => setStatus(error instanceof Error ? error.message : "دریافت تماس ممکن نشد."));
    return () => { cancelled = true; if (inbox && supabase) void supabase.removeChannel(inbox); };
  }, [userId]);

  useEffect(() => () => {
    pcRef.current?.close();
    localRef.current?.getTracks().forEach(track => track.stop());
    if (roomRef.current && supabase) void supabase.removeChannel(roomRef.current);
  }, []);

  const answerCall = async () => {
    if (!supabase || !incoming || busy) return;
    setBusy(true); setActive(true);
    try {
      const call = incoming;
      const { error } = await supabase.from("call_sessions").select("id").eq("id", call.call_id).maybeSingle();
      if (error) throw error;
      await joinRoom(call.call_id, false);
      callIdRef.current = call.call_id;
      setIncoming(null); setStatus("در حال اتصال...");
      await sendSignal("accepted", call.call_id);
    } catch (error) {
      await cleanup(); setStatus(error instanceof Error ? error.message : "پاسخ به تماس ممکن نشد.");
    } finally { setBusy(false); }
  };

  const rejectCall = async () => {
    if (!supabase || !incoming) return;
    try {
      await supabase.realtime.setAuth();
      const channel = supabase.channel("call:" + incoming.call_id, { config: { private: true } });
      await new Promise<void>((resolve, reject) => channel.subscribe(state => {
        if (state === "SUBSCRIBED") resolve();
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") reject(new Error("ارسال پاسخ تماس ممکن نشد."));
      }));
      await channel.send({ type: "broadcast", event: "signal", payload: { type: "rejected", callId: incoming.call_id } });
      await supabase.removeChannel(channel);
    } catch {}
    setIncoming(null); setStatus("تماس رد شد.");
  };

  const endCall = async () => {
    const id = callIdRef.current;
    if (id) await sendSignal("hangup", id);
    await cleanup(); setStatus("تماس پایان یافت.");
  };

  const toggleMute = () => {
    const next = !muted;
    localRef.current?.getAudioTracks().forEach(track => { track.enabled = !next; });
    setMuted(next);
  };

  const time = (value: number) => `${Math.floor(value / 60).toString().padStart(2, "0")}:${(value % 60).toString().padStart(2, "0")}`;

  return <>
    <audio ref={audioRef} autoPlay playsInline />
    {(incoming || active) && <div className="voice-call-overlay" role="dialog" aria-modal="true" aria-label="تماس صوتی">
      <section className="voice-call-card">
        <div className="voice-call-brand">KINGDOMFREEDOM</div>
        <div>
          <div className="voice-call-avatar">♛</div>
          <h2 className="voice-call-name">{peerName}</h2>
          <p className="voice-call-status">{active && callIdRef.current && seconds > 0 ? time(seconds) : status || "تماس صوتی"}</p>
        </div>
        <p className="voice-call-hint">{incoming ? "تماس ورودی از طریق KINGDOMFREEDOM" : "تماس صوتی امن بین اعضا"}</p>
        <div className="voice-call-actions">
          {incoming && !active ? <>
            <button className="voice-call-action end" onClick={() => void rejectCall()} disabled={busy}>✕<span>رد تماس</span></button>
            <button className="voice-call-action answer" onClick={() => void answerCall()} disabled={busy}>☎<span>پاسخ</span></button>
          </> : <>
            <button className="voice-call-action" onClick={toggleMute} disabled={busy}>{muted ? "🔇" : "🎙"}<span>{muted ? "فعال‌کردن میکروفون" : "بی‌صدا"}</span></button>
            <button className="voice-call-action end" onClick={() => void endCall()} disabled={busy}>✕<span>پایان تماس</span></button>
          </>}
        </div>
      </section>
    </div>}
  </>;
}
