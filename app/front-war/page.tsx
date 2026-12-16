import "./front-war.css";

const factions = [
  { flag: "usa", name: "ایالات متحده آمریکا", role: "تحرک و پشتیبانی", description: "تمرکز بر نیروهای مکانیزه، تدارکات منعطف و پشتیبانی آتش برای پیشروی در میدان نبرد." },
  { flag: "uk", name: "بریتانیا", role: "دفاع و هماهنگی", description: "ترکیبی از مواضع دفاعی، توپخانه و یگان‌های زرهی برای کنترل هوشمندانه خطوط نبرد." },
  { flag: "ussr", name: "اتحاد جماهیر شوروی", role: "قدرت زمینی", description: "تکیه بر یگان‌های پیاده، پشتیبانی توپخانه‌ای و آرایش‌های زرهی برای فشار مستمر." },
  { flag: "nazi-germany", name: "آلمان نازی", role: "زرهی و تاکتیک", description: "تمرکز بر خودروهای زرهی، آتش دقیق و استفاده تاکتیکی از موقعیت و پوشش زمین." },
];

function FactionFlag({ flag, name }: { flag: string; name: string }) {
  const label = `پرچم تاریخی ${name}`;
  if (flag === "usa") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 120 80" role="img" aria-label={label}>
        <rect width="120" height="80" fill="#fff" />
        {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 12.308} width="120" height="6.154" fill="#b22234" />)}
        <rect width="52" height="43.1" fill="#3c3b6e" />
        {Array.from({ length: 4 }, (_, row) => Array.from({ length: 6 }, (_, col) => <circle key={`${row}-${col}`} cx={5 + col * 8} cy={5 + row * 10} r="1.65" fill="#fff" />))}
      </svg>
    );
  }
  if (flag === "uk") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 120 80" role="img" aria-label={label}>
        <rect width="120" height="80" fill="#012169" />
        <path d="M0 0 L13 0 L120 67 L120 80 L107 80 L0 13 Z M120 0 L107 0 L0 67 L0 80 L13 80 L120 13 Z" fill="#fff" />
        <path d="M0 0 L5 0 L120 72 L120 80 L115 80 L0 8 Z M120 0 L115 0 L0 72 L0 80 L5 80 L120 8 Z" fill="#c8102e" />
        <path d="M48 0 H72 V80 H48 Z M0 28 H120 V52 H0 Z" fill="#fff" />
        <path d="M53 0 H67 V80 H53 Z M0 33 H120 V47 H0 Z" fill="#c8102e" />
      </svg>
    );
  }
  if (flag === "ussr") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 120 80" role="img" aria-label={label}>
        <rect width="120" height="80" fill="#cc171e" />
        <path d="M25 53 C12 43 14 25 30 16 C24 29 27 41 40 46 C48 49 56 45 62 38 L69 44 C58 59 39 63 25 53 Z" fill="#f5d34f" />
        <path d="M34 54 L65 22" stroke="#f5d34f" strokeWidth="6" strokeLinecap="round" />
        <path d="M57 16 L76 16 L76 24 L64 24 L58 30 L52 24 Z" fill="#f5d34f" transform="rotate(-42 64 23)" />
        <path d="M87 9 L92 22 L106 23 L95 32 L98 46 L87 39 L76 46 L79 32 L68 23 L82 22 Z" fill="#f5d34f" />
      </svg>
    );
  }
  if (flag === "nazi-germany") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 120 80" role="img" aria-label={label}>
        <rect width="120" height="80" fill="#d71920" />
        <circle cx="60" cy="40" r="27" fill="#fff" />
        <g fill="none" stroke="#111" strokeWidth="13" strokeLinecap="square" strokeLinejoin="miter">
          <path d="M60 40 L60 14 L82 14" />
          <path d="M60 40 L60 14 L82 14" transform="rotate(90 60 40)" />
          <path d="M60 40 L60 14 L82 14" transform="rotate(180 60 40)" />
          <path d="M60 40 L60 14 L82 14" transform="rotate(270 60 40)" />
        </g>
      </svg>
    );
  }
  return null;
}

