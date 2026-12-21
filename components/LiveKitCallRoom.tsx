"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LiveKitRoom, StartAudio, VideoConference, useConnectionState, useParticipants } from "@livekit/components-react";
import { ConnectionState, DisconnectReason } from "livekit-client";
import "@livekit/components-styles";

type Props = {
  callId: string;
  accessToken: string;
  audio: boolean;
  video: boolean;
  onLeave: () => void;
};

function Status() {
  const state = useConnectionState();
  const count = useParticipants().length;
  return <div className="kf-status" role="status" dir="rtl">
    {state === ConnectionState.Connected
      ? count > 1 ? "متصل • " + count.toLocaleString("fa-IR") + " نفر" : "در انتظار ورود دیگران…"
      : state === ConnectionState.Connecting ? "در حال اتصال…" : "در حال بازیابی اتصال…"}
    <StartAudio label="فعال کردن صدای تماس" />
  </div>;
}

export default function LiveKitCallRoom({ callId, accessToken, audio, video, onLeave }: Props) {
  const [credentials, setCredentials] = useState<{serverUrl:string; token:string}>();
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [attempt, setAttempt] = useState(0);
  const latestToken = useRef(accessToken);
  const leave = useRef(onLeave);
  const connected = useRef(false);
  useEffect(() => { latestToken.current = accessToken; leave.current = onLeave; }, [accessToken, onLeave]);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = setTimeout(() => controller.abort(), 15000);
    async function connect() {
      try {
        const response = await fetch("/api/livekit/token", {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + latestToken.current },
          body: JSON.stringify({ callId }),
        });
        const result = await response.json();
        if (disposed) return;
        if (!response.ok || !result.serverUrl || !result.token) {
          setError(result.error || "مجوز ورود به تماس دریافت نشد.");
          return;
        }
        setCredentials(result);
      } catch {
        if (!disposed) setError("سرور پاسخ نداد. اتصال اینترنت را بررسی کن و دوباره تلاش کن.");
      } finally { clearTimeout(timeout); }
    }
    void connect();
    return () => { disposed = true; clearTimeout(timeout); controller.abort(); };
  }, [callId, attempt]);

  const mediaFailure = useCallback(() => {
    setWarning("دوربین یا میکروفون در دسترس نیست. مجوز مرورگر را بررسی کن و با دکمه پایین دوباره روشنش کن.");
  }, []);
  const handleError = useCallback((cause: Error) => {
    if (connected.current || /NotAllowed|NotReadable|NotFound|Overconstrained|AbortError/.test(cause.name)) mediaFailure();
    else setError("ارتباط با سرور تماس برقرار نشد. شبکه را بررسی کن و دوباره تلاش کن.");
  }, [mediaFailure]);
  const disconnected = useCallback((reason?: DisconnectReason) => {
    if (reason === DisconnectReason.CLIENT_INITIATED && connected.current) leave.current();
    else setError("ارتباط با اتاق قطع شد. دوباره وصل شو یا از تماس خارج شو.");
    connected.current = false;
  }, []);

  return <section className="livekit-call-shell" dir="ltr">
    <div className="livekit-call-topbar">
      <span>KF • LIVE</span>
      <button className="call-leave-button" onClick={onLeave}>خروج از تماس</button>
    </div>
    {error ? <div className="call-error" dir="rtl" role="alert"><p>{error}</p>
      <button className="gold-button" onClick={() => {
        setCredentials(undefined); setWarning(""); setError(""); connected.current = false; setAttempt(n => n+1);
      }}>تلاش دوباره</button></div>
    : !credentials ? <div className="call-loading"><span className="call-spinner" />در حال دریافت مجوز تماس…</div>
    : <LiveKitRoom {...credentials} video={video} audio={audio}
        data-lk-theme="default" className="livekit-room"
        options={{ adaptiveStream: true, dynacast: true }}
        onConnected={() => { connected.current = true; }}
        onDisconnected={disconnected} onError={handleError} onMediaDeviceFailure={mediaFailure}>
        <Status />
        {warning && <button dir="rtl" className="kf-warning" onClick={() => setWarning("")}>{warning} ×</button>}
        <VideoConference />
      </LiveKitRoom>}
  </section>;
}
