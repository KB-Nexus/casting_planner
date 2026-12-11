// Kenan Metal mobil yönetim uygulaması (PWA) — /yonetim/
//
// Telefonda "Ana ekrana ekle" ile kurulan, masaüstü uygulamasına bağımlı
// hafif bir yönetim paneli: üretim planını ve geçmiş dökümleri görüntüler;
// yöneticiler kullanıcı ekleyip silebilir, masaüstü oturumlarına çıkış
// yaptırabilir ve aktivite geçmişini görebilir. Plan burada değiştirilemez.
//
// Giriş /api/users/login ile purpose:"mobile" olarak yapılır; bu oturum
// masaüstündeki "aynı anda tek yazar" kuralına sayılmaz (bkz. worker.js).
//
// Not: Sayfa bir template literal içinde üretildiği için istemci betiğinde
// ters tırnak ve "${" kullanılmaz; metinler + ile birleştirilir.

import {
  MOBILE_ICON_512_PNG_BASE64,
  MOBILE_ICON_192_PNG_BASE64,
  MOBILE_ICON_MASKABLE_512_PNG_BASE64,
  MOBILE_APPLE_180_PNG_BASE64,
  MOBILE_EMBLEM_256_PNG_BASE64,
  MOBILE_REPORT_LOGO_PNG_BASE64,
} from "./mobile-icon.js";

const APP_NAME = "KM Planlayıcı";
const BRAND_COLOR = "#0d4f73";

const imageBytesCache = {};

function base64Bytes(name, base64) {
  if (!imageBytesCache[name]) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    imageBytesCache[name] = bytes;
  }
  return imageBytesCache[name];
}

// /yonetim/ altındaki görsel dosyaları. "icon.png", ilk sürümle kurulmuş
// uygulamalar için 512 px ikona yönlenir.
const MOBILE_IMAGES = {
  "icon.png": MOBILE_ICON_512_PNG_BASE64,
  "icon-512.png": MOBILE_ICON_512_PNG_BASE64,
  "icon-192.png": MOBILE_ICON_192_PNG_BASE64,
  "icon-maskable-512.png": MOBILE_ICON_MASKABLE_512_PNG_BASE64,
  "apple-touch-icon.png": MOBILE_APPLE_180_PNG_BASE64,
  "emblem.png": MOBILE_EMBLEM_256_PNG_BASE64,
  "report-logo.png": MOBILE_REPORT_LOGO_PNG_BASE64,
};

export function mobileImageBytes(name) {
  return MOBILE_IMAGES[name] ? base64Bytes(name, MOBILE_IMAGES[name]) : null;
}



