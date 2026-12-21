import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { AccessToken } from "livekit-server-sdk";

function setting(name: string) {
  const raw = process.env[name]?.trim() ?? "";
  return raw.replace(new RegExp("^" + name + "\\s*=\\s*", "i"), "").replace(/^["']|["']$/g, "").trim();
}

export const runtime = "nodejs";

async function createParticipantToken(apiKey: string, apiSecret: string, userId: string, displayName: string, roomName: string) {
  const accessToken = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: displayName,
    ttl: "1h",
  });
  accessToken.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  return accessToken.toJwt();
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!accessToken) return NextResponse.json({ error: "برای تماس ابتدا وارد حساب کاربری شو." }, { status: 401 });

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const livekitUrl = setting("LIVEKIT_URL");
    const livekitKey = setting("LIVEKIT_API_KEY");
    const livekitSecret = setting("LIVEKIT_API_SECRET");
    if (!supabaseUrl || !supabaseKey) return NextResponse.json({ error: "تنظیمات Supabase روی سرور کامل نیست." }, { status: 503 });
    if (!livekitUrl || !livekitKey || !livekitSecret) return NextResponse.json({ error: "اتصال LiveKit هنوز تنظیم نشده است. مدیر سایت باید کلیدهای LiveKit را در تنظیمات سرور وارد کند." }, { status: 503 });

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !authData.user) return NextResponse.json({ error: "نشست کاربری معتبر نیست؛ دوباره وارد شو." }, { status: 401 });

    const { data: approved, error: approvalError } = await supabase.rpc("is_approved_member");
    if (approvalError || approved !== true) return NextResponse.json({ error: "فقط اعضای تأییدشده می‌توانند وارد تماس شوند." }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const callId = typeof body.callId === "string" ? body.callId : "";
    if (!/^[0-9a-f-]{36}$/i.test(callId)) return NextResponse.json({ error: "شناسه تماس معتبر نیست." }, { status: 400 });

    const { data: call, error: callError } = await supabase
      .from("call_sessions")
      .select("id,room_name,status")
      .eq("id", callId)
      .maybeSingle();
    if (callError || !call || !call.room_name || !["ringing", "accepted"].includes(call.status)) {
      return NextResponse.json({ error: "تماس پیدا نشد یا پایان یافته است." }, { status: 404 });
    }

    const { data: participant, error: participantError } = await supabase
      .from("call_participants")
      .select("status")
      .eq("call_session_id", callId)
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (participantError || !participant || participant.status !== "accepted") {
      return NextResponse.json({ error: "برای ورود به این تماس دعوت نشده‌ای یا هنوز دعوت را نپذیرفته‌ای." }, { status: 403 });
    }

    const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", authData.user.id).maybeSingle();
    const displayName = profile?.display_name || authData.user.email?.split("@")[0] || "عضو KINGDOMFREEDOM";
    const token = await createParticipantToken(livekitKey, livekitSecret, authData.user.id, displayName, call.room_name);
    const topic = createHmac("sha256", livekitSecret).update("kf-video-v1:" + call.id).digest("hex");
    let serverUrl = "";
    try {
      const url = new URL(livekitUrl.includes("://") ? livekitUrl : "wss://" + livekitUrl);
      if (url.protocol === "https:") url.protocol = "wss:";
      if (url.protocol === "wss:" && !url.username && !url.password) serverUrl = url.origin;
    } catch { /* Use the browser connection when the server URL is invalid. */ }
    return NextResponse.json({ serverUrl, token, topic }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("LiveKit token error:", error);
    return NextResponse.json({ error: "ساخت مجوز امن تماس ناموفق بود." }, { status: 500 });
  }
}

