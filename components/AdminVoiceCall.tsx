"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type Signal = { type: string; callId?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; callerId?: string };
type Incoming = { call_id: string; caller_id: string; created_at: string };

export default function AdminVoiceCall({ userId, isAdmin, peerId = "", peerName = "عضو انتخاب‌شده" }: { userId: string; isAdmin: boolean; peerId?: string; peerName?: string }) {
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(false);
  const [callId, setCallId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const videoStageRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callIdRef = useRef<string | null>(null);

  const cleanup = useCallback(async () => {
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    if (channelRef.current && supabase) await supabase.removeChannel(channelRef.current);
    channelRef.current = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    remoteStreamRef.current = null;
    callIdRef.current = null;
    setCallId(null);
    setActive(false);
    setMuted(false);
    setCameraOff(false);
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    setBusy(false);
  }, []);

  const endCall = useCallback(async (notify = true) => {
    const id = callIdRef.current;
    if (notify && channelRef.current && id) {
      await channelRef.current.send({ type: "broadcast", event: "signal", payload: { type: "hangup", callId: id } });
    }
    if (supabase && id) await supabase.from("call_sessions").update({ status: "ended", updated_at: new Date().toISOString() }).eq("id", id);
    await cleanup();
    setStatus("تماس تصویری پایان یافت.");
  }, [cleanup]);

  const startPeer = useCallback(async (channel: RealtimeChannel, id: string) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] });
    pcRef.current = pc;
    let local: MediaStream;
    let videoAvailable = true;
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } });
    } catch {
      videoAvailable = false;
      local = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setStatus("دوربین در دسترس نیست؛ تماس صوتی برقرار می‌شود.");
    }
    localRef.current = local;
    if (localVideoRef.current) { localVideoRef.current.srcObject = local; void localVideoRef.current.play().catch(() => undefined); }
    local.getTracks().forEach((track) => pc.addTrack(track, local));
    pc.ontrack = (event) => {
      if (remoteVideoRef.current) {
        remoteStreamRef.current = event.streams[0] ?? new MediaStream([event.track]);
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        void remoteVideoRef.current.play().catch(() => setStatus("برای نمایش تصویر و صدا، یک بار روی پخش ویدیو بزن."));
      }
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) void channel.send({ type: "broadcast", event: "signal", payload: { type: "ice", callId: id, candidate: event.candidate.toJSON() } });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") { setActive(true); setStatus(videoAvailable ? "تماس تصویری برقرار است." : "تماس صوتی برقرار است؛ دوربین در دسترس نیست."); }
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") setStatus("اتصال ناپایدار شد؛ ممکن است شبکه یا فایروال مانع تماس باشد.");
    };
    return pc;
  }, []);

  const joinRoom = useCallback(async (id: string, caller: boolean) => {
    if (!supabase) throw new Error("اتصال Supabase در دسترس نیست.");
    await supabase.realtime.setAuth();
    const channel = supabase.channel("call:" + id, { config: { private: true } });
    channelRef.current = channel;
    channel.on("broadcast", { event: "signal" }, async ({ payload }) => {
      const signal = payload as Signal;
      const pc = pcRef.current;
      if (!pc || signal.callId !== id) return;
      try {
        if (signal.type === "accepted" && caller) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await channel.send({ type: "broadcast", event: "signal", payload: { type: "offer", callId: id, description: offer } });
        } else if (signal.type === "offer" && !caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await channel.send({ type: "broadcast", event: "signal", payload: { type: "answer", callId: id, description: answer } });
          for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
          pendingIceRef.current = [];
        } else if (signal.type === "answer" && caller && signal.description) {
          await pc.setRemoteDescription(signal.description);
          for (const candidate of pendingIceRef.current) await pc.addIceCandidate(candidate);
          pendingIceRef.current = [];
        } else if (signal.type === "ice" && signal.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
          else pendingIceRef.current.push(signal.candidate);
        } else if (signal.type === "hangup") {
          await cleanup();
          setStatus("طرف مقابل تماس را پایان داد.");
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "خطا در برقراری تماس.");
      }
    });
    const result = await new Promise<string>((resolve) => {
      channel.subscribe((state) => { if (state === "SUBSCRIBED") resolve("ok"); if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve("error"); });
    });
    if (result !== "ok") throw new Error("اتصال امن تماس برقرار نشد. تنظیمات Realtime را بررسی کن.");
    const pc = await startPeer(channel, id);
    return { channel, pc };
  }, [cleanup, startPeer]);

  useEffect(() => {
    if (!supabase) return;
    let inbox: RealtimeChannel | null = null;
    let userInbox: RealtimeChannel | null = null;
    let cancelled = false;
    const announce = (item: Incoming) => {
      setIncoming(item); setStatus("تماس تصویری ورودی داری.");
      try {
        if ("Notification" in window && Notification.permission === "granted") new Notification("تماس تصویری ورودی", { body: "یک عضو KINGDOMFREEDOM با شما تماس گرفته است.", tag: item.call_id });
        const context = new AudioContext(); const oscillator = context.createOscillator(); const gain = context.createGain();
        oscillator.type = "sine"; oscillator.frequency.value = 740; gain.gain.value = 0.12;
        oscillator.connect(gain); gain.connect(context.destination);
        if (context.state === "suspended") void context.resume();
        oscillator.start(); oscillator.stop(context.currentTime + 0.55); oscillator.onended = () => { void context.close(); };
      } catch {}
    };
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      userInbox = supabase.channel("user:" + userId, { config: { private: true } })
        .on("broadcast", { event: "incoming_direct_video_call" }, ({ payload }) => announce(payload as Incoming)).subscribe();
      if (isAdmin) inbox = supabase.channel("admin:call-inbox", { config: { private: true } })
        .on("broadcast", { event: "incoming_call" }, ({ payload }) => announce(payload as Incoming)).subscribe();
    })().catch((error) => setStatus(error instanceof Error ? error.message : "اتصال دریافت تماس ناموفق بود."));
    return () => { cancelled = true; if (inbox) void supabase?.removeChannel(inbox); if (userInbox) void supabase?.removeChannel(userInbox); };
  }, [isAdmin, userId]);

  useEffect(() => {
    if (!callId) return;
    if (localVideoRef.current && localRef.current) {
      localVideoRef.current.srcObject = localRef.current;
      void localVideoRef.current.play().catch(() => undefined);
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      void remoteVideoRef.current.play().catch(() => undefined);
    }
  }, [callId, active]);

  useEffect(() => () => {
    pcRef.current?.close();
    localRef.current?.getTracks().forEach((track) => track.stop());
    if (channelRef.current && supabase) void supabase.removeChannel(channelRef.current);
  }, []);

  const callPeer = useCallback(async () => {
    if (!supabase) { setStatus("اتصال سایت برقرار نیست."); return; }
    if (busy) { setStatus("درخواست قبلی در حال انجام است."); return; }
    if (!peerId) { setStatus("ابتدا گفت‌وگوی عضو موردنظر را باز کن."); return; }
    if (peerId === userId) { setStatus("امکان تماس با حساب خودت وجود ندارد."); return; }
    setBusy(true); setStatus("در حال تماس تصویری با " + peerName + "...");
    try {
      const { data, error } = await supabase.from("call_sessions").insert({ caller_id: userId, callee_id: peerId }).select("id").single();
      if (error) throw new Error(error.message);
      const notifyChannel = supabase.channel("user:" + peerId, { config: { private: true } });
      const ready = await new Promise<boolean>((resolve) => notifyChannel.subscribe((state) => { if (state === "SUBSCRIBED") resolve(true); if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") resolve(false); }));
      if (!ready) throw new Error("ارسال اعلان تماس به عضو ممکن نشد.");
      const notifyResult = await notifyChannel.send({ type: "broadcast", event: "incoming_direct_video_call", payload: { call_id: data.id, caller_id: userId, callee_id: peerId } });
      await supabase.removeChannel(notifyChannel);
      if (notifyResult !== "ok") throw new Error("اعلان تماس ارسال نشد.");
      callIdRef.current = data.id; setCallId(data.id);
      await joinRoom(data.id, true);
      setStatus("در حال زنگ زدن به " + peerName + "...");
    } catch (error) {
      await cleanup();
      setStatus(error instanceof Error ? error.message : (typeof error === "object" && error !== null && "message" in error ? String(error.message) : JSON.stringify(error)));
    } finally { setBusy(false); }
  }, [busy, peerId, peerName, userId, joinRoom, cleanup]);

  useEffect(() => {
    const startFromPrivateChat = () => { void callPeer(); };
    window.addEventListener("kingdom:start-direct-video-call", startFromPrivateChat);
    return () => window.removeEventListener("kingdom:start-direct-video-call", startFromPrivateChat);
  }, [callPeer]);

  async function callAdmin() {
    if (!supabase || busy || isAdmin) return;
    setBusy(true); setStatus("در حال تماس گرفتن با ادمین...");
    try {
      const { data, error } = await supabase.from("call_sessions").insert({ caller_id: userId }).select("id").single();
      if (error) throw new Error(error.message);
      callIdRef.current = data.id; setCallId(data.id);
      await joinRoom(data.id, true);
      setStatus("در حال زنگ زدن به ادمین؛ لطفاً منتظر بمان...");
    } catch (error) { await cleanup(); setStatus(error instanceof Error ? error.message : "شروع تماس ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function acceptCall() {
    if (!supabase || !incoming || busy) return;
    setBusy(true); setStatus("در حال آماده‌سازی دوربین و میکروفون...");
    try {
      const id = incoming.call_id;
      const { channel } = await joinRoom(id, false);
      const { error } = await supabase.from("call_sessions").update({ status: "accepted", updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      callIdRef.current = id; setCallId(id);
      await channel.send({ type: "broadcast", event: "signal", payload: { type: "accepted", callId: id } });
      setIncoming(null); setStatus("تماس پذیرفته شد؛ در حال اتصال...");
    } catch (error) {
      await cleanup();
      setStatus(error instanceof Error ? error.message : "پذیرش تماس ناموفق بود.");
    } finally { setBusy(false); }
  }

  async function rejectCall() {
    if (!supabase || !incoming) return;
    await supabase.from("call_sessions").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", incoming.call_id);
    setIncoming(null); setStatus("تماس رد شد.");
  }

  async function toggleFullscreen() {
    const stage = videoStageRef.current;
    if (!stage) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      setStatus("مرورگر اجازه نمایش تمام‌صفحه را نداد.");
    }
  }

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement === videoStageRef.current);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  function toggleMute() {
    const next = !muted;
    localRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }

  function toggleCamera() {
    const next = !cameraOff;
    localRef.current?.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
  }

  if (!userId) return null;
  return (
    <section className="voice-call-card" aria-live="polite">
      <div className="voice-call-head"><span className="voice-call-icon">▣</span><div><b>تماس تصویری</b><small>{"تماس تصویری مستقیم با هر عضو آنلاین"}</small></div></div>
      {peerId && !callId && <button className="gold-button full" onClick={callPeer} disabled={busy || peerId === userId}>{busy ? "در حال اتصال..." : "تماس تصویری با " + peerName}</button>}
      {!peerId && !callId && !isAdmin && <button className="outline full" onClick={callAdmin} disabled={busy}>{busy ? "در حال اتصال..." : "تماس تصویری با ادمین"}</button>}
      {!peerId && !callId && isAdmin && <p className="muted">برای تماس تصویری، یک عضو را از فهرست افراد آنلاین انتخاب کن.</p>}
      {incoming && !callId && <div className="incoming-call"><b>تماس ورودی</b><small>یک کاربر درخواست تماس داده است.</small><div className="call-actions"><button className="approve" onClick={acceptCall} disabled={busy}>پاسخ دادن</button><button className="reject" onClick={rejectCall} disabled={busy}>رد تماس</button></div></div>}
      {callId && <><div className="video-call-stage" ref={videoStageRef}><button type="button" className="fullscreen-video-button" onClick={toggleFullscreen} aria-label={isFullscreen ? "خروج از تمام صفحه" : "نمایش تمام صفحه"}>{isFullscreen ? "⤢ خروج از تمام‌صفحه" : "⛶ تمام‌صفحه"}</button><div className="video-call-grid"><div className="video-tile remote"><video ref={remoteVideoRef} autoPlay playsInline /><span>تصویر طرف مقابل</span></div><div className="video-tile self"><video ref={localVideoRef} autoPlay playsInline muted /><span>تصویر شما {cameraOff ? "· دوربین خاموش" : ""}</span></div></div></div><div className="call-actions"><button className="outline" onClick={toggleMute}>{muted ? "فعال‌کردن میکروفون" : "بی‌صدا کردن"}</button><button className="outline" onClick={toggleCamera}>{cameraOff ? "روشن‌کردن دوربین" : "خاموش‌کردن دوربین"}</button><button className="reject" onClick={() => void endCall()}>پایان تماس</button></div></>}
      {status && <p className="voice-call-status">{status}</p>}

    </section>
  );
}