export default function FrontWarPage() {
  return (
    <main className="fw-page" dir="rtl">
      <header className="fw-top">
        <a href="/" className="fw-brand">♛ KINGDOMFREEDOM</a>
        <a href="/" className="fw-back">بازگشت به سایت ↗</a>
      </header>
      <section className="fw-hero">
        <div className="fw-hero-image" role="img" aria-label="تانک‌ها و نیروهای پیاده در نبرد نرماندی در جنگ جهانی دوم" />
        <div className="fw-shade" />
        <div className="fw-hero-copy">
          <p className="fw-kicker">KINGDOMFREEDOM PRESENTS · WWII REAL-TIME STRATEGY</p>
          <h1>FRONT WAR <span>WW2</span></h1>
          <h2>جبهه‌ای تازه در جنگ جهانی دوم</h2>
          <p>یک بازی استراتژی هم‌زمان با الهام از سبک تاکتیکی <b>Company of Heroes 2</b>؛ فرماندهی نیروها، طراحی نقشه نبرد و استفاده از ترکیب پیاده‌نظام، زرهی و پشتیبانی در میدان‌های جنگ جهانی دوم.</p>
          <div className="fw-status"><span className="fw-status-dot" /> در حال توسعه <i /> تاریخ انتشار Early Access: <strong>نامشخص</strong></div>
        </div>
        <div className="fw-hero-foot"><span>FRONT WAR WW2</span><span>SECOND WORLD WAR · REAL-TIME STRATEGY</span></div>
      </section>

      <section className="fw-section">
        <div className="fw-section-title"><span>01 / THE CONFLICT</span><h2>درباره بازی</h2></div>
        <div className="fw-about">
          <p>در <b>FRONT WAR WW2</b> وارد نبردهایی الهام‌گرفته از جبهه‌های جنگ جهانی دوم می‌شوید؛ جایی که انتخاب ترکیب نیروها، کنترل مناطق کلیدی و تصمیم‌گیری تاکتیکی می‌تواند روند درگیری را تغییر دهد.</p>
          <p>هدف پروژه، ساخت تجربه‌ای استراتژیک با میدان‌های نبرد پرجزئیات، تجهیزات متنوع و جلوه‌های بصری واقع‌گرایانه با استفاده از <b>Unreal Engine 4</b> است. بازی از نظر سبک و حال‌وهوا از <b>Company of Heroes 2</b> الهام می‌گیرد، اما با هویت و طراحی مستقل توسعه داده می‌شود.</p>
        </div>
      </section>

      <section className="fw-section">
        <div className="fw-section-title"><span>02 / CHOOSE YOUR SIDE</span><h2>فکشن‌های بازی</h2></div>
        <div className="fw-factions">
          {factions.map((f) => <article className="fw-faction" key={f.name}>
            <div className="fw-faction-flag"><FactionFlag flag={f.flag} name={f.name} /></div>
            <div><h3>{f.name}</h3><span>{f.role}</span><p>{f.description}</p></div>
          </article>)}
        </div>
        <p className="fw-note">پرچم‌ها برای نمایش تاریخی فکشن‌ها در بستر جنگ جهانی دوم استفاده شده‌اند. ویژگی‌ها و تفاوت‌های نهایی فکشن‌ها در روند توسعه و بالانس بازی تکمیل خواهند شد.</p>
      </section>

      <section className="fw-section">
        <div className="fw-section-title"><span>03 / DESIGN GOALS</span><h2>ویژگی‌های موردنظر</h2></div>
        <div className="fw-features">
          <article><b>01</b><h3>نبرد استراتژی هم‌زمان</h3><p>فرماندهی نیروها و تصمیم‌گیری تاکتیکی در لحظه.</p></article>
          <article><b>02</b><h3>تنوع یگان‌ها و تجهیزات</h3><p>پیاده‌نظام، خودروهای پشتیبانی، توپخانه و تانک‌های سبک تا سنگین.</p></article>
          <article><b>03</b><h3>میدان نبرد پرجزئیات</h3><p>محیط‌های جنگی، پوشش زمین و جلوه‌های بصری با Unreal Engine 4.</p></article>
          <article><b>04</b><h3>چهار نیروی قابل بازی</h3><p>آمریکا، بریتانیا، شوروی و آلمان با سبک‌های نبرد متمایز.</p></article>
        </div>
      </section>

      <section className="fw-release">
        <p className="fw-kicker">EARLY ACCESS</p>
        <h2>آماده ورود به جبهه باشید</h2>
        <p>تاریخ انتشار نسخه Early Access</p>
        <strong>نامشخص</strong>
        <small>اطلاعات بیشتر هم‌زمان با پیشرفت توسعه منتشر خواهد شد.</small>
      </section>
      <footer className="fw-footer"><span>♛ KINGDOMFREEDOM</span><span>FRONT WAR WW2 · در حال توسعه</span></footer>
    </main>
  );
}