export function mobileManifest() {
  return {
    name: APP_NAME,
    short_name: "KM Planlayıcı",
    description: "Üretim planı, geçmiş dökümler ve kullanıcı yönetimi",
    lang: "tr",
    start_url: "/yonetim/",
    scope: "/yonetim/",
    display: "standalone",
    orientation: "portrait",
    // Açılış ekranı zemini ikonun kenar rengiyle aynı: lacivert ikon kesintisiz görünür.
    background_color: "#024667",
    theme_color: BRAND_COLOR,
    icons: [
      { src: "/yonetim/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/yonetim/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/yonetim/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

// Ağ öncelikli: her açılışta güncel sayfa gelir; çevrimdışıyken son kopya
// açılır. /api istekleri hiç önbelleğe alınmaz.
export function mobileServiceWorker() {
  return `const CACHE = "km-yonetim-v5";
const SHELL = ["/yonetim/", "/yonetim/icon-192.png", "/yonetim/icon-512.png", "/yonetim/emblem.png", "/yonetim/report-logo.png", "/yonetim/manifest.webmanifest"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith("/yonetim/")) return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
`;
}

export function mobileAppPage() {
  return `<!doctype html>
<html lang="tr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="${BRAND_COLOR}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="KM Planlayıcı">
<link rel="manifest" href="/yonetim/manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="/yonetim/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/yonetim/apple-touch-icon.png">
<title>${APP_NAME}</title>
<style>
:root{
  --brand:${BRAND_COLOR};--brand-dark:#093a55;--brand-soft:#e3eef5;
  --bg:#eef2f6;--card:#ffffff;--line:#dbe3ea;--text:#132230;--muted:#5b6b7a;
  --danger:#be123c;--danger-soft:#fff1f2;--ok:#15803d;--ok-soft:#ecfdf3;--warn:#b45309;
  --nav-h:64px;--safe-b:env(safe-area-inset-bottom,0px);--safe-t:env(safe-area-inset-top,0px);
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--text);font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
.hidden{display:none!important}

/* Giriş — masaüstü Döküm Planlayıcı giriş ekranının aynısı */
.login{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;overflow-y:auto;padding:calc(24px + var(--safe-t)) 18px calc(24px + var(--safe-b))}
.login-backdrop{position:fixed;inset:0;background:radial-gradient(circle at 22% 20%,rgba(28,110,156,.5),transparent 55%),radial-gradient(circle at 80% 78%,rgba(13,79,115,.55),transparent 58%),linear-gradient(140deg,#0b2f46 0%,#071e2c 100%)}
.login-backdrop::after{content:"";position:absolute;inset:0;background-image:repeating-linear-gradient(90deg,rgba(255,255,255,.028) 0 1px,transparent 1px 64px),repeating-linear-gradient(0deg,rgba(255,255,255,.028) 0 1px,transparent 1px 64px)}
.login-card{position:relative;width:min(92vw,372px);background:#fff;border-radius:20px;box-shadow:0 30px 80px rgba(3,18,28,.55);display:flex;flex-direction:column;gap:14px;padding:34px 28px 26px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Inter",sans-serif;margin:auto}
.login-brand{text-align:center}
.login-logo{display:flex;align-items:center;justify-content:center;width:68px;height:68px;margin:0 auto 14px;background:#fff;border:1px solid #e3ecf1;border-radius:18px;box-shadow:0 8px 20px rgba(13,79,115,.14)}
.login-logo img{display:block;width:46px;height:46px;object-fit:contain}
.login-eyebrow{color:#0d4f73;font-size:11px;font-weight:800;letter-spacing:.18em;text-transform:uppercase}
.login-card h1{color:#141515;font-size:21px;font-weight:800;letter-spacing:.2px;margin:6px 0 4px}
.login-brand p{color:#8a9aa6;font-size:12.5px;font-weight:600;margin:0 0 4px}
.login-error{background:#fdf0ef;border-left:3px solid #b3261e;border-radius:0 8px 8px 0;color:#b3261e;font-size:12.5px;font-weight:700;line-height:1.5;padding:10px 12px}
.login-field{display:flex;flex-direction:column;gap:6px}
.login-field label{color:#141515;font-size:12px;font-weight:700;letter-spacing:.2px}
.login-field input{width:100%;background:#fff;border:1.5px solid #d7e1e8;border-radius:10px;color:#141515;font-family:inherit;font-size:16px;font-weight:600;outline:none;padding:11px 13px;transition:border-color .15s,box-shadow .15s}
.login-field input:focus{border-color:#0d4f73;box-shadow:0 0 0 3px rgba(13,79,115,.14)}
.login-field input::placeholder{color:#b6c3cc;font-weight:600}
.login-remember{display:flex;align-items:center;gap:8px;color:#4a5c68;font-size:13px;font-weight:700;margin:2px 0 4px;user-select:none}
.login-remember input{accent-color:#0d4f73;width:16px;height:16px;margin:0}
.login-submit{width:100%;border:0;border-radius:11px;background:#0d4f73;color:#fff;font-family:inherit;font-size:14px;font-weight:800;letter-spacing:.3px;padding:13px;box-shadow:0 4px 14px rgba(13,79,115,.32)}
.login-submit:active{background:#0a3e5b}
.login-submit:disabled{background:#7b98a9;box-shadow:none}
.login-foot{border-top:1px solid #eef3f6;color:#a6b4bd;font-size:11px;font-weight:700;letter-spacing:.2px;margin-top:4px;padding-top:14px;text-align:center}
.field{margin-bottom:14px}
.field label{display:block;font-size:13px;font-weight:700;margin-bottom:6px}
.field input,.field select{width:100%;border:1px solid #c3d0da;border-radius:12px;padding:12px 13px;background:#fff;outline:none;font-size:16px}
.field input:focus,.field select:focus{border-color:var(--brand);box-shadow:0 0 0 3px rgba(13,79,115,.15)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;border-radius:12px;padding:12px 16px;font-weight:800;background:var(--brand);color:#fff;min-height:46px}
.btn:active{background:var(--brand-dark)}
.btn:disabled{opacity:.6}
.btn-block{width:100%}
.btn-ghost{background:var(--brand-soft);color:var(--brand)}
.btn-danger{background:var(--danger-soft);color:var(--danger);border:1px solid #fecdd3}
.btn-sm{min-height:36px;padding:7px 12px;font-size:13px;border-radius:10px}
.msg{border-radius:10px;padding:10px 12px;font-size:14px;margin-bottom:14px}
.msg-error{background:var(--danger-soft);color:var(--danger)}

/* Uygulama */
.topbar{position:sticky;top:0;z-index:20;background:var(--brand);color:#fff;padding:calc(10px + var(--safe-t)) 16px 12px;display:flex;align-items:center;gap:12px}
.topbar img{width:34px;height:34px;border-radius:9px;background:#fff;padding:3px}
.topbar .titles{flex:1;min-width:0}
.topbar .app-name{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;opacity:.8}
.topbar h2{margin:0;font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.12);color:#fff;display:flex;align-items:center;justify-content:center}
.icon-btn svg{width:20px;height:20px}
.content{padding:14px 12px calc(var(--nav-h) + var(--safe-b) + 18px);max-width:720px;margin:0 auto}
.subbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:2px 2px 12px;color:var(--muted);font-size:13px}
.user-chip{font-size:12px;color:var(--muted);margin:0 2px 10px}

.nav{position:fixed;left:0;right:0;bottom:0;z-index:30;background:#fff;border-top:1px solid var(--line);display:flex;padding-bottom:var(--safe-b);box-shadow:0 -6px 20px rgba(19,34,48,.06)}
.nav button{flex:1;border:0;background:none;height:var(--nav-h);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#7a8896;font-size:11px;font-weight:700}
.nav button svg{width:22px;height:22px}
.nav button.active{color:var(--brand)}

.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:10px}
.empty{text-align:center;color:var(--muted);padding:40px 16px}
.loading{text-align:center;color:var(--muted);padding:30px 16px}

/* Plan Çıktısı görünümü (masaüstündeki "Plan Çıktısı" ile aynı düzen) */
.report{background:#fff;border:1px solid #d9e2ea;border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.10);overflow:hidden;margin-bottom:12px}
.report-hero{display:flex;align-items:center;gap:12px;background:#101820;color:#fff;padding:10px 12px}
.report-logo{flex:none;background:#fff;border-radius:8px;width:112px;height:44px;display:flex;align-items:center;justify-content:center;padding:4px 6px}
.report-logo img{display:block;max-width:100%;max-height:36px;object-fit:contain}
.report-hero h1{font:700 18px/1.2 Arial,sans-serif;margin:0 0 3px}
.report-hero .report-meta{color:#cbd5e1;font:700 11.5px/1.3 Arial,sans-serif}
.report-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.report table{border-collapse:collapse;width:100%;font:400 14px/1.15 Arial,sans-serif;color:#111827}
.report th{background:#f8fafc;border:1px solid #cbd5e1;color:#334155;font-size:12px;font-weight:700;letter-spacing:.3px;padding:4px 6px;text-align:center;text-transform:uppercase;white-space:nowrap}
.report td{border:1px solid #cbd5e1;padding:6px 6px;vertical-align:middle;text-align:center;white-space:nowrap}
.report th.col-left,.report td.col-left{text-align:left}
.report td.col-wrap{white-space:pre-line;min-width:120px}
.report tr.km td{background:#12bfe3;color:#050505}
.report tr.km-254 td{background:#9fd4f3;color:#050505}
.report-empty{padding:28px 14px;text-align:center;color:var(--muted)}

/* Plan ve Geçmiş: Plan Çıktısı'ndaki sayfanın birebir ölçüleri (A4
   genişliği 794 px, 6 mm kenar, 16,5 mm satır). Sayfalara bölünmez, aşağı
   doğru uzar; JS ile ekran genişliğine ölçeklenir (fitSheets). */
.sheet-fit{position:relative;width:100%;overflow:hidden;margin-bottom:14px;border-radius:6px;box-shadow:0 10px 28px rgba(15,23,42,.14)}
.a4-page{position:absolute;top:0;left:0;width:794px;padding:23px;background:#fff;transform-origin:top left;overflow:hidden;font-family:Arial,sans-serif;color:#111827}
.sheet-hero{display:flex;align-items:center;gap:18px;background:#101820;color:#fff;padding:12px 22px}
.sheet-logo{flex:none;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:8px;width:160px;height:54px;padding:6px 8px}
.sheet-logo img{display:block;max-width:144px;max-height:42px;object-fit:contain}
.sheet-hero h1{font-size:22px;margin:0 0 4px}
.sheet-meta{color:#cbd5e1;font-size:12px;font-weight:700}
.sheet-table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.15}
.sheet-table th{background:#f8fafc;border:1px solid #cbd5e1;color:#334155;font-size:12px;font-weight:700;letter-spacing:.3px;padding:2px 5px;text-align:center;text-transform:uppercase;white-space:nowrap;width:1%}
.sheet-table td{border:1px solid #cbd5e1;padding:1px 5px;height:62px;vertical-align:middle;text-align:center;white-space:nowrap;width:1%;font-weight:400}
.sheet-table th.col-left,.sheet-table td.col-left{text-align:left}
.sheet-table td.col-lines{white-space:pre}
.sheet-table td.col-wrap{white-space:pre-line;min-width:140px}
.sheet-table tr.km td{background:#12bfe3;color:#050505}
.sheet-table tr.km-254 td{background:#9fd4f3;color:#050505}
.row-top{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted);font-weight:700}
.customer{font-size:17px;font-weight:800;margin:4px 0 8px;word-break:break-word}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{background:#f1f5f9;border:1px solid #e2e8f0;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:700}
.chip-km{background:#e0f2fe;border-color:#bae6fd;color:#075985}
.small-text{margin-top:8px;font-size:12.5px;color:var(--muted);white-space:pre-line}

/* Arama */
.search{display:flex;gap:8px;margin-bottom:12px}
.search input{flex:1;min-width:0;border:1px solid #c3d0da;border-radius:12px;padding:10px 12px;font-size:16px;background:#fff}
.search select{border:1px solid #c3d0da;border-radius:12px;padding:10px;background:#fff;font-size:15px}

/* Liste satırları */
.list-row{display:flex;align-items:center;gap:12px}
.list-row .main{flex:1;min-width:0}
.list-row .name{font-weight:800;font-size:16px;word-break:break-all}
.list-row .meta{font-size:12.5px;color:var(--muted)}
.badge{display:inline-block;border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:800;margin-left:6px;vertical-align:middle}
.badge-admin{background:#fef3c7;color:#92400e}
.badge-editor{background:#dbeafe;color:#1e40af}
.badge-viewer{background:#f1f5f9;color:#475569}
.badge-you{background:var(--ok-soft);color:var(--ok)}
.dot{width:10px;height:10px;border-radius:50%;background:#22c55e;flex:none;box-shadow:0 0 0 4px #dcfce7}
.section-title{font-size:13px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:16px 4px 8px}
.hint{font-size:13px;color:var(--muted);margin:0 2px 12px}
.event-action{font-weight:800}
.event-detail{font-size:13.5px;margin-top:2px;word-break:break-word}

/* Kenan / Fason ve Kayıtlı / Deneme seçicileri */
.segmented{display:flex;background:#e2e8f0;border:1px solid #cbd5e1;border-radius:12px;padding:3px;gap:3px;margin-bottom:12px}
.segmented button{flex:1;border:0;background:transparent;border-radius:9px;padding:9px 6px;font-weight:800;font-size:13px;letter-spacing:.4px;color:#475569}
.segmented button.active{background:var(--brand);color:#fff;box-shadow:0 1px 3px rgba(15,23,42,.25)}
.segmented button.fason.active{background:#c2410c}
.segmented button.trial.active{background:#b45309}

/* Stok */
.trial-banner{background:#fffbeb;border:1px solid #fcd34d;color:#78350f;border-radius:12px;padding:10px 12px;font-size:13.5px;margin-bottom:12px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.stock-item{border-bottom:1px solid #eef2f6;padding:8px 0}
.stock-item:last-child{border-bottom:0}
.stock-item-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.dia-badge{background:#0f766e;color:#fff;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:800}
.stock-total{font-size:12.5px;color:var(--muted);font-weight:700}
.depots{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.usage-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
.depot{display:flex;flex-direction:column;gap:3px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:6px 8px;min-width:0}
.depot span{font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.depot b{font-size:15px;text-align:right}
.depot input{width:100%;min-width:0;border:1px solid #cbd5e1;border-radius:8px;padding:6px 7px;font-size:16px;text-align:right;background:#fff}
.base-time{margin-top:8px}
.stock-dark{position:relative;background:linear-gradient(150deg,#081320 0%,#050e1a 100%);border:1px solid rgba(20,184,166,.15);border-top:2px solid rgba(20,184,166,.3);border-radius:14px;padding:12px 12px 50px;margin-bottom:12px;color:#d1d5db}
/* Masaüstündeki stok kopyalama düğmesi gibi: kartın sağ altında */
.copy-icon-btn{position:absolute;right:10px;bottom:10px;width:38px;height:38px;border-radius:10px;border:1px solid rgba(94,234,212,.35);background:rgba(20,184,166,.12);color:#5eead4;display:flex;align-items:center;justify-content:center}
.copy-icon-btn svg{width:19px;height:19px}
.copy-icon-btn.share-btn{right:56px}
.copy-icon-btn:active{background:rgba(20,184,166,.3)}
/* Plan kopyalama çubuğu */
.plan-copy-bar{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.plan-copy-bar .btn{flex:1;min-height:44px;padding:10px 8px}
.plan-copy-bar .btn-share{background:#15803d}
.plan-copy-bar .btn-share:active{background:#166534}
.plan-copy-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.plan-copy-row .copy-row-label{font-size:13px;font-weight:700;color:var(--muted)}
.plan-copy-bar .btn svg{width:18px;height:18px}
.slot-stepper{display:flex;align-items:center;background:#fff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden}
.slot-stepper button{width:40px;height:44px;border:0;background:#f1f5f9;font-size:20px;font-weight:800;color:#334155}
.slot-stepper span{min-width:74px;text-align:center;font-size:13px;font-weight:800;color:#0f172a;line-height:1.15}
.slot-stepper small{display:block;font-size:10.5px;font-weight:700;color:var(--muted)}
.stock-dark-title{font-size:11px;font-weight:800;letter-spacing:.14em;color:#5eead4;margin-bottom:8px}
.sim-select{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.sim-select span{font-size:12px;color:#94a3b8;flex:none}
.sim-select select{flex:1;min-width:0;background:#0f1d2c;color:#e2e8f0;border:1px solid #1e3a4c;border-radius:8px;padding:7px 8px;font-size:15px}
.stock-line{display:grid;grid-template-columns:52px minmax(0,1fr) auto;align-items:center;gap:8px;min-height:38px;font-size:13.5px}
.stock-line strong{color:#8dc8d6}
.stock-line span{color:#a5b8c4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.stock-line.is-warning strong,.stock-line.is-warning span{color:#fbbf24}
.stock-line.is-danger strong,.stock-line.is-danger span{color:#f87171}
.stock-line .marker{color:#86efac;text-align:center;width:24px}
.stock-line.is-warning .marker,.stock-line.is-danger .marker{color:inherit}
.stock-counter{display:inline-flex;align-items:center;background:#1f2937;border:1px solid #374151;border-radius:999px;overflow:hidden}
.stock-counter button{border:0;background:transparent;color:#e5e7eb;width:34px;height:32px;font-size:18px;font-weight:800}
.stock-counter b{min-width:26px;text-align:center;color:#f9fafb;font-size:13px}

/* Onay penceresi ve bildirim */
.sheet-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:50;display:flex;align-items:flex-end;justify-content:center}
.sheet{background:#fff;width:100%;max-width:520px;border-radius:20px 20px 0 0;padding:22px 18px calc(18px + var(--safe-b))}
.sheet p{margin:0 0 18px;font-size:16px}
.sheet .actions{display:flex;gap:10px}
.sheet .actions .btn{flex:1}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--nav-h) + var(--safe-b) + 14px);z-index:60;background:#132230;color:#fff;border-radius:12px;padding:11px 16px;font-size:14px;font-weight:700;max-width:calc(100% - 32px);box-shadow:0 10px 30px rgba(0,0,0,.25)}
.toast.error{background:var(--danger)}
</style>
</head>
<body>

<section id="loginView" class="login hidden">
  <div class="login-backdrop"></div>
  <form class="login-card" id="loginForm" autocomplete="on">
    <div class="login-brand">
      <div class="login-logo"><img src="/yonetim/emblem.png" alt="Kenan Metal"></div>
      <div class="login-eyebrow">Kenan Metal</div>
      <h1>Döküm Planlayıcı</h1>
      <p>Devam etmek için giriş yapın</p>
    </div>
    <div id="loginError" class="login-error hidden"></div>
    <div class="login-field"><label for="loginUser">Kullanıcı adı</label><input id="loginUser" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Kullanıcı adınız" required></div>
    <div class="login-field"><label for="loginPass">Şifre</label><input id="loginPass" type="password" autocomplete="current-password" placeholder="••••••" required></div>
    <label class="login-remember"><input id="loginRemember" type="checkbox" checked>Beni hatırla</label>
    <button class="login-submit" id="loginBtn" type="submit">Giriş Yap</button>
    <div class="login-foot">Kenan Metal · Döküm Planlama Sistemi</div>
  </form>
</section>

<section id="appView" class="hidden">
  <header class="topbar">
    <img src="/yonetim/emblem.png" alt="">
    <div class="titles"><div class="app-name">Kenan Metal</div><h2 id="viewTitle">Üretim Planı</h2></div>
    <button class="icon-btn" id="refreshBtn" type="button" aria-label="Yenile" title="Yenile"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button>
    <button class="icon-btn" id="logoutBtn" type="button" aria-label="Çıkış yap" title="Çıkış yap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg></button>
  </header>
  <main class="content">
    <div class="user-chip" id="userChip"></div>
    <div id="view"></div>
  </main>
  <nav class="nav" id="nav">
    <button type="button" data-view="plan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>Plan</button>
    <button type="button" data-view="stock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>Stok</button>
    <button type="button" data-view="history"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></svg>Geçmiş</button>
    <button type="button" data-view="users" data-admin="1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M19 8v6M16 11h6"/></svg>Kullanıcılar</button>
    <button type="button" data-view="sessions" data-admin="1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>Oturumlar</button>
    <button type="button" data-view="activity" data-admin="1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3 8 4-16 3 8h4"/></svg>Aktivite</button>
  </nav>
</section>

<script>
(function () {
  "use strict";
  var TOKEN_KEY = "kmYonetimToken";
  var USER_KEY = "kmYonetimUser";
  var VIEW_KEY = "kmYonetimView";
  var PLAN_WHICH_KEY = "kmYonetimPlanWhich";
  var STOCK_MODE_KEY = "kmYonetimStockMode";
  var STOCK_TRIAL_KEY = "kmYonetimStockTrial";
  var STOCK_EXTRA_KEY = "kmYonetimStockExtra";
  var STOCK_SIM_KEY = "kmYonetimStockSim";
  var STOCK_SIM_SLOT_KEY = "kmYonetimStockSimSlot";
  var ROLE_LABELS = { admin: "Yönetici", editor: "Editör", viewer: "Görüntüleyici" };
  var VIEW_TITLES = { plan: "Üretim Planı", stock: "Stok", history: "Geçmiş Dökümler", users: "Kullanıcılar", sessions: "Açık Oturumlar", activity: "Aktivite Geçmişi" };
  var ACTION_LABELS = {
    "add:order": "Sipariş eklendi", "add:planSlot": "Sipariş slota atandı", "add:analysis": "Analiz eklendi",
    "update:analysis": "Analiz güncellendi", "update:customer": "Müşteri adı güncellendi",
    "delete:qualityPortfolioEntry": "Kalite portföyünden silindi", "delete:planSlot": "Slot ataması kaldırıldı",
    "delete:order": "Sipariş silindi", "delete:completedCasting": "Geçmiş döküm silindi",
    "delete:analysis": "Analiz silindi", "delete:customer": "Müşteri silindi",
    "add:user": "Kullanıcı eklendi", "delete:user": "Kullanıcı silindi", "kick:session": "Oturum kapatıldı", "update:ovenClosure": "Planlı ocak kapatma", "update:plannedDowntime": "Planlı duruş", "update:planInsertRow": "Plana satır eklendi", "update:planMoveRows": "Plan satırları taşındı", "delete:planRow": "Plan satırı silindi", "update:fasonArrival": "Fason geliş durumu"
  };

  var token = "";
  var user = null;
  var currentView = "plan";
  var refreshTimer = null;
  var historyState = { records: [], query: "", diameter: "", shown: 60 };

  function store(key, value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) {} }
  var REMEMBER_KEY = "kmYonetimRemember";
  var REMEMBERED_USER_KEY = "kmYonetimRememberedUser";
  // "Beni hatırla" işaretliyse oturum telefonda kalır; değilse yalnızca
  // uygulama açık kaldığı sürece (sessionStorage) tutulur.
  function saveSession(remember) {
    var session = { token: token, user: user };
    try {
      if (remember) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        sessionStorage.removeItem(TOKEN_KEY);
      } else {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify(session));
      }
    } catch (e) {}
  }
  function readSession() {
    try {
      var stored = localStorage.getItem(TOKEN_KEY);
      if (stored) return { token: stored, user: JSON.parse(localStorage.getItem(USER_KEY) || "null") };
      var temp = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
      if (temp && temp.token) return temp;
    } catch (e) {}
    return { token: "", user: null };
  }
  function clearSession() {
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }
  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c];
    });
  }
  function safeColor(value, fallback) { return /^#[0-9a-f]{3,8}$/i.test(value || "") ? value : fallback; }
  function formatDate(value, withYear) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    var options = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
    if (withYear) options.year = "numeric";
    return date.toLocaleString("tr-TR", options);
  }
  function timeAgo(value) {
    var seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    if (!isFinite(seconds)) return "";
    if (seconds < 60) return seconds + " sn önce";
    if (seconds < 3600) return Math.round(seconds / 60) + " dk önce";
    if (seconds < 86400) return Math.round(seconds / 3600) + " saat önce";
    return Math.round(seconds / 86400) + " gün önce";
  }

  var toastTimer = null;
  function toast(message, isError) {
    var old = document.querySelector(".toast");
    if (old) old.remove();
    var el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    el.textContent = message;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.remove(); }, 3200);
  }

  function confirmSheet(message, okLabel) {
    return new Promise(function (resolve) {
      var backdrop = document.createElement("div");
      backdrop.className = "sheet-backdrop";
      backdrop.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><p></p><div class="actions">'
        + '<button type="button" class="btn btn-ghost" data-r="0">Vazgeç</button>'
        + '<button type="button" class="btn btn-danger" data-r="1"></button></div></div>';
      backdrop.querySelector("p").textContent = message;
      backdrop.querySelector('[data-r="1"]').textContent = okLabel || "Evet";
      function close(result) { backdrop.remove(); resolve(result); }
      backdrop.addEventListener("click", function (event) {
        if (event.target === backdrop) return close(false);
        var r = event.target.getAttribute("data-r");
        if (r !== null) close(r === "1");
      });
      document.body.appendChild(backdrop);
    });
  }

  // ── Sunucu ──
  function SessionError() {}
  function api(path, body) {
    var payload = Object.assign({}, body || {}, { sessionToken: token });
    return fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store"
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.status === 401) {
          signOut("Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.");
          throw new SessionError();
        }
        if (!response.ok) {
          var error = new Error(data.error || ("http_" + response.status));
          error.code = data.error;
          throw error;
        }
        return data;
      });
    });
  }
  function handleError(error, fallback) {
    if (error instanceof SessionError) return;
    var messages = {
      forbidden_role: "Bu işlem için yetkiniz yok.",
      username_taken: "Bu kullanıcı adı zaten var.",
      invalid_payload: "Bilgiler eksik ya da hatalı (şifre en az 6 karakter olmalı).",
      cannot_delete_self: "Kendi hesabınızı silemezsiniz.",
      rate_limited: "Çok fazla deneme yapıldı, biraz sonra tekrar deneyin."
    };
    toast(messages[error && error.code] || (navigator.onLine === false ? "İnternet bağlantısı yok." : fallback), true);
  }

  // ── Giriş / çıkış ──
  function showLogin(message) {
    $("appView").classList.add("hidden");
    $("loginView").classList.remove("hidden");
    var box = $("loginError");
    if (message) { box.textContent = message; box.classList.remove("hidden"); } else { box.classList.add("hidden"); }
    stopRefresh();
  }

  function signOut(message) {
    var oldToken = token;
    token = ""; user = null;
    clearSession();
    if (oldToken) {
      fetch("/api/users/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionToken: oldToken }) }).catch(function () {});
    }
    showLogin(message || "");
  }

  $("loginForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var username = $("loginUser").value.trim();
    var password = $("loginPass").value;
    var btn = $("loginBtn");
    btn.disabled = true; btn.textContent = "Giriş yapılıyor…";
    $("loginError").classList.add("hidden");
    fetch("/api/users/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: username, password: password, purpose: "mobile" })
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data.token) {
          var messages = {
            invalid_credentials: "Kullanıcı adı veya şifre hatalı.",
            rate_limited: "Çok fazla hatalı deneme yapıldı. Biraz sonra tekrar deneyin."
          };
          showLogin(messages[data.error] || "Giriş yapılamadı, tekrar deneyin.");
          return;
        }
        token = data.token;
        user = { username: data.username, role: data.role };
        var remember = $("loginRemember").checked;
        saveSession(remember);
        store(REMEMBER_KEY, remember ? "1" : "0");
        store(REMEMBERED_USER_KEY, remember ? username : null);
        $("loginPass").value = "";
        startApp();
      });
    }).catch(function () {
      showLogin("İnternete ulaşılamadı. Bağlantınızı kontrol edin.");
    }).then(function () {
      btn.disabled = false; btn.textContent = "Giriş Yap";
    });
  });

  $("logoutBtn").addEventListener("click", function () {
    confirmSheet("Çıkış yapmak istiyor musunuz?", "Çıkış yap").then(function (ok) { if (ok) signOut(""); });
  });
  $("refreshBtn").addEventListener("click", function () { renderView(true); });

  // ── Uygulama ──
  function isAdmin() { return Boolean(user && user.role === "admin"); }

  function startApp() {
    $("loginView").classList.add("hidden");
    $("appView").classList.remove("hidden");
    $("userChip").textContent = user.username + " · " + (ROLE_LABELS[user.role] || user.role);
    Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (btn) {
      btn.classList.toggle("hidden", btn.getAttribute("data-admin") === "1" && !isAdmin());
    });
    var saved = load(VIEW_KEY);
    if (!VIEW_TITLES[saved] || (!isAdmin() && ["users", "sessions", "activity"].indexOf(saved) >= 0)) saved = "plan";
    showView(saved);
  }

  Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (btn) {
    btn.addEventListener("click", function () { showView(btn.getAttribute("data-view")); });
  });

  function showView(view) {
    currentView = view;
    store(VIEW_KEY, view);
    $("viewTitle").textContent = VIEW_TITLES[view];
    Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    window.scrollTo(0, 0);
    $("view").innerHTML = (view === "plan" ? planSwitchHtml() : "") + '<div class="loading">Yükleniyor…</div>';
    if (view === "plan") bindPlanSwitch();
    renderView(false);
    stopRefresh();
    var interval = view === "plan" || view === "stock" ? 30000 : view === "sessions" ? 20000 : 0;
    if (interval) refreshTimer = setInterval(function () { if (!document.hidden) renderView(true); }, interval);
  }

  function stopRefresh() { if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; } }

  function renderView(isRefresh) {
    var view = currentView;
    var task = view === "plan" ? loadPlan()
      : view === "stock" ? loadStock()
      : view === "history" ? loadHistory()
      : view === "users" ? loadUsers()
      : view === "sessions" ? loadSessions()
      : loadActivity();
    task.catch(function (error) {
      if (error instanceof SessionError) return;
      if (!isRefresh) $("view").innerHTML = '<div class="empty">Veriler yüklenemedi. Yenile düğmesiyle tekrar deneyin.</div>';
      handleError(error, "Veriler yüklenemedi.");
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && token && (currentView === "plan" || currentView === "stock" || currentView === "sessions")) renderView(true);
  });

  // ── Üretim planı (Plan Çıktısı düzeninde) ──
  function reportHero(title, meta) {
    return '<div class="report-hero"><div class="report-logo"><img src="/yonetim/report-logo.png" alt="Kenan Metal"></div>'
      + '<div><h1>' + esc(title) + '</h1>' + (meta ? '<div class="report-meta">' + esc(meta) + '</div>' : '') + '</div></div>';
  }
  // Masaüstündeki formatLengthMetre ile aynı: 6400 -> "6,40 METRE".
  function formatLengthMetre(lengthMm) {
    var mm = parseInt(lengthMm, 10);
    if (!mm || mm <= 0) return lengthMm ? String(lengthMm) : "";
    var metre = mm / 1000;
    var formatted = metre % 1 === 0
      ? metre.toLocaleString("tr-TR")
      : metre.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return formatted + " METRE";
  }

  function columnClass(header) {
    if (header === "Analiz" || header === "Açıklama" || header === "Not") return "col-left col-wrap";
    if (header === "Gün / Saat" || header === "Tarih") return "col-left";
    return "";
  }

  // Plan sekmesinin üstündeki KENAN / FASON seçicisi (masaüstündeki gibi).
  var planWhich = load(PLAN_WHICH_KEY) === "fason" ? "fason" : "kenan";

  function planSwitchHtml() {
    return '<div class="segmented" role="group" aria-label="Plan seçimi">'
      + '<button type="button" data-plan="kenan" class="' + (planWhich === "kenan" ? "active" : "") + '">KENAN</button>'
      + '<button type="button" data-plan="fason" class="fason' + (planWhich === "fason" ? " active" : "") + '">FASON</button>'
      + '</div>';
  }

  function bindPlanSwitch() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-plan]"), function (btn) {
      btn.addEventListener("click", function () {
        var next = btn.getAttribute("data-plan");
        if (next === planWhich) return;
        planWhich = next;
        store(PLAN_WHICH_KEY, next);
        $("viewTitle").textContent = planWhich === "fason" ? "Fason Üretim Planı" : "Üretim Planı";
        $("view").innerHTML = planSwitchHtml() + '<div class="loading">Yükleniyor…</div>';
        bindPlanSwitch();
        renderView(false);
      });
    });
  }

  function loadPlan() {
    var which = planWhich;
    var title = which === "fason" ? "Fason Üretim Planı" : "Üretim Planı";
    $("viewTitle").textContent = title;
    return api("/api/mobile/plan", { which: which }).then(function (data) {
      if (currentView !== "plan" || which !== planWhich) return;
      var plan = data.plan;
      if (!plan || !plan.rows || !plan.rows.length) {
        $("view").innerHTML = planSwitchHtml() + '<div class="report">' + reportHero(title, "")
          + '<div class="report-empty">' + (which === "fason"
            ? (plan ? "Fason listesi boş." : "Henüz fason planı gönderilmedi.<br>Bilgisayarda Fason planına geçildiğinde burada görünür.")
            : "Henüz bir plan gönderilmedi.<br>Masaüstü uygulamasında plan açıldığında burada görünür.") + '</div></div>';
        bindPlanSwitch();
        return;
      }
      var headers = plan.headers || [];
      var classes = headers.map(function (h) {
        return h === "Analiz" || h === "Açıklama" ? "col-left col-lines" : columnClass(h);
      });
      var updated = plan.generatedAtText || formatDate(data.updatedAt, true);
      var head = '<thead><tr>' + headers.map(function (h, i) {
        return '<th' + (classes[i] ? ' class="' + classes[i] + '"' : '') + '>' + esc(h) + '</th>';
      }).join("") + '</tr></thead>';
      var rowHtml = plan.rows.map(function (row) {
        var style = 'background:' + safeColor(row.background, "#ffffff") + ';color:' + safeColor(row.foreground, "#111827");
        return '<tr>' + row.cells.map(function (cell, i) {
          return '<td' + (classes[i] ? ' class="' + classes[i] + '"' : '') + ' style="' + style + '">' + esc(cell) + '</td>';
        }).join("") + '</tr>';
      });
      // Plan Çıktısı düzeninde, A4 genişliğinde tek ve kesintisiz bir sayfa:
      // ekran genişliğine ölçeklenir, sayfalara bölünmez, aşağı doğru uzar.
      lastPlan = { plan: plan, title: title, updated: updated };
      $("view").innerHTML = planSwitchHtml() + planCopyBarHtml(plan.rows.length) + '<div class="sheet-fit"><div class="a4-page">'
        + sheetHero(title, "Oluşturma: " + updated)
        + '<table class="sheet-table">' + head + '<tbody>' + rowHtml.join("") + '</tbody></table></div></div>'
        + '<p class="hint" style="text-align:center;margin-top:4px">Yakınlaştırmak için iki parmakla büyütün.</p>';
      bindPlanSwitch();
      bindPlanCopy();
      fitSheets();
    });
  }

  // ── Planı Kopyala (masaüstündeki gibi görsel; slot sayısı ayarlanabilir) ──
  var PLAN_COPY_SLOTS_KEY = "kmYonetimPlanCopySlots";
  var lastPlan = null;
  var reportLogoImage = new Image();
  reportLogoImage.src = "/yonetim/report-logo.png";

  function planCopyLimit(rowCount) {
    var saved = parseInt(load(PLAN_COPY_SLOTS_KEY), 10);
    if (!isFinite(saved) || saved <= 0) return rowCount;
    return Math.min(saved, rowCount);
  }

  function planCopyLabel(rowCount) {
    var limit = planCopyLimit(rowCount);
    return (limit >= rowCount ? "Tümü" : limit + " slot") + '<small>' + limit + ' / ' + rowCount + '</small>';
  }

  function planCopyBarHtml(rowCount) {
    return '<div class="plan-copy-row"><span class="copy-row-label">Kopyalanacak / paylaşılacak slot</span>'
      + '<div class="slot-stepper" role="group" aria-label="Kopyalanacak slot sayısı">'
      + '<button type="button" data-copy-step="-1" aria-label="Bir slot azalt">−</button>'
      + '<span id="planCopyLabel">' + planCopyLabel(rowCount) + '</span>'
      + '<button type="button" data-copy-step="1" aria-label="Bir slot artır">+</button>'
      + '</div></div>'
      + '<div class="plan-copy-bar">'
      + '<button type="button" class="btn" id="planCopyBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Kopyala</button>'
      + '<button type="button" class="btn btn-share" id="planShareBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg> Paylaş</button>'
      + '</div>';
  }

  function bindPlanCopy() {
    var btn = $("planCopyBtn");
    if (!btn || !lastPlan) return;
    var rowCount = lastPlan.plan.rows.length;
    Array.prototype.forEach.call(document.querySelectorAll("[data-copy-step]"), function (stepBtn) {
      stepBtn.addEventListener("click", function () {
        var next = planCopyLimit(rowCount) + parseInt(stepBtn.getAttribute("data-copy-step"), 10);
        next = Math.max(1, Math.min(rowCount, next));
        store(PLAN_COPY_SLOTS_KEY, String(next));
        $("planCopyLabel").innerHTML = planCopyLabel(rowCount);
      });
    });
    var fileBase = function () { return planWhich === "fason" ? "fason-uretim-plani" : "uretim-plani"; };
    btn.addEventListener("click", function () {
      var limit = planCopyLimit(rowCount);
      var canvas = createPlanCanvas(lastPlan, limit);
      copyCanvasImage(canvas, fileBase() + ".png",
        (planWhich === "fason" ? "Fason üretim planı" : "Üretim planı") + " görsel olarak kopyalandı (" + limit + " slot).");
    });
    $("planShareBtn").addEventListener("click", function () {
      shareCanvasImage(createPlanCanvas(lastPlan, planCopyLimit(rowCount)), fileBase() + ".jpg");
    });
  }

  // ── Görsel çizimi (masaüstündeki createPlanImageCanvas / createSlotStockCanvas ile aynı) ──
  function roundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    var out = [];
    String(text == null ? "" : text).split("\\n").forEach(function (line) {
      var words = line.split(/\\s+/).filter(Boolean);
      if (!words.length) { out.push(""); return; }
      var current = "";
      words.forEach(function (word) {
        var test = current ? current + " " + word : word;
        if (ctx.measureText(test).width <= maxWidth || !current) {
          current = test;
        } else {
          out.push(current);
          current = word;
        }
      });
      out.push(current);
    });
    return out;
  }

  function createStockCanvas(rows, title) {
    var scale = Math.max(2, window.devicePixelRatio || 1);
    var width = 430, rowHeight = 34, padding = 20;
    var titleSpace = title ? 34 : 0;
    var height = padding * 2 + titleSpace + rows.length * rowHeight;
    var canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    var ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    roundedRectPath(ctx, 0, 0, width, height, 10);
    ctx.fillStyle = "#111827";
    ctx.fill();
    if (title) {
      ctx.fillStyle = "#a7f3d0";
      ctx.font = "800 14px Arial, sans-serif";
      ctx.fillText(title, padding, 27);
    }
    rows.forEach(function (item, index) {
      var y = (title ? 62 : padding + 18) + index * rowHeight;
      ctx.fillStyle = "#f9fafb";
      ctx.font = "800 15px Arial, sans-serif";
      ctx.fillText(item.diameter + "mm", padding, y);
      ctx.fillStyle = item.level === "is-danger" ? "#f87171" : item.level === "is-warning" ? "#fbbf24" : "#d1d5db";
      ctx.font = "500 14px Arial, sans-serif";
      ctx.fillText(item.emptyText, 98, y);
      var markerX = width - padding - 9, markerY = y - 5;
      ctx.beginPath();
      ctx.arc(markerX, markerY, 9, 0, Math.PI * 2);
      ctx.fillStyle = item.level === "is-danger" ? "rgba(248,113,113,0.22)" : item.level === "is-warning" ? "rgba(251,191,36,0.22)" : "rgba(34,197,94,0.22)";
      ctx.fill();
      ctx.fillStyle = item.level === "is-danger" ? "#f87171" : item.level === "is-warning" ? "#fbbf24" : "#86efac";
      ctx.font = "900 13px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(item.marker, markerX, markerY + 5);
      ctx.textAlign = "left";
    });
    return canvas;
  }

  function createPlanCanvas(source, slotLimit) {
    var plan = source.plan;
    var headers = plan.headers || [];
    var slotIndex = headers.indexOf("Slot");
    var planRows = plan.rows.filter(function (row) {
      var slot = parseInt(row.cells[slotIndex], 10);
      return slotIndex < 0 || !isFinite(slot) || slot <= slotLimit;
    }).slice(0, slotLimit);
    var rows = planRows.map(function (row) { return row.cells.map(function (c) { return c == null ? "" : String(c); }); });
    var scale = Math.max(2, window.devicePixelRatio || 1);
    var sheetX = 14, sheetY = 10, padding = 24, logoBoxW = 190, logoBoxH = 70, headerHeight = 110;
    var tableTop = sheetY + headerHeight;
    var ROW_FONT = "400 14px Arial, sans-serif", LINE_H = 17;
    var probe = document.createElement("canvas").getContext("2d");
    probe.font = "800 12px Arial, sans-serif";
    var headerW = headers.map(function (h) { return probe.measureText(h.toLocaleUpperCase("tr-TR")).width + 16; });
    probe.font = ROW_FONT;
    var contentW = headers.map(function (_, ci) {
      return rows.reduce(function (max, row) {
        var maxLine = String(row[ci] || "").split("\\n").reduce(function (m, ln) { return Math.max(m, probe.measureText(ln).width); }, 0);
        return Math.max(max, maxLine + 12);
      }, 0);
    });
    var rawCols = headers.map(function (_, i) { return Math.max(headerW[i], contentW[i]); });
    var rawTotal = rawCols.reduce(function (a, b) { return a + b; }, 0);
    var sheetWidth = Math.max(750, rawTotal);
    var columns = rawCols.map(function (w) { return Math.floor(w); });
    if (columns.length) columns[columns.length - 1] += sheetWidth - columns.reduce(function (a, b) { return a + b; }, 0);
    var width = sheetWidth + sheetX * 2;
    var rowHeights = rows.map(function (row) {
      var maxLines = Math.max.apply(null, row.map(function (cell, i) { return wrapCanvasText(probe, cell, (columns[i] || 120) - 10).length; }));
      return Math.max(28, 8 + maxLines * LINE_H);
    });
    var height = tableTop + 30 + rowHeights.reduce(function (a, b) { return a + b; }, 0) + 14;
    var canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    var ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    roundedRectPath(ctx, 0, 0, width, height, 18);
    ctx.fillStyle = "#eef2f6";
    ctx.fill();
    roundedRectPath(ctx, sheetX, sheetY, sheetWidth, height - sheetY - 10, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#d9e2ea";
    ctx.lineWidth = 1;
    ctx.stroke();
    roundedRectPath(ctx, sheetX, sheetY, sheetWidth, headerHeight, 12);
    ctx.fillStyle = "#101820";
    ctx.fill();
    ctx.fillRect(sheetX, sheetY + headerHeight - 12, sheetWidth, 12);

    var logoBoxX = sheetX + padding, logoBoxY = sheetY + (headerHeight - logoBoxH) / 2;
    roundedRectPath(ctx, logoBoxX, logoBoxY, logoBoxW, logoBoxH, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    if (reportLogoImage.complete && reportLogoImage.naturalWidth) {
      var aspect = reportLogoImage.naturalWidth / reportLogoImage.naturalHeight;
      var imgW = logoBoxW - 20, imgH = imgW / aspect;
      if (imgH > logoBoxH - 16) { imgH = logoBoxH - 16; imgW = imgH * aspect; }
      ctx.drawImage(reportLogoImage, logoBoxX + (logoBoxW - imgW) / 2, logoBoxY + (logoBoxH - imgH) / 2, imgW, imgH);
    }
    var textX = logoBoxX + logoBoxW + 20;
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px Arial, sans-serif";
    ctx.fillText(source.title, textX, sheetY + 50);
    ctx.font = "700 14px Arial, sans-serif";
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Oluşturma: " + source.updated, textX, sheetY + 74);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 13px Arial, sans-serif";
    ctx.fillText("Kenan Metal", textX, sheetY + 96);

    var x = sheetX, y = tableTop, THEAD_H = 24, CENTERED_COLS = 6;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(sheetX, y, sheetWidth, THEAD_H);
    ctx.fillStyle = "#334155";
    ctx.font = "800 12px Arial, sans-serif";
    headers.forEach(function (header, i) {
      var colW = columns[i] || 120;
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(x, y, colW, THEAD_H);
      var label = header.toLocaleUpperCase("tr-TR");
      var lx = i < CENTERED_COLS ? x + (colW - ctx.measureText(label).width) / 2 : x + 8;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1, y + 1, colW - 2, THEAD_H - 2);
      ctx.clip();
      ctx.fillText(label, lx, y + 16);
      ctx.restore();
      x += colW;
    });
    y += THEAD_H;

    rows.forEach(function (row, r) {
      var h = rowHeights[r];
      ctx.fillStyle = safeColor(planRows[r].background, "#ffffff");
      ctx.fillRect(sheetX, y, sheetWidth, h);
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(sheetX, y, sheetWidth, h);
      x = sheetX;
      ctx.font = ROW_FONT;
      row.forEach(function (cell, i) {
        var colW = columns[i] || 120;
        ctx.strokeStyle = "#cbd5e1";
        ctx.strokeRect(x, y, colW, h);
        var lines = wrapCanvasText(ctx, cell, colW - 10);
        var startY = y + (h - lines.length * LINE_H) / 2 + LINE_H - 3;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 1, y + 1, colW - 2, h - 2);
        ctx.clip();
        ctx.fillStyle = safeColor(planRows[r].foreground, "#111827");
        lines.forEach(function (line, li) {
          var lx = i < CENTERED_COLS ? x + (colW - ctx.measureText(line).width) / 2 : x + 6;
          ctx.fillText(line, lx, startY + li * LINE_H);
        });
        ctx.restore();
        x += colW;
      });
      y += h;
    });
    return canvas;
  }

  // Panoya görsel kopyalama. iPhone'da pano yazımı dokunuşun içinde
  // başlamalı; bu yüzden görsel (Blob) bir Promise olarak verilir. Pano
  // desteklenmezse paylaş menüsü, o da yoksa indirme yapılır.
  function canvasBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error("blob")); }, "image/png");
    });
  }

  function copyCanvasImage(canvas, filename, successMessage) {
    var blobPromise = canvasBlob(canvas);
    var fallback = function () {
      return blobPromise.then(function (blob) {
        var file = null;
        try { file = new File([blob], filename, { type: "image/png" }); } catch (e) {}
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file] }).then(function () { toast("Görsel paylaşıma gönderildi."); }, function (error) {
            if (error && error.name === "AbortError") return;
            downloadBlob(blob, filename);
          });
        }
        downloadBlob(blob, filename);
      }).catch(function () { toast("Görsel oluşturulamadı.", true); });
    };
    if (navigator.clipboard && window.ClipboardItem) {
      try {
        return navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })])
          .then(function () { toast(successMessage); }, fallback);
      } catch (e) {
        return fallback();
      }
    }
    return fallback();
  }

  // Paylaş: telefonun paylaş menüsünü açar (WhatsApp vb.). Görsel JPEG
  // olarak gider; WhatsApp onu doğrudan fotoğraf olarak gönderir (panodan
  // yapıştırılan PNG'de çıkan "çıkartma" seçeneği çıkmaz). Paylaşım,
  // dokunuşun hemen içinde başlamalı; bu yüzden dönüşüm eşzamanlı yapılır.
  function shareCanvasImage(canvas, filename) {
    var flat = document.createElement("canvas");
    flat.width = canvas.width;
    flat.height = canvas.height;
    var ctx = flat.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    var dataUrl = flat.toDataURL("image/jpeg", 0.92);
    var binary = atob(dataUrl.split(",")[1]);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    var blob = new Blob([bytes], { type: "image/jpeg" });
    var file = null;
    try { file = new File([blob], filename, { type: "image/jpeg" }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file] }).catch(function (error) {
        if (error && error.name === "AbortError") return;
        downloadBlob(blob, filename);
      });
      return;
    }
    downloadBlob(blob, filename);
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast("Görsel telefona indirildi.");
  }

  // A4 genişliğindeki sayfa ekran genişliğine ölçeklenir.
  var SHEET_WIDTH = 794;

  function sheetHero(title, meta) {
    return '<section class="sheet-hero">'
      + '<div class="sheet-logo"><img src="/yonetim/report-logo.png" alt="Kenan Metal"></div>'
      + '<div><h1>' + esc(title) + '</h1>'
      + (meta ? '<div class="sheet-meta">' + esc(meta) + '</div>' : '') + '</div></section>';
  }

  function fitSheets() {
    Array.prototype.forEach.call(document.querySelectorAll(".sheet-fit"), function (box) {
      var sheet = box.firstElementChild;
      var scale = box.clientWidth / SHEET_WIDTH;
      sheet.style.transform = "scale(" + scale + ")";
      box.style.height = Math.ceil(sheet.offsetHeight * scale) + "px";
    });
  }
  window.addEventListener("resize", fitSheets);

  // ── Stok ──
  // İki durum: "Kayıtlı" bilgisayarlarda kayıtlı stok bilgisini olduğu gibi
  // gösterir (salt okunur). "Deneme"de değerler değiştirilip hesap yapılır;
  // bu değerler yalnızca bu telefonda (localStorage) tutulur, buluta ya da
  // bilgisayarlara hiçbir zaman gönderilmez.
  var STOCK_DIAMETERS = ["127", "178", "203", "254"];
  var DEFAULT_USAGE = { "127": 13, "178": 20, "203": 24, "254": 36 };
  var KM_CASTING_TONS = 27;
  var stockState = {
    mode: load(STOCK_MODE_KEY) === "trial" ? "trial" : "saved",
    saved: null,
    savedMeta: null,
    trial: readJsonStore(STOCK_TRIAL_KEY),
    extraDays: readJsonStore(STOCK_EXTRA_KEY) || {},
    simCounts: readJsonStore(STOCK_SIM_KEY) || {},
    simSlot: load(STOCK_SIM_SLOT_KEY) || "",
    planRows: []
  };

  function readJsonStore(key) {
    try { return JSON.parse(load(key) || "null"); } catch (e) { return null; }
  }

  function normalizeStockValues(data) {
    var values = { stock: {}, usage: {}, stockBaseTime: (data && data.stockBaseTime) || "08:00" };
    STOCK_DIAMETERS.forEach(function (d) {
      var depots = data && data.stock && data.stock[d] ? data.stock[d] : [];
      values.stock[d] = [0, 1, 2].map(function (i) { var n = Number(depots[i]); return isFinite(n) && n > 0 ? n : 0; });
      var usage = data && data.usage ? Number(data.usage[d]) : NaN;
      values.usage[d] = isFinite(usage) && usage >= 0 ? usage : DEFAULT_USAGE[d];
    });
    return values;
  }

  function activeStockValues() {
    return stockState.mode === "trial" && stockState.trial ? stockState.trial : stockState.saved;
  }

  // Masaüstündeki getCurrentStockAmount ile aynı: girilen stok (+ ek gün)
  // eksi stok saatinden bu yana geçen tüketim.
  function currentStockTons(values, d, now) {
    var usage = Math.max(0, values.usage[d] || 0);
    var parts = String(values.stockBaseTime || "08:00").split(":");
    var base = new Date(now);
    base.setHours(parseInt(parts[0], 10) || 0, parseInt(parts[1], 10) || 0, 0, 0);
    var elapsedHours = Math.max(0, (now - base) / 3600000);
    var tons = values.stock[d].reduce(function (sum, kg) { return sum + Math.max(0, kg); }, 0) / 1000;
    var extra = stockState.mode === "trial" ? (Number(stockState.extraDays[d]) || 0) * usage : 0;
    return Math.max(0, tons + extra - usage * elapsedHours / 24);
  }

  function stockRow(values, d, tons, now) {
    var usage = Math.max(0, values.usage[d] || 0);
    var days = usage > 0 ? tons / usage : Infinity;
    var text = "Kullanım yok", textShort = "Kullanım yok";
    if (isFinite(days)) {
      var empty = new Date(now.getTime() + days * 24 * 3600000);
      var when = empty.toLocaleString("tr-TR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
      text = days.toFixed(2) + " gün " + when;
      textShort = days.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " gün " + when;
    }
    var level = isFinite(days) ? (days <= 2 ? "is-danger" : days <= 3 ? "is-warning" : "is-good") : "is-good";
    return { text: text, textShort: textShort, level: level, marker: level === "is-good" ? "✓" : "!" };
  }

  function kmRowsUntil(slot, d) {
    if (!slot) return 0;
    return stockState.planRows.filter(function (row) { return row.slot <= slot && row.km && row.diameter === d; }).length;
  }

  function counterHtml(kind, d, value) {
    return '<span class="stock-counter"><button type="button" data-counter="' + kind + '" data-d="' + d + '" data-step="-1" aria-label="Azalt">−</button>'
      + '<b>' + esc(value) + '</b>'
      + '<button type="button" data-counter="' + kind + '" data-d="' + d + '" data-step="1" aria-label="Artır">+</button></span>';
  }

  function loadStock() {
    return Promise.all([
      api("/api/mobile/stock"),
      api("/api/mobile/plan", { which: "kenan" }).catch(function (error) {
        if (error instanceof SessionError) throw error;
        return { plan: null };
      })
    ]).then(function (results) {
      if (currentView !== "stock") return;
      stockState.saved = normalizeStockValues(results[0]);
      stockState.savedMeta = results[0];
      stockState.planRows = parsePlanKmRows(results[1].plan);
      if (!stockState.trial) stockState.trial = JSON.parse(JSON.stringify(stockState.saved));
      var focused = document.activeElement;
      // Deneme modunda yazarken yenileme gelirse alanı ezmemek için sadece hesapları tazele.
      if (stockState.mode === "trial" && focused && focused.closest && focused.closest("#stockInputs")) {
        renderStockComputed();
        return;
      }
      renderStock();
    });
  }

  function parsePlanKmRows(plan) {
    if (!plan || !plan.rows) return [];
    var headers = plan.headers || [];
    var iSlot = headers.indexOf("Slot"), iLot = headers.indexOf("Lot");
    var iCustomer = headers.indexOf("Müşteri") >= 0 ? headers.indexOf("Müşteri") : headers.indexOf("Müşteri Kodu");
    var iDiameter = headers.indexOf("Çap");
    return plan.rows.map(function (row) {
      var customer = String(row.cells[iCustomer] == null ? "" : row.cells[iCustomer]).trim().toUpperCase();
      return {
        slot: parseInt(row.cells[iSlot], 10) || 0,
        lot: iLot >= 0 ? String(row.cells[iLot] || "") : "",
        km: customer === "KM" || customer === "KENAN METAL",
        diameter: String(row.cells[iDiameter] == null ? "" : row.cells[iDiameter])
      };
    }).filter(function (row) { return row.slot > 0; });
  }

  function renderStock() {
    var trial = stockState.mode === "trial";
    var values = activeStockValues();
    var meta = stockState.savedMeta || {};
    var html = '<div class="segmented" role="group" aria-label="Stok durumu">'
      + '<button type="button" data-stock-mode="saved" class="' + (trial ? "" : "active") + '">Kayıtlı</button>'
      + '<button type="button" data-stock-mode="trial" class="trial' + (trial ? " active" : "") + '">Deneme</button></div>';
    if (trial) {
      html += '<div class="trial-banner"><b>Deneme modu.</b> Buradaki değişiklikler yalnızca bu telefonda kalır, bilgisayarlara gitmez.'
        + '<button type="button" class="btn btn-ghost btn-sm" id="stockReset">Kayıtlı değerleri yükle</button></div>';
    } else {
      html += '<p class="hint">Bilgisayarlarda kayıtlı stok bilgisi' + (meta.updatedAt ? ' · son kayıt ' + esc(formatDate(meta.updatedAt)) + (meta.updatedBy ? ' (' + esc(meta.updatedBy) + ')' : '') : '') + '</p>';
    }

    html += '<div class="card" id="stockInputs"><div class="section-title" style="margin-top:0">Stok bilgisi (kg)</div>';
    STOCK_DIAMETERS.forEach(function (d) {
      html += '<div class="stock-item"><div class="stock-item-head"><span class="dia-badge">' + d + 'mm</span><span class="stock-total" id="stockTotal' + d + '"></span></div><div class="depots">';
      [0, 1, 2].forEach(function (i) {
        var v = values.stock[d][i];
        html += '<label class="depot"><span>Depo ' + (i + 1) + '</span>'
          + (trial
            ? '<input type="number" inputmode="numeric" min="0" step="1" data-stock="' + d + '" data-i="' + i + '" value="' + esc(v) + '">'
            : '<b>' + esc(v.toLocaleString("tr-TR")) + '</b>')
          + '</label>';
      });
      html += '</div></div>';
    });
    html += '<div class="section-title">Günlük kullanım (ton/gün)</div><div class="usage-grid">';
    STOCK_DIAMETERS.forEach(function (d) {
      html += '<label class="depot"><span>' + d + 'mm</span>'
        + (trial
          ? '<input type="number" inputmode="decimal" min="0" step="0.1" data-usage="' + d + '" value="' + esc(values.usage[d]) + '">'
          : '<b>' + esc(values.usage[d].toLocaleString("tr-TR")) + '</b>')
        + '</label>';
    });
    html += '</div><label class="depot base-time"><span>Stok saati</span>'
      + (trial ? '<input type="time" id="stockBaseTimeInput" value="' + esc(values.stockBaseTime) + '">' : '<b>' + esc(values.stockBaseTime) + '</b>')
      + '</label></div>';

    html += '<section class="stock-dark"><div class="stock-dark-title">GÜNCEL STOK</div><div id="stockNowRows"></div>'
      + '<button type="button" class="copy-icon-btn share-btn" id="shareStockNow" aria-label="Güncel stoku paylaş" title="Paylaş"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button>'
      + '<button type="button" class="copy-icon-btn" id="copyStockNow" aria-label="Güncel stoku görsel olarak kopyala" title="Stok miktarını kopyala"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></section>';

    var slotOptions = '<option value="">Dahil etme</option>' + stockState.planRows.map(function (row) {
      return '<option value="' + row.slot + '"' + (String(row.slot) === String(stockState.simSlot) ? " selected" : "") + '>Slot ' + row.slot + (row.lot ? ' · Lot ' + esc(row.lot) : '') + '</option>';
    }).join("");
    html += '<section class="stock-dark"><div class="stock-dark-title">STOK+</div>'
      + '<label class="sim-select"><span>Kaçıncı slota kadar</span><select id="stockSimSlot">' + slotOptions + '</select></label>'
      + '<div id="stockSimRows"></div>'
      + '<button type="button" class="copy-icon-btn share-btn" id="shareStockSim" aria-label="Stok simülasyonunu paylaş" title="Paylaş"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button>'
      + '<button type="button" class="copy-icon-btn" id="copyStockSim" aria-label="Stok simülasyonunu görsel olarak kopyala" title="Simülasyonu kopyala"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></section>';

    $("view").innerHTML = html;
    bindStock();
    renderStockComputed();
  }

  function renderStockComputed() {
    var values = activeStockValues();
    if (!values || !$("stockNowRows")) return;
    var trial = stockState.mode === "trial";
    var now = new Date();
    var slot = parseInt(stockState.simSlot, 10) || 0;
    if (slot && !stockState.planRows.some(function (row) { return row.slot === slot; })) slot = 0;
    var nowHtml = "", simHtml = "";
    stockState.nowRows = [];
    stockState.simRows = [];
    STOCK_DIAMETERS.forEach(function (d) {
      var totalKg = values.stock[d].reduce(function (a, b) { return a + b; }, 0);
      var totalEl = $("stockTotal" + d);
      if (totalEl) totalEl.textContent = "Toplam " + (totalKg / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " ton";
      var current = currentStockTons(values, d, now);
      var row = stockRow(values, d, current, now);
      nowHtml += '<div class="stock-line ' + row.level + '"><strong>' + d + 'mm</strong><span>' + esc(row.text) + '</span>'
        + (trial ? counterHtml("extra", d, formatHalf(stockState.extraDays[d] || 0)) : '<b class="marker">' + row.marker + '</b>') + '</div>';
      var simTons = current + ((Number(stockState.simCounts[d]) || 0) + kmRowsUntil(slot, d)) * KM_CASTING_TONS;
      var sim = stockRow(values, d, simTons, now);
      stockState.nowRows.push({ diameter: d, emptyText: row.text, level: row.level, marker: row.marker });
      // Masaüstündeki "Simülasyonu kopyala" gün sayısını 1 ondalıkla yazar.
      stockState.simRows.push({ diameter: d, emptyText: sim.textShort, level: sim.level, marker: sim.marker });
      simHtml += '<div class="stock-line ' + sim.level + '"><strong>' + d + 'mm</strong><span>' + esc(sim.text) + '</span>'
        + counterHtml("sim", d, Number(stockState.simCounts[d]) || 0) + '</div>';
    });
    $("stockNowRows").innerHTML = nowHtml;
    $("stockSimRows").innerHTML = simHtml;
  }

  function formatHalf(value) {
    var n = Number(value) || 0;
    return n % 1 === 0 ? String(n) : n.toFixed(1).replace(".", ",");
  }

  function saveTrial() { store(STOCK_TRIAL_KEY, JSON.stringify(stockState.trial)); }

  function bindStock() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-stock-mode]"), function (btn) {
      btn.addEventListener("click", function () {
        stockState.mode = btn.getAttribute("data-stock-mode");
        store(STOCK_MODE_KEY, stockState.mode);
        renderStock();
      });
    });
    var reset = $("stockReset");
    if (reset) reset.addEventListener("click", function () {
      confirmSheet("Deneme değerleri silinip bilgisayarlardaki kayıtlı değerler yüklensin mi?", "Yükle").then(function (ok) {
        if (!ok || !stockState.saved) return;
        stockState.trial = JSON.parse(JSON.stringify(stockState.saved));
        stockState.extraDays = {};
        store(STOCK_EXTRA_KEY, null);
        saveTrial();
        renderStock();
        toast("Kayıtlı değerler yüklendi.");
      });
    });
    $("stockSimSlot").addEventListener("change", function () {
      stockState.simSlot = this.value;
      store(STOCK_SIM_SLOT_KEY, this.value);
      renderStockComputed();
    });
    $("stockNowRows").addEventListener("click", onCounterClick);
    $("copyStockNow").addEventListener("click", function () {
      copyCanvasImage(createStockCanvas(stockState.nowRows, "GÜNCEL STOK"), "guncel-stok.png", "Stok miktarı görsel olarak kopyalandı.");
    });
    $("copyStockSim").addEventListener("click", function () {
      copyCanvasImage(createStockCanvas(stockState.simRows, ""), "stok-simulasyonu.png", "Simülasyon görsel olarak kopyalandı.");
    });
    $("shareStockNow").addEventListener("click", function () {
      shareCanvasImage(createStockCanvas(stockState.nowRows, "GÜNCEL STOK"), "guncel-stok.jpg");
    });
    $("shareStockSim").addEventListener("click", function () {
      shareCanvasImage(createStockCanvas(stockState.simRows, ""), "stok-simulasyonu.jpg");
    });
    $("stockSimRows").addEventListener("click", onCounterClick);
  }

  function onStockInput(event) {
    if (currentView !== "stock" || stockState.mode !== "trial") return;
    var el = event.target;
    var n = parseFloat(el.value);
    if (el.hasAttribute("data-stock")) {
      stockState.trial.stock[el.getAttribute("data-stock")][parseInt(el.getAttribute("data-i"), 10)] = isFinite(n) && n > 0 ? n : 0;
    } else if (el.hasAttribute("data-usage")) {
      stockState.trial.usage[el.getAttribute("data-usage")] = isFinite(n) && n >= 0 ? n : 0;
    } else if (el.id === "stockBaseTimeInput") {
      if (!/^\\d{1,2}:\\d{2}$/.test(el.value)) return;
      stockState.trial.stockBaseTime = el.value;
    } else {
      return;
    }
    saveTrial();
    renderStockComputed();
  }

  function onCounterClick(event) {
    var btn = event.target.closest ? event.target.closest("[data-counter]") : null;
    if (!btn) return;
    var d = btn.getAttribute("data-d");
    var step = parseInt(btn.getAttribute("data-step"), 10);
    if (btn.getAttribute("data-counter") === "extra") {
      stockState.extraDays[d] = Math.max(0, Math.round(((Number(stockState.extraDays[d]) || 0) + step * 0.5) * 10) / 10);
      store(STOCK_EXTRA_KEY, JSON.stringify(stockState.extraDays));
    } else {
      stockState.simCounts[d] = Math.max(0, (Number(stockState.simCounts[d]) || 0) + step);
      store(STOCK_SIM_KEY, JSON.stringify(stockState.simCounts));
    }
    renderStockComputed();
  }

  // ── Geçmiş dökümler ──
  function loadHistory() {
    return api("/api/mobile/history").then(function (data) {
      if (currentView !== "history") return;
      historyState.records = (data.records || []).slice().sort(function (a, b) {
        return new Date(b.completedAt || 0) - new Date(a.completedAt || 0);
      });
      historyState.shown = 60;
      var diameters = [];
      historyState.records.forEach(function (r) { var d = String(r.diameter || ""); if (d && diameters.indexOf(d) < 0) diameters.push(d); });
      diameters.sort();
      if (historyState.diameter && diameters.indexOf(historyState.diameter) < 0) historyState.diameter = "";
      $("view").innerHTML = '<div class="search">'
        + '<input id="histQuery" type="search" placeholder="Müşteri, lot, kalite ara…" value="' + esc(historyState.query) + '">'
        + '<select id="histDiameter"><option value="">Tüm çaplar</option>'
        + diameters.map(function (d) { return '<option value="' + esc(d) + '"' + (d === historyState.diameter ? " selected" : "") + '>' + esc(d) + ' mm</option>'; }).join("")
        + '</select></div><div class="subbar"><span id="histCount"></span><span>' + (data.updatedAt ? 'Güncelleme: ' + esc(formatDate(data.updatedAt)) : '') + '</span></div><div id="histList"></div>';
      $("histQuery").addEventListener("input", function () { historyState.query = this.value; historyState.shown = 60; renderHistoryList(); });
      $("histDiameter").addEventListener("change", function () { historyState.diameter = this.value; historyState.shown = 60; renderHistoryList(); });
      renderHistoryList();
    });
  }

  function renderHistoryList() {
    var query = historyState.query.trim().toLocaleLowerCase("tr-TR");
    var records = historyState.records.filter(function (r) {
      if (historyState.diameter && String(r.diameter || "") !== historyState.diameter) return false;
      if (!query) return true;
      return [r.lot, r.customer, r.quality, r.note].some(function (v) { return String(v || "").toLocaleLowerCase("tr-TR").indexOf(query) >= 0; });
    });
    $("histCount").textContent = historyState.query || historyState.diameter ? "Filtre uygulandı" : "";
    if (!records.length) {
      $("histList").innerHTML = '<div class="empty">' + (historyState.records.length ? "Aramaya uyan kayıt yok." : "Henüz tamamlanan döküm yok.") + '</div>';
      return;
    }
    // Plan Çıktısı düzeninde, A4 genişliğinde tek ve kesintisiz bir sayfa:
    // ekran genişliğine ölçeklenir, sayfalara bölünmez; aşağı kaydırdıkça
    // yeni kayıtlar eklenir.
    var headers = ["Tarih", "Lot", "Müşteri", "Çap", "Boy", "Kalite", "Analiz", "Açıklama"];
    var classes = headers.map(function (h) {
      if (h === "Analiz") return "col-left col-lines";
      if (h === "Açıklama") return "col-left col-wrap";
      return h === "Tarih" ? "col-left" : "";
    });
    var head = '<thead><tr>' + headers.map(function (h, i) {
      return '<th' + (classes[i] ? ' class="' + classes[i] + '"' : '') + '>' + esc(h) + '</th>';
    }).join("") + '</tr></thead>';
    var body = records.slice(0, historyState.shown).map(function (r) {
      var isKm = String(r.customer || "").trim().toUpperCase() === "KM";
      var rowClass = isKm ? (String(r.diameter || "") === "254" ? "km km-254" : "km") : "";
      var cells = [formatDate(r.completedAt, true), r.lot || "", r.customer || "", r.diameter || "", formatLengthMetre(r.length), r.quality || "", r.analysis || "", r.note || ""];
      return '<tr' + (rowClass ? ' class="' + rowClass + '"' : '') + '>' + cells.map(function (cell, i) {
        return '<td' + (classes[i] ? ' class="' + classes[i] + '"' : '') + '>' + esc(cell) + '</td>';
      }).join("") + '</tr>';
    }).join("");
    var hasMore = records.length > historyState.shown;
    $("histList").innerHTML = '<div class="sheet-fit"><div class="a4-page">'
      + sheetHero("Geçmiş Dökümler", records.length + " kayıt")
      + '<table class="sheet-table">' + head + '<tbody>' + body + '</tbody></table></div></div>'
      + (hasMore ? '<div class="loading" id="histMore">Yükleniyor…</div>' : '');
    fitSheets();
    watchHistoryEnd();
  }

  var historyObserver = null;
  function watchHistoryEnd() {
    if (historyObserver) { historyObserver.disconnect(); historyObserver = null; }
    var sentinel = $("histMore");
    if (!sentinel) return;
    var loadMore = function () {
      if (historyObserver) { historyObserver.disconnect(); historyObserver = null; }
      historyState.shown += 60;
      renderHistoryList();
    };
    if (!("IntersectionObserver" in window)) {
      sentinel.innerHTML = '<button type="button" class="btn btn-ghost btn-block">Daha fazla göster</button>';
      sentinel.firstChild.addEventListener("click", loadMore);
      return;
    }
    historyObserver = new IntersectionObserver(function (entries) {
      if (entries.some(function (entry) { return entry.isIntersecting; })) loadMore();
    }, { rootMargin: "600px 0px" });
    historyObserver.observe(sentinel);
  }

  // ── Kullanıcılar ──
  function loadUsers() {
    return api("/api/users/list").then(function (data) {
      if (currentView !== "users") return;
      var users = data.users || [];
      var html = '<div class="card"><form id="addUserForm" autocomplete="off">'
        + '<div class="section-title" style="margin-top:0">Yeni kullanıcı</div>'
        + '<div class="field"><label for="newUser">Kullanıcı adı</label><input id="newUser" autocapitalize="none" autocorrect="off" required></div>'
        + '<div class="field"><label for="newPass">Şifre (en az 6 karakter)</label><input id="newPass" type="password" minlength="6" autocomplete="new-password" required></div>'
        + '<div class="field"><label for="newRole">Yetki</label><select id="newRole">'
        + '<option value="viewer">Görüntüleyici — sadece görür</option>'
        + '<option value="editor">Editör — planı düzenler</option>'
        + '<option value="admin">Yönetici — her şey</option>'
        + '</select></div>'
        + '<button class="btn btn-block" type="submit" id="addUserBtn">Kullanıcı ekle</button></form></div>'
        + '<div class="section-title">Kayıtlı kullanıcılar (' + users.length + ')</div>';
      html += users.map(function (u) {
        var isSelf = user && u.username === user.username;
        return '<div class="card list-row"><div class="main">'
          + '<div class="name">' + esc(u.username)
          + '<span class="badge badge-' + esc(u.role) + '">' + esc(ROLE_LABELS[u.role] || u.role) + '</span>'
          + (isSelf ? '<span class="badge badge-you">Siz</span>' : '') + '</div>'
          + '<div class="meta">Eklenme: ' + esc(formatDate(u.created_at, true)) + (u.created_by ? ' · ' + esc(u.created_by) : '') + '</div>'
          + '</div>'
          + (isSelf ? '' : '<button type="button" class="btn btn-danger btn-sm" data-delete="' + esc(u.username) + '">Sil</button>')
          + '</div>';
      }).join("");
      $("view").innerHTML = html;
      $("addUserForm").addEventListener("submit", addUser);
      Array.prototype.forEach.call(document.querySelectorAll("[data-delete]"), function (btn) {
        btn.addEventListener("click", function () { deleteUser(btn.getAttribute("data-delete")); });
      });
    });
  }

  function addUser(event) {
    event.preventDefault();
    var username = $("newUser").value.trim();
    var password = $("newPass").value;
    var role = $("newRole").value;
    if (!username) return toast("Kullanıcı adı girin.", true);
    if (password.length < 6) return toast("Şifre en az 6 karakter olmalı.", true);
    var btn = $("addUserBtn");
    btn.disabled = true;
    api("/api/users/create", { username: username, password: password, role: role }).then(function () {
      toast(username + " eklendi.");
      return loadUsers();
    }).catch(function (error) {
      btn.disabled = false;
      handleError(error, "Kullanıcı eklenemedi.");
    });
  }

  function deleteUser(username) {
    confirmSheet('"' + username + '" kullanıcısı silinsin mi? Açık oturumları da kapanır.', "Sil").then(function (ok) {
      if (!ok) return;
      api("/api/users/delete", { username: username }).then(function () {
        toast(username + " silindi.");
        return loadUsers();
      }).catch(function (error) { handleError(error, "Kullanıcı silinemedi."); });
    });
  }

  // ── Oturumlar ──
  function loadSessions() {
    return api("/api/users/sessions").then(function (data) {
      if (currentView !== "sessions") return;
      var sessions = data.sessions || [];
      var html = '<p class="hint">Döküm Planlayıcı\\'nın şu anda açık olduğu bilgisayarlar. "Çıkış yaptır" o bilgisayardaki oturumu en geç 30 saniye içinde kapatır.</p>';
      if (!sessions.length) {
        html += '<div class="empty">Şu anda açık bir masaüstü oturumu yok.</div>';
      } else {
        html += sessions.map(function (s) {
          return '<div class="card list-row"><span class="dot"></span><div class="main">'
            + '<div class="name">' + esc(s.username) + '<span class="badge badge-' + esc(s.role) + '">' + esc(ROLE_LABELS[s.role] || s.role) + '</span></div>'
            + '<div class="meta">Giriş: ' + esc(formatDate(s.created_at)) + ' · Son sinyal: ' + esc(timeAgo(s.last_seen_at)) + '</div>'
            + '</div><button type="button" class="btn btn-danger btn-sm" data-kick="' + esc(s.username) + '">Çıkış yaptır</button></div>';
        }).join("");
      }
      $("view").innerHTML = html;
      Array.prototype.forEach.call(document.querySelectorAll("[data-kick]"), function (btn) {
        btn.addEventListener("click", function () { kickUser(btn.getAttribute("data-kick")); });
      });
    });
  }

  function kickUser(username) {
    confirmSheet('"' + username + '" kullanıcısının bilgisayardaki oturumu kapatılsın mı?', "Çıkış yaptır").then(function (ok) {
      if (!ok) return;
      api("/api/users/kick", { username: username }).then(function () {
        toast(username + " için çıkış yaptırıldı.");
        return loadSessions();
      }).catch(function (error) { handleError(error, "İşlem yapılamadı."); });
    });
  }

  // ── Aktivite ──
  function loadActivity() {
    return api("/api/mobile/audit", { limit: 200 }).then(function (data) {
      if (currentView !== "activity") return;
      var events = data.events || [];
      if (!events.length) { $("view").innerHTML = '<div class="empty">Henüz kayıtlı aktivite yok.</div>'; return; }
      $("view").innerHTML = '<div class="subbar"><span>Son ' + events.length + ' kayıt</span></div>' + events.map(function (e) {
        return '<article class="card">'
          + '<div class="row-top"><span>' + esc(e.username || "-") + (e.hostname ? ' · ' + esc(e.hostname) : '') + '</span><span>' + esc(formatDate(e.ts, true)) + '</span></div>'
          + '<div class="event-action">' + esc(ACTION_LABELS[e.action] || e.action) + '</div>'
          + (e.detail ? '<div class="event-detail">' + esc(e.detail) + '</div>' : '')
          + '</article>';
      }).join("");
    });
  }

  $("view").addEventListener("input", onStockInput);

  // ── Açılış ──
  var savedSession = readSession();
  token = savedSession.token || "";
  user = savedSession.user || null;
  $("loginRemember").checked = load(REMEMBER_KEY) !== "0";
  if (load(REMEMBERED_USER_KEY)) $("loginUser").value = load(REMEMBERED_USER_KEY);
  if (token && user) {
    startApp();
    // Rol yönetici tarafından değiştirilmiş ya da oturum kapatılmış olabilir.
    api("/api/users/whoami").then(function (data) {
      if (!user || data.role === user.role) return;
      user = { username: data.username, role: data.role };
      saveSession(Boolean(load(TOKEN_KEY)));
      startApp();
    }).catch(function () {});
  } else {
    showLogin("");
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/yonetim/sw.js").catch(function () {}); });
  }
})();
</script>
</body></html>`;
}
