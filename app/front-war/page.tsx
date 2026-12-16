import "./front-war.css";

const factions = [
  { flag: "🇺🇸", name: "ایالات متحده آمریکا", role: "تحرک و پشتیبانی", description: "تمرکز بر نیروهای مکانیزه، تدارکات منعطف و پشتیبانی آتش برای پیشروی در میدان نبرد." },
  { flag: "🇬🇧", name: "بریتانیا", role: "دفاع و هماهنگی", description: "ترکیبی از مواضع دفاعی، توپخانه و یگان‌های زرهی برای کنترل هوشمندانه خطوط نبرد." },
  { flag: "ussr", name: "اتحاد جماهیر شوروی", role: "قدرت زمینی", description: "تکیه بر یگان‌های پیاده، پشتیبانی توپخانه‌ای و آرایش‌های زرهی برای فشار مستمر." },
  { flag: "nazi-germany", name: "آلمان نازی", role: "زرهی و تاکتیک", description: "تمرکز بر خودروهای زرهی، آتش دقیق و استفاده تاکتیکی از موقعیت و پوشش زمین." },
];

function FactionFlag({ flag, name }: { flag: string; name: string }) {
  if (flag === "ussr") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 90 60" role="img" aria-label={`پرچم تاریخی اتحاد جماهیر شوروی؛ ${name}`} preserveAspectRatio="xMidYMid meet">
        <rect width="90" height="60" fill="#cc171e" />
        <path d="M43 8 L48 8 L48 23 L61 23 L61 28 L48 28 L48 43 L43 43 L43 28 L30 28 L30 23 L43 23 Z" fill="#f5d34f" transform="rotate(-42 45 30)" />
        <path d="M26 35 C19 27 24 16 34 14 C28 19 27 26 33 31 C37 35 42 35 47 31 L51 35 C43 44 32 43 26 35 Z" fill="#f5d34f" />
        <path d="M33 16 L48 31 L45 34 L30 19 Z" fill="#f5d34f" />
        <path d="M45 5 L48 12 L56 13 L50 18 L52 26 L45 22 L38 26 L40 18 L34 13 L42 12 Z" fill="#f5d34f" />
      </svg>
    );
  }
  if (flag === "nazi-germany") {
    return (
      <svg className="fw-flag-art" viewBox="0 0 90 60" role="img" aria-label={`پرچم تاریخی آلمان نازی در زمینه جنگ جهانی دوم؛ ${name}`} preserveAspectRatio="xMidYMid meet">
        <rect width="90" height="60" fill="#d71920" />
        <circle cx="45" cy="30" r="20" fill="#fff" />
        <text x="45" y="47" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="48" fontWeight="700" fill="#111">卐</text>
      </svg>
    );
  }
  return <span aria-label={name}>{flag}</span>;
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
