"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import LiveKitCallRoom from "@/components/LiveKitCallRoom";

type Media = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  media_type: "audio" | "video";
  storage_path: string;
  review_status: "pending" | "approved" | "rejected";
  created_at: string;
  signedUrl?: string;
};
type Message = { id: string; user_id: string; body: string; created_at: string };
type Profile = { display_name: string; avatar_url: string | null; approval_status: "pending" | "approved" | "rejected" };
type MembershipRequest = { id: string; email: string; display_name: string; status: "pending" | "approved" | "rejected"; created_at: string };
type MemberNotification = { id: string; title: string; body: string; notification_type: "membership_approved" | "membership_rejected"; is_read: boolean; created_at: string };
type OnlinePresence = { user_id: string; display_name: string };
type DirectMessage = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };
type LiveAlert = { id: string; kind: "direct" | "community"; senderId: string; senderName: string; body: string };
type CallInvite = { id: string; call_session_id: string; invited_by: string; status: "invited" | "accepted" | "declined" | "left"; call_type: "direct" | "group" | "pending"; caller_id: string; created_at: string };

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingMembers, setPendingMembers] = useState<MembershipRequest[]>([]);
  const [notifications, setNotifications] = useState<MemberNotification[]>([]);
  const [tab, setTab] = useState<"music" | "movies" | "chat" | "upload" | "admin" | "calls">("music");
  const [media, setMedia] = useState<Media[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlinePresence[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<OnlinePresence | null>(null);
  const [directConversationId, setDirectConversationId] = useState<string | null>(null);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [directDraft, setDirectDraft] = useState("");
  const [directBusy, setDirectBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadType, setUploadType] = useState<"audio" | "video">("audio");
  const chatEnd = useRef<HTMLDivElement>(null);
  const alertAudioRef = useRef<AudioContext | null>(null);
  const [liveAlert, setLiveAlert] = useState<LiveAlert | null>(null);
  const [callInvites, setCallInvites] = useState<CallInvite[]>([]);
  const inviteRevision = useRef(0);
  const inviteDialog = useRef<HTMLDialogElement>(null);
  const [silenced, setSilenced] = useState<string[]>([]);
  const [answering, setAnswering] = useState(false);
  const [answerError, setAnswerError] = useState("");
  const [selectedCallUsers, setSelectedCallUsers] = useState<string[]>([]);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [camera, setCamera] = useState(true);
  const [mic, setMic] = useState(true);
  const [callBusy, setCallBusy] = useState(false);

  const user = session?.user ?? null;

  const playNotificationSound = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      const context = alertAudioRef.current ?? (alertAudioRef.current = new AudioContextClass());
      if (context.state === "suspended") void context.resume();
      const now = context.currentTime;
      [880, 660].forEach((frequency, index) => {
        const oscillator = context.createOscillator(); const gain = context.createGain();
        oscillator.type = "sine"; oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + index * 0.2);
        gain.gain.exponentialRampToValueAtTime(0.16, now + index * 0.2 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.2 + 0.16);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.start(now + index * 0.2); oscillator.stop(now + index * 0.2 + 0.17);
      });
    } catch (error) { console.warn("Notification sound could not play:", error); }
  }, []);

  useEffect(() => {
    function unlockSound() {
      try {
        const context=alertAudioRef.current ?? (alertAudioRef.current=new AudioContext());
        if(context.state==="suspended") void context.resume().catch(()=>{});
      } catch { /* The visual alert stays available without audio. */ }
    }
    window.addEventListener("pointerup",unlockSound,{once:true});
    window.addEventListener("keydown",unlockSound,{once:true});
    return ()=>{
      window.removeEventListener("pointerup",unlockSound);
      window.removeEventListener("keydown",unlockSound);
    };
  },[]);

  const announceIncoming = useCallback((alert: LiveAlert) => {
    setLiveAlert(alert); playNotificationSound();
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(alert.kind === "direct" ? "پیام خصوصی جدید" : "پیام جدید در گفت‌وگو", { body: alert.senderName + ": " + alert.body, tag: alert.id });
      }
    } catch {}
  }, [playNotificationSound]);

  async function enableBrowserNotifications() {
    try {
      if ("Notification" in window) await Notification.requestPermission();
      const context = alertAudioRef.current ?? (alertAudioRef.current = new AudioContext());
      await context.resume(); playNotificationSound();
      setNotice("صدای هشدار فعال شد. اگر اجازه اعلان مرورگر را هم داده باشی، اعلان سیستمی نمایش داده می‌شود.");
    } catch { setNotice("مرورگر اجازه فعال‌سازی صدا یا اعلان را نداد."); }
  }

  useEffect(() => {
    if (user && profile && profile.approval_status !== "approved" && !isAdmin) {
      void supabase?.auth.signOut();
      setNotice(profile.approval_status === "rejected" ? "درخواست عضویتت توسط مدیر تأیید نشده است." : "حسابت هنوز در انتظار تأیید مدیر است.");
    }
  }, [user?.id, profile?.approval_status, isAdmin]);

  const loadMedia = useCallback(async () => {
    const client = supabase;
    if (!client) return;

    const { data, error } = await client
      .from("media")
      .select("id,owner_id,title,description,media_type,storage_path,review_status,created_at")
      .order("created_at", { ascending: false })
      .limit(60);

    if (error) {
      setNotice(error.message);
      return;
    }

    const rows = (data ?? []) as Media[];
    const withUrls = await Promise.all(
      rows.map(async (item) => {
        const { data: signed, error: signedError } = await client.storage
          .from("kingdom-media")
          .createSignedUrl(item.storage_path, 3600);

        if (signedError) {
          console.error("Could not create media URL:", signedError.message);
        }

        return {
          ...item,
          signedUrl: signed?.signedUrl,
        };
      })
    );

    setMedia(withUrls);
  }, []);

  const loadMessages = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("chat_messages").select("id,user_id,body,created_at").order("created_at", { ascending: true }).limit(100);
    if (error) { setNotice(error.message); return; }
    setMessages((data ?? []) as Message[]);
  }, []);

  const refreshUser = useCallback(async (current: User | null) => {
    if (!supabase || !current) { setProfile(null); setIsAdmin(false); return; }
    const [{ data: p }, { data: admin }] = await Promise.all([
      supabase.from("profiles").select("display_name,avatar_url,approval_status").eq("id", current.id).maybeSingle(),
      supabase.rpc("is_admin")
    ]);
    setProfile(p as Profile | null);
    setIsAdmin(admin === true);
  }, []);

  const loadPendingMembers = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    const { data, error } = await supabase.from("membership_requests").select("id,email,display_name,status,created_at").eq("status", "pending").order("created_at", { ascending: true });
    if (error) { setNotice(error.message); return; }
    setPendingMembers((data ?? []) as MembershipRequest[]);
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) void loadPendingMembers();
  }, [isAdmin, loadPendingMembers]);

  const loadNotifications = useCallback(async () => {
    if (!supabase || !user) { setNotifications([]); return; }
    const { data, error } = await supabase.from("member_notifications")
      .select("id,title,body,notification_type,is_read,created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
    if (error) { setNotice(error.message); return; }
    setNotifications((data ?? []) as MemberNotification[]);
  }, [user?.id]);

  useEffect(() => {
    if (!supabase || !user) { setNotifications([]); return; }
    void loadNotifications();
    const channel = supabase.channel(`member-notifications:${user.id}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "member_notifications",
        filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        const incoming = payload.new as MemberNotification;
        setNotifications((old) => old.some((item) => item.id === incoming.id) ? old : [incoming, ...old].slice(0, 20));
      }).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [user?.id, loadNotifications]);

  useEffect(() => {
    if (!supabase || !user) { setLiveAlert(null); return; }
    const directChannel = supabase.channel("incoming-direct-messages:" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages" }, (payload) => {
        const incoming = payload.new as DirectMessage;
        if (incoming.sender_id === user.id) return;
        const sender = onlineUsers.find((person) => person.user_id === incoming.sender_id);
        announceIncoming({ id: incoming.id, kind: "direct", senderId: incoming.sender_id, senderName: sender?.display_name || "عضو KINGDOMFREEDOM", body: incoming.body });
      }).subscribe();
    const communityChannel = supabase.channel("incoming-community-messages:" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
        const incoming = payload.new as Message;
        if (incoming.user_id === user.id) return;
        const sender = onlineUsers.find((person) => person.user_id === incoming.user_id);
        announceIncoming({ id: incoming.id, kind: "community", senderId: incoming.user_id, senderName: sender?.display_name || "عضو جامعه", body: incoming.body });
      }).subscribe();
    return () => { void supabase?.removeChannel(directChannel); void supabase?.removeChannel(communityChannel); };
  }, [user?.id, onlineUsers, announceIncoming]);
  async function markNotificationRead(item: MemberNotification) {
    if (!supabase || !user || item.is_read) return;
    const { error } = await supabase.from("member_notifications")
      .update({ is_read: true }).eq("id", item.id).eq("user_id", user.id);
    if (error) { setNotice(error.message); return; }
    setNotifications((old) => old.map((n) => n.id === item.id ? { ...n, is_read: true } : n));
  }

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      refreshUser(data.session?.user ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      refreshUser(next?.user ?? null);
    });
    loadMedia();
    loadMessages();
    const channel = supabase.channel("kingdom-chat-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
        const incoming = payload.new as Message;
        setMessages((old) => old.some((m) => m.id === incoming.id) ? old : [...old, incoming].slice(-100));
      }).subscribe();
    return () => { listener.subscription.unsubscribe(); supabase?.removeChannel(channel); };
  }, [loadMedia, loadMessages, refreshUser]);

  useEffect(() => {
    if (!supabase || !user) { setOnlineUsers([]); return; }

    const channel = supabase.channel("kingdom-online-users", {
      config: { presence: { key: user.id } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<string, OnlinePresence[]>;
        const uniqueUsers = new Map<string, OnlinePresence>();
        Object.values(state).flat().forEach((entry) => {
          if (entry.user_id) uniqueUsers.set(entry.user_id, entry);
        });
        setOnlineUsers(Array.from(uniqueUsers.values()));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            user_id: user.id,
            display_name: profile?.display_name || user.email?.split("@")[0] || "کاربر",
          });
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
      setOnlineUsers([]);
    };
  }, [user?.id, user?.email, profile?.display_name]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const visibleMedia = useMemo(() => media.filter((m) => m.media_type === (tab === "movies" ? "video" : "audio")), [media, tab]);

  async function handleAuth(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setNotice("");
    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName || "Member" } } });
        if (error) throw error;
        if (data.session) await supabase.auth.signOut();
        setNotice("درخواست عضویتت برای مدیر ارسال شد. بعد از تأیید مدیر می‌توانی وارد سایت شوی.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const { data: memberProfile, error: profileError } = await supabase.from("profiles").select("approval_status").eq("id", data.user.id).maybeSingle();
        if (profileError) throw profileError;
        if (memberProfile?.approval_status !== "approved") {
          let decisionMessage = memberProfile?.approval_status === "rejected" ? "درخواست عضویتت توسط مدیر تأیید نشده است." : "حسابت هنوز در انتظار تأیید مدیر است.";
          if (memberProfile?.approval_status === "rejected") {
            const { data: latestNotice } = await supabase.from("member_notifications")
              .select("id,body").eq("user_id", data.user.id).eq("is_read", false)
              .order("created_at", { ascending: false }).limit(1).maybeSingle();
            if (latestNotice) {
              decisionMessage = latestNotice.body;
              await supabase.from("member_notifications").update({ is_read: true }).eq("id", latestNotice.id);
            }
          }
          await supabase.auth.signOut();
          setNotice(decisionMessage);
          setPassword("");
          return;
        }
        setNotice("با موفقیت وارد شدی.");
      }
      setPassword("");
    } catch (err) { setNotice(err instanceof Error ? err.message : "خطا در ورود"); }
    finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase) return;
    if (activeCallId) await leaveVideoCall();
    await supabase.auth.signOut();
    setNotice("از حساب خارج شدی.");
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !user || !message.trim()) return;
    const body = message.trim();
    setMessage("");
    const { error } = await supabase.from("chat_messages").insert({ user_id: user.id, body });
    if (error) setNotice(error.message);
    else await loadMessages();
  }

  async function openDirectChat(peer: OnlinePresence) {
    if (!supabase || !user || peer.user_id === user.id) return;
    setSelectedPeer(peer);
    setDirectConversationId(null);
    setDirectMessages([]);
    setDirectBusy(true);
    try {
      const [userOne, userTwo] = [user.id, peer.user_id].sort();
      let { data: conversation, error } = await supabase
        .from("direct_conversations")
        .select("id")
        .eq("user_one", userOne)
        .eq("user_two", userTwo)
        .maybeSingle();
      if (error) throw error;
      if (!conversation) {
        const created = await supabase
          .from("direct_conversations")
          .insert({ user_one: userOne, user_two: userTwo })
          .select("id")
          .single();
        if (created.error && created.error.code !== "23505") throw created.error;
        if (created.data) conversation = created.data;
        else {
          const retry = await supabase.from("direct_conversations").select("id")
            .eq("user_one", userOne).eq("user_two", userTwo).single();
          if (retry.error) throw retry.error;
          conversation = retry.data;
        }
      }
      setDirectConversationId(conversation.id);
      const { data, error: messagesError } = await supabase
        .from("direct_messages")
        .select("id,conversation_id,sender_id,body,created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: true })
        .limit(100);
      if (messagesError) throw messagesError;
      setDirectMessages((data ?? []) as DirectMessage[]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "باز کردن گفت‌وگوی خصوصی ناموفق بود.");
    } finally {
      setDirectBusy(false);
    }
  }

  async function sendDirectMessage(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !user || !directConversationId || !directDraft.trim()) return;
    const body = directDraft.trim();
    setDirectDraft("");
    const { data, error } = await supabase.from("direct_messages")
      .insert({ conversation_id: directConversationId, sender_id: user.id, body })
      .select("id,conversation_id,sender_id,body,created_at")
      .single();
    if (error) setNotice(error.message);
    else if (data) setDirectMessages((old) => old.some((item) => item.id === data.id) ? old : [...old, data as DirectMessage]);
  }

  useEffect(() => {
    if (!supabase || !directConversationId) return;
    const channel = supabase.channel(`direct-chat:${directConversationId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "direct_messages",
        filter: `conversation_id=eq.${directConversationId}`,
      }, (payload) => {
        const incoming = payload.new as DirectMessage;
        setDirectMessages((old) => old.some((item) => item.id === incoming.id) ? old : [...old, incoming].slice(-100));
      }).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [directConversationId]);

  const loadCallInvites = useCallback(async () => {
    const revision = ++inviteRevision.current;
    if (!supabase || !user) { setCallInvites([]); return; }
    const { data: invitations, error } = await supabase.from("call_participants")
      .select("id,call_session_id,invited_by,status,created_at")
      .eq("user_id", user.id).eq("status", "invited").gte("created_at", new Date(Date.now()-120000).toISOString())
      .order("created_at", { ascending: false }).limit(20);
    if (revision !== inviteRevision.current) return;
    if (error) { setNotice(error.message); return; }
    if (!invitations?.length) { setCallInvites([]); return; }
    const ids = invitations.map((item) => item.call_session_id);
    const { data: sessions, error: sessionsError } = await supabase.from("call_sessions")
      .select("id,call_type,caller_id,status,created_at").in("id", ids);
    if (revision !== inviteRevision.current) return;
    if (sessionsError) { setNotice(sessionsError.message); return; }
    const byId = new Map((sessions ?? []).filter((item) => ["ringing", "accepted"].includes(item.status)).map((item) => [item.id, item]));
    setCallInvites(invitations.flatMap((item) => {
      const call = byId.get(item.call_session_id);
      return call ? [{ ...item, call_type: call.call_type as "direct" | "group", caller_id: call.caller_id, created_at: item.created_at }] : [];
    }) as CallInvite[]);
  }, [user?.id]);

  useEffect(() => {
    if (!supabase || !user) { setCallInvites([]); return; }
    void loadCallInvites();
    const channel = supabase.channel("video-call-invites:" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_participants", filter: `user_id=eq.${user.id}` }, (payload) => {
        const item = payload.new as Omit<CallInvite,"caller_id"|"call_type"> & {user_id:string};
        if (item.user_id !== user.id || item.status !== "invited" || Date.now()-Date.parse(item.created_at)>=120000) return;
        setCallInvites(old => old.some(i=>i.id===item.id) ? old :
          [{...item, caller_id:item.invited_by, call_type:"pending"}, ...old]);
        void loadCallInvites();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "call_participants", filter: `user_id=eq.${user.id}` }, ({new: item}) => {
        if (item.status !== "invited") setCallInvites(old=>old.filter(i=>i.id!==item.id));
        void loadCallInvites();
      }).subscribe();
    let refreshing = false;
    const refresh = () => {
      if (!document.hidden && !refreshing) {
        refreshing=true;
        void loadCallInvites().finally(()=>{refreshing=false;});
      }
    };
    const timer = window.setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online",refresh);
    return () => {
      ++inviteRevision.current;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online",refresh);
      void supabase?.removeChannel(channel);
    };
  }, [user?.id, loadCallInvites]);

  const incomingCall = user && !activeCallId ? callInvites.find(i=>!silenced.includes(i.id)) : undefined;
  const ringId = incomingCall?.id;
  const ringTime = incomingCall?.created_at;
  useEffect(()=>{
    if (!ringId || !ringTime) return;
    setAnswerError("");
    const dialog = inviteDialog.current;
    dialog?.showModal();
    document.getElementById("kf-caller")?.focus({preventScroll:true});
    const oldTitle = document.title;
    document.title = "تماس تصویری ورودی • KINGDOMFREEDOM";
    playNotificationSound();
    const bell = window.setInterval(playNotificationSound, 3000);
    const stop = window.setTimeout(()=>clearInterval(bell), 24000);
    const expiry = window.setTimeout(()=>setCallInvites(old=>old.filter(i=>i.id!==ringId)),
      Math.max(0, Date.parse(ringTime)+120000-Date.now()));
    let notification: Notification | undefined;
    try {
      if (document.hidden && "Notification" in window && Notification.permission==="granted") {
        notification = new Notification("تماس تصویری ورودی", {body:"برای پاسخ به KINGDOMFREEDOM برگرد.", tag:ringId});
        notification.onclick=()=>window.focus();
      }
    } catch {}
    return ()=>{
      dialog?.close();
      clearInterval(bell);
      clearTimeout(stop);
      clearTimeout(expiry);
      notification?.close();
      document.title = oldTitle;
    };
  },[ringId,ringTime,playNotificationSound]);

  function silenceCall(id:string) {
    setSilenced(old=>[id,...old.slice(0,19)]);
  }

  useEffect(() => {
    if (!activeCallId || !user || !supabase) return;
    const db = supabase;
    const id = activeCallId;
    let stopped = false;
    let timer: number;
    async function check() {
      const { data: room, error } = await db.from("call_sessions")
        .select("status,caller_id,created_at").eq("id", id).maybeSingle();
      if (stopped || error) return;
      let message = "";
      if (!room || !["ringing", "accepted"].includes(room.status)) message = "تماس پایان یافت.";
      else if (room.caller_id === user!.id) {
        const { data } = await db.from("call_participants").select("status")
          .eq("call_session_id", id).neq("user_id", room.caller_id);
        if (stopped || !data?.length || data.some(p => p.status === "accepted")) return;
        if (!data.some(p => p.status === "invited"))
          message = data.some(p => p.status === "left") ? "تماس پایان یافت." : "دعوت تماس رد شد.";
        else if (Date.now() - Date.parse(room.created_at) >= 120000) message = "کسی پاسخ نداد.";
        if (message) await db.from("call_sessions").update({status:"ended"}).eq("id",id);
      }
      if (!stopped && message) {
        setActiveCallId(null);
        setNotice(message);
        void db.from("call_participants").update({status:"left"}).eq("call_session_id",id).eq("user_id",user!.id).then(() => {});
      }
    }
    const tick = async () => {
      try { await check(); } finally { if (!stopped) timer = window.setTimeout(tick, 4000); }
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [activeCallId, user?.id]);

  useEffect(() => { setActiveCallId(null); setSelectedCallUsers([]); }, [user?.id]);

  async function startVideoCall() {
    if (!supabase || !user || !session?.access_token) {
      setNotice("برای تماس تصویری ابتدا وارد حساب کاربری شو.");
      return;
    }
    const invitees = onlineUsers.filter((person) => selectedCallUsers.includes(person.user_id) && person.user_id !== user.id);
    if (!invitees.length) {
      setNotice("حداقل یک عضو آنلاین را برای تماس انتخاب کن.");
      return;
    }
    setCallBusy(true);
    try {
      const callType = invitees.length === 1 ? "direct" : "group";
      const { data: created, error: createError } = await supabase.from("call_sessions").insert({
        caller_id: user.id,
        callee_id: invitees.length === 1 ? invitees[0].user_id : null,
        status: "ringing",
        room_name: "kf-" + crypto.randomUUID(),
        call_type: callType,
      }).select("id").single();
      if (createError) throw createError;
      const participants = [
        { call_session_id: created.id, user_id: user.id, invited_by: user.id, status: "accepted" },
        ...invitees.map((person) => ({ call_session_id: created.id, user_id: person.user_id, invited_by: user.id, status: "invited" })),
      ];
      const { error: inviteError } = await supabase.from("call_participants").insert(participants);
      if (inviteError) {
        await supabase.from("call_sessions").delete().eq("id", created.id);
        throw inviteError;
      }
      setSelectedCallUsers([]);
      setActiveCallId(created.id);
      setNotice(callType === "direct" ? "تماس دونفره ایجاد شد؛ منتظر پاسخ عضو بمان." : "اتاق تماس گروهی ایجاد شد و دعوت‌نامه‌ها ارسال شدند.");
    } catch (error) {
      const errorMessage = error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : error instanceof Error ? error.message : "ساخت تماس تصویری ناموفق بود.";
      setNotice(errorMessage);
    } finally {
      setCallBusy(false);
    }
  }

  async function respond(invite:CallInvite, accept:boolean) {
    if (!supabase || !user || answering) return;
    setAnswering(true);
    setAnswerError("");
    try {
      if (Date.now()-Date.parse(invite.created_at)>=120000) {
        setNotice("مهلت این دعوت تمام شده است.");
        return;
      }
      const {data,error}=await supabase.from("call_participants")
        .update({status:accept?"accepted":"declined"}).eq("status","invited")
        .eq("id",invite.id).eq("user_id",user.id).select("id");
      if(error) throw error;
      ++inviteRevision.current;
      setCallInvites(old=>old.filter(i=>i.id!==invite.id));
      if (!data?.length) {setNotice("این دعوت دیگر فعال نیست.");return;}
      if (accept) {
        setTab("calls");
        setActiveCallId(invite.call_session_id);
        setNotice("در حال ورود به تماس…");
      } else setNotice("دعوت تماس رد شد.");
    } catch {
      const message="پاسخ ثبت نشد. دوباره تلاش کن.";
      setAnswerError(message);
      setNotice(message);
    } finally {
      setAnswering(false);
      void loadCallInvites();
    }
  }

  async function leaveVideoCall() {
    if (!supabase || !user || !activeCallId) { setActiveCallId(null); return; }
    const callId = activeCallId;
    setActiveCallId(null);
    setNotice("از تماس خارج شدی.");
    await supabase.from("call_participants").update({ status: "left" })
      .eq("call_session_id", callId).eq("user_id", user.id);
    await supabase.from("call_sessions").update({ status: "ended" })
      .eq("id", callId).eq("caller_id", user.id);
    await loadCallInvites();
  }

  async function uploadMedia(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !user || !selectedFile || !uploadTitle.trim()) return;
    setBusy(true); setNotice("");
    try {
      const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: storageError } = await supabase.storage.from("kingdom-media").upload(path, selectedFile, { contentType: selectedFile.type, upsert: false });
      if (storageError) throw storageError;
      const { error: rowError } = await supabase.from("media").insert({
        owner_id: user.id, title: uploadTitle.trim(), description: uploadDescription.trim() || null,
        media_type: uploadType, storage_path: path, mime_type: selectedFile.type, file_size_bytes: selectedFile.size
      });
      if (rowError) {
        await supabase.storage.from("kingdom-media").remove([path]);
        throw rowError;
      }
      setNotice("فایل با موفقیت ارسال شد و پس از تأیید مدیر منتشر می‌شود.");
      setSelectedFile(null); setUploadTitle(""); setUploadDescription("");
      await loadMedia();
    } catch (err) { setNotice(err instanceof Error ? err.message : "آپلود ناموفق بود"); }
    finally { setBusy(false); }
  }

  async function reviewMembership(item: MembershipRequest, status: "approved" | "rejected") {
    if (!supabase || !isAdmin) return;
    const { error: profileError } = await supabase.from("profiles").update({ approval_status: status }).eq("id", item.id);
    if (profileError) { setNotice(profileError.message); return; }
    const { error } = await supabase.from("membership_requests").update({ status, reviewed_at: new Date().toISOString() }).eq("id", item.id);
    if (error) { setNotice(error.message); return; }
    const approved = status === "approved";
    const { error: notificationError } = await supabase.from("member_notifications").insert({
      user_id: item.id,
      title: approved ? "عضویت شما تأیید شد" : "نتیجه درخواست عضویت",
      body: approved
        ? "خبر خوب! مدیر عضویت شما در KINGDOMFREEDOM را تأیید کرد. اکنون می‌توانید وارد سایت شوید."
        : "درخواست عضویت شما در KINGDOMFREEDOM توسط مدیر رد شد. برای اطلاعات بیشتر با مدیر سایت تماس بگیرید.",
      notification_type: approved ? "membership_approved" : "membership_rejected",
    });
    setNotice(notificationError
      ? (approved ? "عضویت تأیید شد، اما ارسال اعلان ناموفق بود: " : "درخواست رد شد، اما ارسال اعلان ناموفق بود: ") + notificationError.message
      : approved ? "عضویت تأیید شد و اعلان برای کاربر ثبت شد." : "درخواست رد شد و اعلان برای کاربر ثبت شد.");
    await loadPendingMembers();
  }

  async function reviewMedia(item: Media, status: "approved" | "rejected") {
    if (!supabase || !isAdmin) return;
    const { error } = await supabase.from("media").update({ review_status: status }).eq("id", item.id);
    if (error) setNotice(error.message);
    else { setNotice(status === "approved" ? "محتوا منتشر شد." : "محتوا رد شد."); await loadMedia(); }
  }

  if (!supabase) return <main className="setup">تنظیمات اتصال Supabase پیدا نشد. فایل .env.local را بررسی کن.</main>;

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="crown">♛</span><span>KINGDOM<span className="gold">FREEDOM</span><small>سلطنت آزادی</small></span></a>
        <nav className="nav"><a className="nav-link" href="/front-war">FRONT WAR WW2</a><a className="nav-link" href="/world-command">WORLD COMMAND</a>
          <button className={tab === "music" ? "active" : ""} onClick={() => setTab("music")}>موسیقی</button>
          <button className={tab === "movies" ? "active" : ""} onClick={() => setTab("movies")}>فیلم و ویدیو</button>
          <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>گفت‌وگو</button>
          {user && <button className={tab === "calls" ? "active" : ""} onClick={() => { setTab("calls"); requestAnimationFrame(() => document.querySelector(".calls-panel")?.scrollIntoView({block:"start"})); }}>تماس تصویری</button>}
          {user && <button className={tab === "upload" ? "active" : ""} onClick={() => setTab("upload")}>آپلود</button>}
          {isAdmin && <button className={tab === "admin" ? "active" : ""} onClick={() => setTab("admin")}>مدیریت</button>}
        </nav>
        <div className="account">
          {user ? <><span className="user-label">{profile?.display_name || user.email}</span><button className="outline small" onClick={enableBrowserNotifications}>فعال‌سازی اعلان</button><button className="outline small" onClick={signOut}>خروج</button></> : <button className="gold-button small" onClick={() => document.getElementById("auth")?.scrollIntoView({ behavior: "smooth" })}>ورود / عضویت</button>}
        </div>
      </header>

      {incomingCall && <dialog ref={inviteDialog} className="kf-ring" dir="rtl" role="alertdialog"
        aria-labelledby="kf-caller" aria-describedby="kf-ring-type"
        onCancel={e=>{e.preventDefault();silenceCall(incomingCall.id);}}>
        <div className="kf-ring-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4z"/>
          </svg>
        </div>
        <p id="kf-ring-type">{incomingCall.call_type==="group"?"تماس تصویری گروهی":"تماس تصویری ورودی"}</p>
        <h2 tabIndex={-1} id="kf-caller"><bdi>{onlineUsers.find(p=>p.user_id===incomingCall.caller_id)?.display_name || "عضو KINGDOMFREEDOM"}</bdi></h2>
        <div className="kf-prejoin">
          <label><input type="checkbox" checked={camera} onChange={e=>setCamera(e.target.checked)}/> دوربین</label>
          <label><input type="checkbox" checked={mic} onChange={e=>setMic(e.target.checked)}/> میکروفون</label>
        </div>
        <small>در اتصال مستقیم ممکن است طرف مقابل نشانی IP شما را ببیند.</small>
        {answerError && <p role="alert">{answerError}</p>}
        <div className="kf-ring-actions">
          <button disabled={answering} onClick={()=>void respond(incomingCall,true)}>پاسخ</button>
          <button disabled={answering} onClick={()=>void respond(incomingCall,false)}>رد تماس</button>
        </div>
        <button className="kf-quiet" disabled={answering} onClick={()=>silenceCall(incomingCall.id)}>بی‌صدا و کوچک کردن</button>
      </dialog>}
      {user && !activeCallId && !incomingCall && callInvites[0] && <button className="kf-incoming"
        onClick={()=>setSilenced(old=>old.filter(id=>id!==callInvites[0].id))}>تماس ورودی • نمایش دوباره</button>}
      {user && activeCallId && session && <div className="kf-overlay">
        <LiveKitCallRoom key={activeCallId} callId={activeCallId} accessToken={session.access_token}
          audio={mic} video={camera} onLeave={() => void leaveVideoCall()} />
      </div>}
      {user && liveAlert && <section className="live-alert" role="alert" aria-live="assertive">
        <div><b>{liveAlert.kind === "direct" ? "پیام خصوصی جدید" : "پیام جدید در گفت‌وگوی عمومی"}</b><p>{liveAlert.senderName}: {liveAlert.body}</p></div>
        <div className="live-alert-actions">
          <button onClick={() => {
            if (liveAlert.kind === "direct") {
              const peer = onlineUsers.find((person) => person.user_id === liveAlert.senderId) || { user_id: liveAlert.senderId, display_name: liveAlert.senderName };
              void openDirectChat(peer);
            } else setTab("chat");
            setLiveAlert(null);
          }}>{liveAlert.kind === "direct" ? "باز کردن پیام" : "رفتن به گفت‌وگو"}</button>
          <button aria-label="بستن اعلان" onClick={() => setLiveAlert(null)}>×</button>
        </div>
      </section>}
      <section className="hero">
        <div className="hero-glow" />
        <div className="hero-copy">
          <p className="eyebrow">A WORLD WITHOUT BORDERS</p>
          <h1>آزادی را <span>زندگی کن.</span></h1>
          <p className="hero-text">خانه‌ای جهانی برای موسیقی، فیلم و ارتباط انسان‌ها؛ جایی برای کشف، شنیدن و به اشتراک گذاشتن.</p>
          <div className="hero-actions"><button className="gold-button" onClick={() => setTab("music")}>کشف آثار <span>←</span></button><button className="outline" onClick={() => setTab("chat")}>ورود به گفت‌وگو</button>{user && <button className="outline" onClick={() => { setTab("calls"); requestAnimationFrame(() => document.querySelector(".calls-panel")?.scrollIntoView({block:"start"})); }}>تماس تصویری ✦</button>}</div>
        </div>
        <div className="hero-mark"><div className="ring ring-one" /><div className="ring ring-two" /><div className="mark-crown">♛</div><div className="mark-text">KINGDOM<br/><b>FREEDOM</b></div></div>
        <div className="hero-bottom"><span>01 / DISCOVER</span><span>موسیقی · تصویر · جامعه</span></div>
      </section>

      <section className="content-grid">
        <div className="main-column">
          {tab === "music" || tab === "movies" ? <>
            <div className="section-heading"><div><p className="eyebrow">THE COLLECTION</p><h2>{tab === "music" ? "آوای آزادی" : "قاب آزادی"}</h2></div><span className="muted">{visibleMedia.length} اثر</span></div>
            {visibleMedia.length === 0 ? <div className="empty"><span className="empty-icon">✧</span><h3>هنوز اثری منتشر نشده</h3><p>اولین کسی باش که اثری به این مجموعه اضافه می‌کند.</p>{user && <button className="gold-button" onClick={() => setTab("upload")}>آپلود اثر</button>}</div> :
              <div className="media-grid">{visibleMedia.map((item) => <article className="media-card" key={item.id}>
                <div className="media-art">{item.signedUrl && item.media_type === "video" ? <video src={item.signedUrl} controls preload="metadata" /> : item.signedUrl && item.media_type === "audio" ? <div className="audio-art"><span>♫</span><audio src={item.signedUrl} controls preload="metadata" /></div> : <span>✧</span>}</div>
                <div className="media-info"><div><h3>{item.title}</h3><p>{item.description || (item.media_type === "audio" ? "موسیقی" : "ویدیو")}</p></div>{item.review_status === "pending" && <span className="pending">در انتظار تأیید</span>}</div>
              </article>)}</div>}
          </> : null}

          {tab === "calls" && user && <section className="form-panel calls-panel">
            <p className="eyebrow">LIVE VIDEO · LIVEKIT</p>
            <h2>تماس تصویری KINGDOMFREEDOM</h2>
            <p className="muted">تماس دونفره و گروهی با تصویر و صدا، انتخاب دوربین و میکروفون، اشتراک‌گذاری صفحه و اتصال مجدد خودکار.</p>
            <div className="kf-devices">
              <label><input type="checkbox" checked={camera} onChange={e => setCamera(e.target.checked)} /> دوربین هنگام ورود</label>
              <label><input type="checkbox" checked={mic} onChange={e => setMic(e.target.checked)} /> میکروفون هنگام ورود</label>
            </div>
            <p className="muted">دعوت تا دو دقیقه معتبر است. اگر سرور تماس در دسترس نباشد، اتصال مستقیم امتحان می‌شود و ممکن است نشانی IP شما برای طرف مقابل قابل مشاهده باشد. می‌توانی بدون دوربین یا میکروفون هم وارد شوی.</p>
            {!activeCallId && <>
              <div className="call-section">
                <h3>دعوت‌های دریافتی {callInvites.length ? `(${callInvites.length})` : ""}</h3>
                {callInvites.length ? callInvites.map((invite) => {
                  const caller = onlineUsers.find((person) => person.user_id === invite.caller_id);
                  return <div className="call-invite-row" key={invite.id}>
                    <div><b>{invite.call_type === "group" ? "دعوت به تماس گروهی" : "تماس تصویری دونفره"}</b><small>{caller?.display_name || "عضو KINGDOMFREEDOM"}</small></div>
                    <div className="admin-actions"><button className="approve" onClick={() => void respond(invite,true)}>پیوستن</button><button className="reject" onClick={() => void respond(invite,false)}>رد دعوت</button></div>
                  </div>;
                }) : <p className="muted">دعوت تماس جدیدی نداری.</p>}
              </div>
              <div className="call-section">
                <h3>شروع تماس جدید</h3>
                <p className="muted">یک نفر را برای تماس دونفره یا چند نفر را برای تماس گروهی انتخاب کن.</p>
                <div className="call-online-list">
                  {onlineUsers.filter((person) => person.user_id !== user.id).map((person) => <label className="call-invitee" key={person.user_id}>
                    <input type="checkbox" checked={selectedCallUsers.includes(person.user_id)} onChange={(event) => setSelectedCallUsers((old) => event.target.checked ? [...old, person.user_id] : old.filter((id) => id !== person.user_id))} />
                    <span className="online-dot" /><span>{person.display_name}</span>
                  </label>)}
                  {onlineUsers.filter((person) => person.user_id !== user.id).length === 0 && <p className="muted">در حال حاضر عضو دیگری آنلاین نیست. اعضا باید وارد سایت باشند.</p>}
                </div>
                <button className="gold-button" onClick={() => void startVideoCall()} disabled={callBusy || selectedCallUsers.length === 0}>
                  {callBusy ? "در حال ساخت تماس..." : selectedCallUsers.length > 1 ? `شروع تماس گروهی با ${selectedCallUsers.length} نفر` : "شروع تماس تصویری"}
                </button>
              </div>
            </>}
          </section>}

          {tab === "chat" && <section className="chat-panel"><div className="section-heading"><div><p className="eyebrow">THE COMMUNITY</p><h2>گفت‌وگوی آزاد</h2></div><span className="live"><i /> LIVE</span></div><div className="messages">{messages.map((m) => <div className={`message ${m.user_id === user?.id ? "mine" : ""}`} key={m.id}><span className="avatar">{m.user_id === user?.id ? "ش" : "♙"}</span><div className="bubble"><p>{m.body}</p><time>{new Date(m.created_at).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}</time></div></div>)}<div ref={chatEnd} /></div>
            {user ? <form className="chat-form" onSubmit={sendMessage}><input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="پیامت را بنویس..." maxLength={2000}/><button className="gold-button" disabled={!message.trim()}>ارسال</button></form> : <p className="login-hint">برای ارسال پیام، ابتدا وارد حساب کاربری شو.</p>}
          </section>}

          {tab === "upload" && <section className="form-panel"><p className="eyebrow">SHARE YOUR WORK</p><h2>اثرت را به اشتراک بگذار</h2><p className="muted">آثار پس از بررسی مدیر در سایت عمومی نمایش داده می‌شوند.</p><form onSubmit={uploadMedia} className="stack-form">
            <label>نوع محتوا<select value={uploadType} onChange={(e) => setUploadType(e.target.value as "audio" | "video")}><option value="audio">موسیقی / فایل صوتی</option><option value="video">فیلم / ویدیو</option></select></label>
            <label>عنوان اثر<input value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} required maxLength={160} placeholder="عنوان اثر"/></label>
            <label>توضیحات<textarea value={uploadDescription} onChange={(e) => setUploadDescription(e.target.value)} rows={3} placeholder="درباره این اثر..."/></label>
            <label className="file-pick">انتخاب فایل<input type="file" accept={uploadType === "audio" ? "audio/*" : "video/mp4,video/webm,video/quicktime"} onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)} required/><span>{selectedFile ? selectedFile.name : "برای انتخاب فایل کلیک کن"}</span></label>
            <button className="gold-button" disabled={busy || !selectedFile}>{busy ? "در حال ارسال..." : "ارسال برای بررسی"}</button>
          </form></section>}

          {tab === "admin" && isAdmin && <section className="form-panel"><p className="eyebrow">CONTROL ROOM</p><h2>پنل مدیریت</h2><p className="muted">درخواست عضویت و محتوای ارسال‌شده را بررسی کن.</p><h3 className="admin-subheading">درخواست‌های عضویت ({pendingMembers.length})</h3><div className="admin-list">{pendingMembers.map(item => <div className="admin-item" key={item.id}><div><b>{item.display_name}</b><small>{item.email} · {new Date(item.created_at).toLocaleDateString("fa-IR")}</small></div><div className="admin-actions"><button className="approve" onClick={() => void reviewMembership(item,"approved")}>تأیید عضویت</button><button className="reject" onClick={() => void reviewMembership(item,"rejected")}>رد</button></div></div>)}{pendingMembers.length === 0 && <p className="muted">درخواست عضویت جدیدی وجود ندارد.</p>}</div><h3 className="admin-subheading">بررسی محتوا</h3><div className="admin-list">{media.filter(m => m.review_status === "pending").map(item => <div className="admin-item" key={item.id}><div><b>{item.title}</b><small>{item.media_type === "audio" ? "صوتی" : "ویدیویی"} · {item.owner_id.slice(0,8)}</small></div><div className="admin-actions"><button className="approve" onClick={() => reviewMedia(item,"approved")}>تأیید</button><button className="reject" onClick={() => reviewMedia(item,"rejected")}>رد</button></div></div>)}{media.every(m => m.review_status !== "pending") && <p className="muted">موردی برای بررسی وجود ندارد.</p>}</div></section>}
        </div>

        <aside className="side-column">
          <section className="auth-card" id="auth">
            <div className="auth-emblem">♛</div>
            <p className="eyebrow">YOUR KINGDOM AWAITS</p>
            <h2>{user ? "خوش آمدی" : authMode === "signin" ? "به جمع ما بپیوند" : "ساخت حساب کاربری"}</h2>
            {user ? <><p className="muted">{profile?.display_name || user.email}</p><button className="outline full" onClick={signOut}>خروج از حساب</button></> :
              <form className="stack-form" onSubmit={handleAuth}>
                {authMode === "signup" && <label>نام نمایشی<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="نام شما" maxLength={60}/></label>}
                <label>ایمیل<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="name@example.com"/></label>
                <label>رمز عبور<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="حداقل ۸ کاراکتر"/></label>
                <button className="gold-button full" disabled={busy}>{busy ? "لطفاً صبر کن..." : authMode === "signin" ? "ورود به حساب" : "ایجاد حساب"}</button>
                <button type="button" className="switch-auth" onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}>{authMode === "signin" ? "حساب نداری؟ عضویت" : "قبلاً عضو شدی؟ ورود"}</button>
              </form>}
          </section>
          {user && notifications.length > 0 && <section className="notifications-card">
            <div className="notifications-heading"><div><p className="eyebrow">YOUR UPDATES</p><h3>اعلان‌ها</h3></div><span>{notifications.filter((n) => !n.is_read).length.toLocaleString("fa-IR")} خوانده‌نشده</span></div>
            <div className="notifications-list">{notifications.map((item) => <article className={`notification-item ${item.is_read ? "read" : "unread"}`} key={item.id}>
              <div><b>{item.title}</b><p>{item.body}</p><time>{new Date(item.created_at).toLocaleDateString("fa-IR")}</time></div>
              {!item.is_read && <button type="button" onClick={() => void markNotificationRead(item)}>خواندم</button>}
            </article>)}</div>
          </section>}
          {user && <section className="online-card">
            <div className="online-card-head"><div><p className="eyebrow">COMMUNITY</p><h3>افراد آنلاین</h3></div><span className="online-count">{onlineUsers.length.toLocaleString("fa-IR")}</span></div>
            {onlineUsers.length ? <div className="online-list">{onlineUsers.map((person) => <button type="button" className={`online-person online-person-button ${selectedPeer?.user_id === person.user_id ? "selected" : ""}`} key={person.user_id} onClick={() => void openDirectChat(person)} disabled={person.user_id === user.id}><span className="online-dot" /><span>{person.display_name || "کاربر"}</span>{person.user_id === user.id ? <small>شما</small> : <small>گفت‌وگو</small>}</button>)}</div> : <p className="muted">در حال دریافت وضعیت کاربران...</p>}
          </section>}
          {user && selectedPeer && <section className="direct-chat-card">
            <div className="direct-chat-head"><div><p className="eyebrow">PRIVATE MESSAGE</p><h3>{selectedPeer.display_name}</h3></div><button type="button" className="direct-close" onClick={() => { setSelectedPeer(null); setDirectConversationId(null); setDirectMessages([]); }}>×</button></div>
            <div className="direct-messages">
              {directBusy ? <p className="muted">در حال باز کردن گفت‌وگو...</p> : directMessages.length ? directMessages.map((item) => <div className={`direct-message ${item.sender_id === user.id ? "mine" : ""}`} key={item.id}><p>{item.body}</p><time>{new Date(item.created_at).toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit"})}</time></div>) : <p className="muted">اولین پیام را ارسال کن.</p>}
            </div>
            <form className="direct-chat-form" onSubmit={sendDirectMessage}><input value={directDraft} onChange={(e) => setDirectDraft(e.target.value)} placeholder="پیام خصوصی..." maxLength={2000} disabled={directBusy || !directConversationId}/><button className="gold-button" disabled={directBusy || !directConversationId || !directDraft.trim()}>ارسال</button></form>
          </section>}
          <section className="quote-card"><span>“</span><p>آزادی، صدای روحی است که مرز نمی‌شناسد.</p><small>— KINGDOMFREEDOM</small></section>
          <section className="stats-card"><div><b>{media.filter(m => m.review_status === "approved").length.toLocaleString("fa-IR")}</b><span>آثار منتشرشده</span></div><div><b>{messages.length.toLocaleString("fa-IR")}</b><span>پیام‌های گفت‌وگو</span></div></section>
        </aside>
      </section>

      
      {notice && <div className="toast" role="status"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
      <footer><a className="brand footer-brand" href="#"><span className="crown">♛</span><span>KINGDOM<span className="gold">FREEDOM</span></span></a><span>© {new Date().getFullYear()} KINGDOMFREEDOM — ساخته‌شده برای آزادی</span><span>FA / EN</span></footer>
    </main>
  );
}

