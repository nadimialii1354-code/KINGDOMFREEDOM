"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type IncomingAdminCall = { call_id: string; caller_id: string; callee_id: string; caller_name?: string };
type Signal = { type: "accepted" | "offer" | "answer" | "ice" | "hangup" | "rejected"; callId: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

export default function AdminVideoCall({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const [incoming, setIncoming] = useState<IncomingAdminCall | null>(null);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [peerName, setPeerName] = useState("مدیر KINGDOMFREEDOM");
  const [status, setStatus] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const callIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const timerRef = useRef<number | null>(null);

  const cleanup = useCallback(async () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    pcRef.current?.close(); pcRef.current = null;
    localStreamRef.current?.getTracks().forEach(track => track.stop()); localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (channelRef.current && supabase) await supabase.removeChannel(channelRef.current);
    channelRef.current = null; callIdRef.current = null; pendingIceRef.current = [];
    setIncoming(null); setActive(false); setBusy(false); setMuted(false); setCameraOff(false); setSeconds(0);
  }, []);

  const sendSignal = useCallback(async (type: Signal["type"], callId: string, extra: Partial<Signal> = {}) => {
    if (!channelRef.current) return;
    await channelRef.current.send({ type: "broadcast", event: "signal", payload: { type, callId, ...extra } });
  }, []);

  const joinCall = useCallback(async (callId: string, isCaller: boolean) => {
    if (!supabase) throw new Error("اتصال سایت برقرار نیست.");
    await supabase.realtime.setAuth();
    const channel = supabase.channel("call:" + callId, { config: { private: true } });
    channelRef.current = channel;
    channel.on("broadcast", { event: "signal" }, async ({ payload }) => {
      const signal = payload as Signal;
      const pc = pcRef.current;
      if (!pc || signal.callId !== callId) return;
      try {
        if (signal.type === "accepted" && isCaller) {
          const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
          await sendSignal("offer", callId, { description: offer }); setStatus("در حال اتصال تصویر...");
        } else if (signal.type === "offer" && !isCaller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
          await sendSignal("answer", callId, { description: answer });
          for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
          pendingIceRef.current = [];
        } else if (signal.type === "answer" && isCaller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
          pendingIceRef.current = [];
        } else if (signal.type === "ice" && signal.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
          else pendingIceRef.current.push(signal.candidate);
        } else if (signal.type === "rejected") {
          await cleanup(); setStatus("مدیر تماس را رد کرد.");
        } else if (signal.type === "hangup") {
          await cleanup(); setStatus("تماس پایان یافت.");
        }
      } catch (error) { setStatus(error instanceof Error ? error.message : "خطا در برقراری تماس تصویری."); }
    });
    const subscribed = await new Promise<boolean>(resolve => channel.subscribe(state => {
      if (state === "SUBSCRIBED") resolve(true);
      if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve(false);
    }));
    if (!subscribed) throw new Error("اتصال امن تماس تصویری برقرار نشد.");
    const pc = new RTCPeerConnection({ iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ] });
    pcRef.current = pc;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    localStreamRef.current = stream;
    stream.getTracks().forEach(track => pc.addTrack(track, stream));
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      void localVideoRef.current.play().catch(() => undefined);
    }
    pc.ontrack = event => {
      const remote = event.streams[0] ?? new MediaStream([event.track]);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remote;
        void remoteVideoRef.current.play().catch(() => setStatus("برای نمایش تصویر، صفحه را لمس کن."));
      }
    };
    pc.onicecandidate = event => {
      if (event.candidate) void sendSignal("ice", callId, { candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatus("تماس تصویری برقرار است");
        if (timerRef.current === null) timerRef.current = window.setInterval(() => setSeconds(value => value + 1), 1000);
      } else if (pc.connectionState === "failed") setStatus("اتصال برقرار نشد؛ شبکه را بررسی کنید.");
      else if (pc.connectionState === "disconnected") setStatus("ارتباط ناپایدار است...");
    };
  }, [cleanup, sendSignal]);

  const startCall = useCallback(async () => {
    if (!supabase || isAdmin || busy || active) return;
    setBusy(true); setActive(true); setPeerName("مدیر KINGDOMFREEDOM"); setStatus("در حال آماده‌سازی دوربین و میکروفون...");
    try {
      const { data: adminId, error: adminError } = await supabase.rpc("get_admin_user_id");
      if (adminError) throw adminError;
      if (!adminId) throw new Error("مدیر سایت پیدا نشد.");
      const { data, error } = await supabase.from("call_sessions")
        .insert({ caller_id: userId, callee_id: adminId }).select("id").single();
      if (error) throw error;
      callIdRef.current = data.id;
      await joinCall(data.id, true);

      const inbox = supabase.channel("user:" + adminId, { config: { private: true } });
      const subscribed = await new Promise<boolean>(resolve => inbox.subscribe(state => {
        if (state === "SUBSCRIBED") resolve(true);
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve(false);
      }));
      if (!subscribed) throw new Error("اتصال به صندوق تماس مدیر برقرار نشد.");
      const sent = await inbox.send({
        type: "broadcast",
        event: "incoming_direct_video_call",
        payload: { call_id: data.id, caller_id: userId, callee_id: adminId }
      });
      await supabase.removeChannel(inbox);
      if (sent !== "ok") throw new Error("اعلان تماس تصویری به مدیر نرسید.");
      setStatus("در حال زنگ زدن به مدیر...");
    } catch (error) {
      await cleanup(); setStatus(error instanceof Error ? error.message : "شروع تماس تصویری ناموفق بود.");
    } finally { setBusy(false); }
  }, [active, busy, cleanup, isAdmin, joinCall, userId]);

  useEffect(() => {
    const listener = () => { void startCall(); };
    window.addEventListener("kingdom:start-admin-video-call", listener);
    return () => window.removeEventListener("kingdom:start-admin-video-call", listener);
  }, [startCall]);

  useEffect(() => {
    if (!supabase || !isAdmin) return;
    let inbox: RealtimeChannel | null = null;
    let cancelled = false;
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      inbox = supabase.channel("user:" + userId, { config: { private: true } })
        .on("broadcast", { event: "incoming_direct_video_call" }, async ({ payload }) => {
          const call = payload as IncomingAdminCall;
          if (call.callee_id !== userId || !call.call_id || !call.caller_id || call.caller_id === userId || callIdRef.current) return;
          setIncoming(call); setPeerName(call.caller_name || "عضو KINGDOMFREEDOM"); setStatus("تماس تصویری ورودی");
          const { data } = await supabase.from("profiles").select("display_name").eq("id", call.caller_id).maybeSingle();
          if (data?.display_name) setPeerName(data.display_name);
          if ("Notification" in window && Notification.permission === "granted") {
            try { new Notification("تماس تصویری ورودی", { body: (data?.display_name || "یک عضو") + " با شما تماس تصویری می‌گیرد.", tag: call.call_id }); } catch {}
          }
        }).subscribe();
    })().catch(error => setStatus(error instanceof Error ? error.message : "دریافت تماس تصویری ممکن نشد."));
    return () => { cancelled = true; if (inbox && supabase) void supabase.removeChannel(inbox); };
  }, [isAdmin]);

  useEffect(() => () => {
    pcRef.current?.close();
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    if (channelRef.current && supabase) void supabase.removeChannel(channelRef.current);
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
  }, []);

  const answerCall = async () => {
    if (!supabase || !isAdmin || !incoming || busy) return;
    setBusy(true); setActive(true);
    try {
      const call = incoming;
      const { error } = await supabase.from("call_sessions").select("id").eq("id", call.call_id).maybeSingle();
      if (error) throw error;
      await joinCall(call.call_id, false);
      callIdRef.current = call.call_id;
      setIncoming(null); setStatus("در حال اتصال تصویر...");
      await sendSignal("accepted", call.call_id);
    } catch (error) {
      await cleanup(); setStatus(error instanceof Error ? error.message : "پاسخ به تماس ممکن نشد.");
    } finally { setBusy(false); }
  };

  const rejectCall = async () => {
    if (!supabase || !isAdmin || !incoming) return;
    try {
      await supabase.realtime.setAuth();
      const channel = supabase.channel("call:" + incoming.call_id, { config: { private: true } });
      const subscribed = await new Promise<boolean>(resolve => channel.subscribe(state => {
        if (state === "SUBSCRIBED") resolve(true);
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve(false);
      }));
      if (subscribed) await channel.send({ type: "broadcast", event: "signal", payload: { type: "rejected", callId: incoming.call_id } });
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
    localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = !next; });
    setMuted(next);
  };
  const toggleCamera = () => {
    const next = !cameraOff;
    localStreamRef.current?.getVideoTracks().forEach(track => { track.enabled = !next; });
    setCameraOff(next);
  };
  const formattedTime = `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  return <>{(incoming || active) && <div className="video-call-overlay" role="dialog" aria-modal="true" aria-label="تماس تصویری با مدیر">
    <section className="video-call-stage">
      <video ref={remoteVideoRef} className="video-call-remote" autoPlay playsInline />
      <video ref={localVideoRef} className="video-call-self" autoPlay playsInline muted />
      <div className="video-call-top"><span className="video-call-brand">KINGDOMFREEDOM</span><span>{active && seconds > 0 ? formattedTime : status}</span></div>
      {incoming && <div className="video-call-incoming"><div className="video-call-avatar">♛</div><h2>{peerName}</h2><p>درخواست تماس تصویری با مدیر</p></div>}
      <div className="video-call-bottom">
        {!incoming && <div className="video-call-peer-name">{peerName} · {active && seconds > 0 ? formattedTime : status}</div>}
        <div className="voice-call-actions">
          {incoming && !active ? <>
            <button className="voice-call-action end" onClick={() => void rejectCall()} disabled={busy}>✕<span>رد تماس</span></button>
            <button className="voice-call-action answer" onClick={() => void answerCall()} disabled={busy}>☎<span>پاسخ</span></button>
          </> : <>
            <button className="voice-call-action" onClick={toggleMute} disabled={busy}>{muted ? "🔇" : "🎙"}<span>{muted ? "فعال‌کردن صدا" : "بی‌صدا"}</span></button>
            <button className="voice-call-action" onClick={toggleCamera} disabled={busy}>{cameraOff ? "▧" : "▣"}<span>{cameraOff ? "روشن‌کردن دوربین" : "خاموش‌کردن دوربین"}</span></button>
            <button className="voice-call-action end" onClick={() => void endCall()} disabled={busy}>✕<span>پایان تماس</span></button>
          </>}
        </div>
      </div>
    </section>
  </div>}</>;
}
