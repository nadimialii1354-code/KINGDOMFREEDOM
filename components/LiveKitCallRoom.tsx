"use client";

import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoConference } from "@livekit/components-react";
import "@livekit/components-styles";

type Props = {
  callId: string;
  accessToken: string;
  onLeave: () => void;
};

export default function LiveKitCallRoom({ callId, accessToken, onLeave }: Props) {
  const [serverUrl, setServerUrl] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function connect() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/livekit/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ callId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "اتصال به سرویس تماس ناموفق بود.");
        if (!cancelled) {
          setServerUrl(result.serverUrl);
          setToken(result.token);
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "خطای ناشناخته در اتصال");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void connect();
    return () => { cancelled = true; };
  }, [callId, accessToken]);

  if (loading) return <div className="call-loading"><span className="call-spinner" />در حال آماده‌سازی تماس امن...</div>;
  if (error) return <div className="call-error"><p>{error}</p><button className="outline" onClick={onLeave}>بازگشت</button></div>;

  return (
    <section className="livekit-call-shell" dir="ltr">
      <div className="livekit-call-topbar">
        <span> KINGDOMFREEDOM · VIDEO ROOM</span>
        <button className="call-leave-button" onClick={onLeave}>خروج از تماس</button>
      </div>
      <LiveKitRoom
        token={token}
        serverUrl={serverUrl}
        connect={Boolean(token && serverUrl)}
        video
        audio
        onDisconnected={onLeave}
        options={{ adaptiveStream: true, dynacast: true }}
        className="livekit-room"
      >
        <VideoConference />
        <RoomAudioRenderer />
      </LiveKitRoom>
    </section>
  );
}
