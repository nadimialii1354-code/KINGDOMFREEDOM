(() => {
  const $ = (id) => document.getElementById(id);
  const library = $("library");
  const statusBox = $("statusMessage");
  let client = null;
  let channel = null;
  let media = [];
  let filter = "all";

  const configured = window.KF_SUPABASE_URL && window.KF_SUPABASE_ANON_KEY &&
    !window.KF_SUPABASE_URL.includes("YOUR_") &&
    !window.KF_SUPABASE_ANON_KEY.includes("YOUR_");

  function message(text, success = false) {
    statusBox.textContent = text;
    statusBox.hidden = false;
    statusBox.classList.toggle("success", success);
  }
  function count(n) { return Number(n || 0).toLocaleString("fa-IR"); }
  function setOnline(n) { $("onlineCount").textContent = count(n); }

  function showEmpty(title, description) {
    library.innerHTML = "";
    const box = document.createElement("div");
    box.className = "empty-state";
    const icon = document.createElement("div"); icon.textContent = "✦";
    const heading = document.createElement("h3"); heading.textContent = title;
    const paragraph = document.createElement("p"); paragraph.textContent = description;
    box.append(icon, heading, paragraph); library.appendChild(box);
  }

  async function init() {
    if (!configured || !window.supabase) {
      setOnline("—");
      showEmpty("اتصال فضای ابری هنوز تنظیم نشده", "مدیر سایت باید اطلاعات Supabase را در config.js قرار دهد.");
      message("برای فعال شدن آپلود عمومی، گالری مشترک و شمارنده آنلاین، مراحل فایل README را انجام دهید.");
      return;
    }
    client = window.supabase.createClient(window.KF_SUPABASE_URL, window.KF_SUPABASE_ANON_KEY);
    startPresence();
    await loadMedia();
  }

  function startPresence() {
    // Each open tab/browser session is counted as one active visitor.
    const key = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
    channel = client.channel("kingdomfreedom-visitors", { config: { presence: { key } } });
    channel.on("presence", { event: "sync" }, () => {
      setOnline(Object.keys(channel.presenceState()).length);
    });
    channel.subscribe(async (state) => {
      if (state === "SUBSCRIBED") await channel.track({ online_at: new Date().toISOString() });
    });
    window.addEventListener("pagehide", () => {
      if (channel) client.removeChannel(channel);
    }, { once: true });
  }

  async function loadMedia() {
    const { data, error } = await client.from("media").select("id,title,media_type,file_url,created_at").order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      showEmpty("دریافت فایل‌ها ناموفق بود", [error.message, error.code ? "کد: " + error.code : "", error.details || "", error.hint || ""].filter(Boolean).join(" | "));
      return;
    }
    media = (data || []).map(row => ({ id: row.id, name: row.title, kind: row.media_type, public_url: row.file_url, created_at: row.created_at }));
    render();
  }

  async function uploadFiles(files, expectedKind) {
    if (!client) { message("اتصال فضای ابری تنظیم نشده است."); return; }
    for (const file of Array.from(files)) {
      const kind = file.type.startsWith("audio/") ? "audio" : file.type.startsWith("image/") ? "image" : null;
      if (!kind || kind !== expectedKind) { message("نوع یکی از فایل‌ها پشتیبانی نمی‌شود."); continue; }
      if (file.size > 20 * 1024 * 1024) { message("حجم هر فایل باید کمتر از ۲۰ مگابایت باشد."); continue; }
      const ext = (file.name.split(".").pop() || "bin").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
      const path = crypto.randomUUID() + (ext ? "." + ext : "");
      const { error: storageError } = await client.storage.from("kingdom-media").upload(path, file, {
        cacheControl: "3600", upsert: false, contentType: file.type
      });
      if (storageError) { console.error(storageError); message("آپلود فایل انجام نشد: " + storageError.message); continue; }
      const { data: urlData } = client.storage.from("kingdom-media").getPublicUrl(path);
      const { data, error } = await client.from("media").insert({
        title: file.name, media_type: kind, file_path: path, file_url: urlData.publicUrl
      }).select("id,title,media_type,file_url,created_at").single();
      if (error) {
        console.error(error);
        message("فایل در فضای ابری ذخیره شد اما ثبت آن در گالری ناموفق بود.");
        continue;
      }
      media.unshift({ id: data.id, name: data.title, kind: data.media_type, public_url: data.file_url, created_at: data.created_at });
      message("فایل با موفقیت به مجموعه عمومی اضافه شد.", true);
      render();
    }
  }

  function render() {
    $("musicCount").textContent = count(media.filter(x => x.kind === "audio").length);
    $("imageCount").textContent = count(media.filter(x => x.kind === "image").length);
    library.innerHTML = "";
    const shown = media.filter(item => filter === "all" || item.kind === filter);
    if (!shown.length) {
      showEmpty("هنوز فایلی بارگذاری نشده", "اولین آهنگ یا عکست را اضافه کن تا مجموعه شکل بگیرد.");
      return;
    }
    shown.forEach(item => {
      const card = document.createElement("article"); card.className = "media-card";
      if (item.kind === "image") {
        const img = document.createElement("img"); img.src = item.public_url; img.alt = item.name; img.loading = "lazy"; card.appendChild(img);
      }
      const info = document.createElement("div"); info.className = "media-info";
      const name = document.createElement("div"); name.className = "media-title"; name.textContent = item.name; info.appendChild(name);
      if (item.kind === "audio") {
        const audio = document.createElement("audio"); audio.controls = true; audio.preload = "none"; audio.src = item.public_url; info.appendChild(audio);
      }
      const meta = document.createElement("div"); meta.className = "media-meta";
      const kind = document.createElement("span"); kind.textContent = item.kind === "audio" ? "♫ موسیقی" : "▧ تصویر";
      const date = document.createElement("span"); date.textContent = item.created_at ? new Date(item.created_at).toLocaleDateString("fa-IR") : "";
      meta.append(kind, date); info.appendChild(meta); card.appendChild(info); library.appendChild(card);
    });
  }

  $("musicInput").addEventListener("change", e => { uploadFiles(e.target.files, "audio"); e.target.value = ""; });
  $("imageInput").addEventListener("change", e => { uploadFiles(e.target.files, "image"); e.target.value = ""; });
  const drop = $("dropzone");
  ["dragenter", "dragover"].forEach(type => drop.addEventListener(type, e => { e.preventDefault(); drop.classList.add("dragover"); }));
  ["dragleave", "drop"].forEach(type => drop.addEventListener(type, e => { e.preventDefault(); drop.classList.remove("dragover"); }));
  drop.addEventListener("drop", e => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    files.forEach(file => uploadFiles([file], file.type.startsWith("audio/") ? "audio" : "image"));
  });
  document.querySelectorAll(".filter").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(x => x.classList.remove("active"));
    button.classList.add("active"); filter = button.dataset.filter; render();
  }));
  init();
})();