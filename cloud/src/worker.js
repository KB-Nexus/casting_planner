import { mobileAppPage, mobileManifest, mobileServiceWorker, mobileImageBytes } from "./mobile-app.js";

const encoder = new TextEncoder();

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      console.error("unhandled_error", error && error.stack || String(error));
      return json({ error: "internal_error" }, 500);
    }
  },
};

async function handleRequest(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/updates/") && request.method === "GET") {
      return serveUpdate(url, env);
    }
    if (!env.VIEWER_PASSWORD || !env.UPLOAD_TOKEN || !env.SESSION_SECRET) {
      return new Response("Cloud secrets are not configured.", { status: 503 });
    }

    if (url.pathname === "/api/upload" && request.method === "POST") {
      return uploadPlan(request, env);
    }
    if (url.pathname === "/api/history-upload" && request.method === "POST") {
      return uploadHistory(request, env);
    }
    if (url.pathname === "/api/state" && request.method === "GET") {
      return getAppState(request, env);
    }
    if (url.pathname === "/api/state" && request.method === "POST") {
      return saveAppState(request, env);
    }
    if (url.pathname === "/api/state/backups" && request.method === "GET") {
      return listAppStateBackups(request, env);
    }
    if (url.pathname.startsWith("/api/state/backups/") && request.method === "GET") {
      return loadAppStateBackup(request, env, url.pathname.slice("/api/state/backups/".length));
    }
    if (url.pathname === "/api/audit" && request.method === "POST") {
      return recordAuditEvent(request, env);
    }
    if (url.pathname === "/api/audit" && request.method === "GET") {
      return listAuditEvents(request, env);
    }
    if (url.pathname === "/api/users/bootstrap" && request.method === "POST") {
      return bootstrapAdmin(request, env);
    }
    if (url.pathname === "/api/users/login" && request.method === "POST") {
      return userLogin(request, env);
    }
    if (url.pathname === "/api/users/logout" && request.method === "POST") {
      return userLogout(request, env);
    }
    if (url.pathname === "/api/users/list" && request.method === "POST") {
      return userList(request, env);
    }
    if (url.pathname === "/api/users/create" && request.method === "POST") {
      return userCreate(request, env);
    }
    if (url.pathname === "/api/users/delete" && request.method === "POST") {
      return userDelete(request, env);
    }
    if (url.pathname === "/api/users/whoami" && request.method === "POST") {
      return userWhoami(request, env);
    }
    if (url.pathname === "/api/users/sessions" && request.method === "POST") {
      return userSessions(request, env);
    }
    if (url.pathname === "/api/users/kick" && request.method === "POST") {
      return userKick(request, env);
    }
    if (url.pathname === "/admin" && request.method === "GET") {
      return html(adminPage());
    }
    if (url.pathname === "/yonetim" && request.method === "GET") {
      // Service worker kapsamı "/yonetim/" olduğu için sayfa sonda "/" ile açılmalı.
      return new Response(null, { status: 301, headers: { Location: "/yonetim/" } });
    }
    if (url.pathname === "/yonetim/" && request.method === "GET") {
      return html(mobileAppPage());
    }
    if (url.pathname === "/yonetim/manifest.webmanifest" && request.method === "GET") {
      return new Response(JSON.stringify(mobileManifest()), {
        headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }
    if (url.pathname === "/yonetim/sw.js" && request.method === "GET") {
      return new Response(mobileServiceWorker(), {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (url.pathname.startsWith("/yonetim/") && url.pathname.endsWith(".png") && request.method === "GET") {
      const bytes = mobileImageBytes(url.pathname.slice("/yonetim/".length));
      if (!bytes) return new Response("Not found", { status: 404 });
      return new Response(bytes, {
        headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
      });
    }
    if (url.pathname === "/api/mobile/plan" && request.method === "POST") {
      return mobilePlan(request, env);
    }
    if (url.pathname === "/api/mobile/history" && request.method === "POST") {
      return mobileHistory(request, env);
    }
    if (url.pathname === "/api/mobile/stock" && request.method === "POST") {
      return mobileStock(request, env);
    }
    if (url.pathname === "/api/mobile/audit" && request.method === "POST") {
      return mobileAudit(request, env);
    }
    if (url.pathname === "/api/plan" && request.method === "GET") {
      if (!(await hasValidSession(request, env))) return json({ error: "unauthorized" }, 401);
      const record = await env.DB.prepare(
        "SELECT payload, updated_at FROM current_plan WHERE id = 1"
      ).first();
      if (!record) return json({ plan: null });
      return json({ plan: JSON.parse(record.payload), updatedAt: record.updated_at });
    }
    if (url.pathname === "/api/history" && request.method === "GET") {
      if (!(await hasValidSession(request, env))) return json({ error: "unauthorized" }, 401);
      const record = await env.DB.prepare(
        "SELECT payload, updated_at FROM completed_history WHERE id = 1"
      ).first();
      if (!record) return json({ records: [], updatedAt: null });
      return json({ records: JSON.parse(record.payload), updatedAt: record.updated_at });
    }
    if (url.pathname === "/login" && request.method === "POST") {
      return login(request, env);
    }
    if (url.pathname === "/logout" && request.method === "POST") {
      return new Response(null, {
        status: 303,
        headers: {
          Location: "/",
          "Set-Cookie": "casting_plan_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
        },
      });
    }
    if (url.pathname === "/" && request.method === "GET") {
      const authenticated = await hasValidSession(request, env);
      return html(authenticated ? planPage() : loginPage());
    }
    return new Response("Not found", { status: 404 });
}

async function serveUpdate(url, env) {
  const key = decodeURIComponent(url.pathname.slice("/updates/".length));
  if (!key || key.includes("..") || key.includes("\\") || key.startsWith("/")) {
    return new Response("Not found", { status: 404 });
  }
  const object = await env.UPDATES.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", key === "latest.yml"
    ? "no-cache, no-store, must-revalidate"
    : "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  if (key.endsWith(".yml")) headers.set("Content-Type", "text/yaml; charset=utf-8");
  if (key.endsWith(".exe")) headers.set("Content-Type", "application/vnd.microsoft.portable-executable");
  return new Response(object.body, { headers });
}

async function uploadHistory(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!(await secureEqual(authorization, `Bearer ${env.UPLOAD_TOKEN || ""}`))) {
    return json({ error: "unauthorized" }, 401);
  }
  // Yükleme anahtarı kurulum dosyasının içinde olduğundan tek başına yeterli
  // değildir: giriş yapmış bir masaüstü düzenleyici oturumu da gerekir.
  const uploadAuth = await requireSessionFromRequest(request, env, "editor");
  if (uploadAuth.error) return uploadAuth.error;
  const clientIp = getClientIp(request);
  if (await isWriteRateLimited(env, clientIp)) return json({ error: "rate_limited" }, 429);
  await recordWriteAttempt(env, clientIp);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!Array.isArray(body.records)) return json({ error: "invalid_payload" }, 400);
  const payload = JSON.stringify(body.records);
  if (payload.length > 2_000_000) return json({ error: "payload_too_large" }, 413);
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO completed_history (id, payload, updated_at)
    VALUES (1, ?1, ?2)
    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
  `).bind(payload, updatedAt).run();
  return json({ ok: true, updatedAt });
}

async function uploadPlan(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!(await secureEqual(authorization, `Bearer ${env.UPLOAD_TOKEN || ""}`))) {
    return json({ error: "unauthorized" }, 401);
  }
  const uploadAuth = await requireSessionFromRequest(request, env, "editor");
  if (uploadAuth.error) return uploadAuth.error;
  const clientIp = getClientIp(request);
  if (await isWriteRateLimited(env, clientIp)) return json({ error: "rate_limited" }, 429);
  await recordWriteAttempt(env, clientIp);
  let plan;
  try {
    plan = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!isValidPlan(plan)) return json({ error: "invalid_plan" }, 400);
  const payload = JSON.stringify(plan);
  if (payload.length > 1_000_000) return json({ error: "plan_too_large" }, 413);
  const updatedAt = new Date().toISOString();
  const table = planTableFor(plan.source);
  await env.DB.prepare(`
    INSERT INTO ${table} (id, payload, updated_at)
    VALUES (1, ?1, ?2)
    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
  `).bind(payload, updatedAt).run();
  return json({ ok: true, updatedAt });
}

// Masaüstü Fason modundayken gönderilen plan ayrı tabloda tutulur; Kenan
// planının (current_plan) ve "/" görüntüleme sayfasının yerine geçmez.
function planTableFor(source) {
  return source === "fason" ? "fason_plan" : "current_plan";
}

// D1'de tek satır en çok ~2 MB olabilir; daha büyük kayıt veritabanı
// hatasıyla düşmek yerine anlaşılır biçimde (413) reddedilir.
const MAX_APP_STATE_BYTES = 1_950_000;
const MAX_APP_STATE_BACKUPS = 30;
const APP_STATE_BACKUP_MIN_INTERVAL_MS = 5 * 60 * 1000;
const DAILY_SNAPSHOT_KEEP_DAYS = 90;
const BEFORE_DELETE_SNAPSHOT_KEEP = 60;
// Geçmiş Dökümler'den tek kayıtta bu kadar veya daha fazla kayıt çıkarılırsa
// önceki hal ayrıca saklanır (tek döküm onayını geri almak 1 kayıt çıkarır).
const HISTORY_DROP_SNAPSHOT_THRESHOLD = 2;

// Gün, Türkiye saatine göre (UTC+3) belirlenir.
function turkeyDayStamp(date) {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function requireUploadAuth(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  return secureEqual(authorization, `Bearer ${env.UPLOAD_TOKEN || ""}`);
}

function makeStamp(date) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

async function getAppState(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const auth = await requireSessionFromRequest(request, env, "viewer");
  if (auth.error) return auth.error;
  const record = await env.DB.prepare(
    "SELECT payload, version, updated_at FROM app_state WHERE id = 1"
  ).first();
  if (!record) return json({ payload: null, version: 0, updatedAt: null });
  return json({ payload: JSON.parse(record.payload), version: record.version, updatedAt: record.updated_at });
}

async function saveAppState(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const clientIp = getClientIp(request);
  if (await isWriteRateLimited(env, clientIp)) return json({ error: "rate_limited" }, 429);
  await recordWriteAttempt(env, clientIp);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const { payload, expectedVersion, username, hostname } = body || {};
  if (payload === undefined || typeof expectedVersion !== "number") {
    return json({ error: "invalid_payload" }, 400);
  }
  // Rol kontrolü zorunlu: sessionToken eksikse de reddedilir. Eskiden token
  // gönderilmediğinde bu kontrol tamamen atlanıyordu — bu da paylaşılan
  // upload token'ına sahip herhangi bir istemcinin (dolayısıyla görüntüleyici
  // rolündeki bir kullanıcının da) rol kontrolünü hiç görmeden yazabilmesine
  // yol açıyordu.
  const auth = await requireSession(request, env, body, "editor", { disallowConsole: true });
  if (auth.error) return auth.error;
  const payloadText = JSON.stringify(payload);
  const payloadBytes = new TextEncoder().encode(payloadText).length;
  if (payloadBytes > MAX_APP_STATE_BYTES) {
    return json({ error: "payload_too_large", sizeBytes: payloadBytes, maxBytes: MAX_APP_STATE_BYTES }, 413);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const current = await env.DB.prepare(
    "SELECT version, json_array_length(payload, '$.completedCastings') AS historyCount FROM app_state WHERE id = 1"
  ).first();
  const currentVersion = current ? current.version : 0;
  if (currentVersion !== expectedVersion) {
    return json({ error: "version_conflict", currentVersion }, 409);
  }

  // Toplu silme freni: Geçmiş Dökümler'den birden çok kayıt çıkıyorsa,
  // üzerine yazılmadan önceki hal ayrı ve uzun süreli saklanır.
  const previousHistoryCount = current && Number.isInteger(current.historyCount) ? current.historyCount : null;
  const nextHistoryCount = payload && Array.isArray(payload.completedCastings) ? payload.completedCastings.length : null;
  if (previousHistoryCount !== null && nextHistoryCount !== null &&
      previousHistoryCount - nextHistoryCount >= HISTORY_DROP_SNAPSHOT_THRESHOLD) {
    await saveSnapshotFromCurrentState(env, "before-delete", `before-delete_${makeStamp(now)}_v${currentVersion}`, nowIso);
  }

  const nextVersion = currentVersion + 1;
  const updateResult = await env.DB.prepare(`
    INSERT INTO app_state (id, payload, version, updated_at, updated_by_username, updated_by_hostname)
    VALUES (1, ?1, 1, ?2, ?3, ?4)
    ON CONFLICT(id) DO UPDATE SET
      payload = excluded.payload,
      version = ?5,
      updated_at = excluded.updated_at,
      updated_by_username = excluded.updated_by_username,
      updated_by_hostname = excluded.updated_by_hostname
    WHERE app_state.version = ?6
  `).bind(payloadText, nowIso, username || null, hostname || null, nextVersion, currentVersion).run();

  if (!updateResult.meta || updateResult.meta.changes === 0) {
    return json({ error: "version_conflict", currentVersion }, 409);
  }

  await maybeCreateAppStateBackup(env, payloadText, nextVersion, username, hostname, nowIso);
  // Günün ilk kaydı uzun süreli günlük yedek olur (veri sunucuda kopyalanır).
  await saveSnapshotFromCurrentState(env, "daily", `daily_${turkeyDayStamp(now)}`, nowIso);

  return json({ version: nextVersion, updatedAt: nowIso, sizeBytes: payloadBytes });
}

// app_state'in o anki halini, veriyi worker'a çekmeden doğrudan
// veritabanında kopyalar. Aynı damga varsa hiçbir şey yapmaz. Yedek
// alınamaması asıl kaydı asla engellemez.
async function saveSnapshotFromCurrentState(env, kind, stamp, nowIso) {
  try {
    const dailyCutoff = new Date(Date.parse(nowIso) - DAILY_SNAPSHOT_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO app_state_snapshot (kind, stamp, payload, version, history_count, created_at, created_by_username, created_by_hostname)
        SELECT ?1, ?2, payload, version, json_array_length(payload, '$.completedCastings'), ?3, updated_by_username, updated_by_hostname
        FROM app_state
        WHERE id = 1 AND NOT EXISTS (SELECT 1 FROM app_state_snapshot WHERE stamp = ?2)
      `).bind(kind, stamp, nowIso),
      env.DB.prepare("DELETE FROM app_state_snapshot WHERE kind = 'daily' AND created_at < ?1").bind(dailyCutoff),
      env.DB.prepare(`
        DELETE FROM app_state_snapshot WHERE kind = 'before-delete' AND id NOT IN (
          SELECT id FROM app_state_snapshot WHERE kind = 'before-delete' ORDER BY id DESC LIMIT ?1
        )
      `).bind(BEFORE_DELETE_SNAPSHOT_KEEP),
    ]);
  } catch (error) {
    console.warn("Uzun süreli yedek alınamadı:", error && error.message);
  }
}

async function maybeCreateAppStateBackup(env, payloadText, version, username, hostname, nowIso) {
  const last = await env.DB.prepare(
    "SELECT created_at FROM app_state_backup ORDER BY id DESC LIMIT 1"
  ).first();
  if (last && last.created_at && (Date.parse(nowIso) - Date.parse(last.created_at)) < APP_STATE_BACKUP_MIN_INTERVAL_MS) {
    return;
  }
  const stamp = makeStamp(new Date(nowIso));
  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO app_state_backup (stamp, payload, version, created_at, created_by_username, created_by_hostname)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    `).bind(stamp, payloadText, version, nowIso, username || null, hostname || null),
    env.DB.prepare(`
      DELETE FROM app_state_backup WHERE id NOT IN (
        SELECT id FROM app_state_backup ORDER BY id DESC LIMIT ?1
      )
    `).bind(MAX_APP_STATE_BACKUPS),
  ]);
}

async function listAppStateBackups(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const auth = await requireSessionFromRequest(request, env, "admin");
  if (auth.error) return auth.error;
  const { results } = await env.DB.prepare(`
    SELECT stamp, created_at, created_by_username, created_by_hostname, length(payload) as sizeBytes
    FROM app_state_backup ORDER BY id DESC LIMIT ?1
  `).bind(MAX_APP_STATE_BACKUPS).all();
  let snapshots = [];
  try {
    const snapshotRows = await env.DB.prepare(`
      SELECT kind, stamp, created_at, created_by_username, created_by_hostname, history_count, length(payload) as sizeBytes
      FROM app_state_snapshot ORDER BY id DESC
    `).all();
    snapshots = snapshotRows.results || [];
  } catch { /* tablo henüz yoksa yalnızca kısa süreli yedekler listelenir */ }
  return json({
    backups: (results || []).map(row => ({
      kind: "recent",
      stamp: row.stamp,
      createdAt: row.created_at,
      username: row.created_by_username,
      hostname: row.created_by_hostname,
      sizeBytes: row.sizeBytes,
    })).concat(snapshots.map(row => ({
      kind: row.kind,
      stamp: row.stamp,
      createdAt: row.created_at,
      username: row.created_by_username,
      hostname: row.created_by_hostname,
      historyCount: row.history_count,
      sizeBytes: row.sizeBytes,
    }))),
  });
}

async function loadAppStateBackup(request, env, rawStamp) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const auth = await requireSessionFromRequest(request, env, "admin");
  if (auth.error) return auth.error;
  const stamp = decodeURIComponent(rawStamp || "");
  if (!stamp) return json({ error: "not_found" }, 404);
  const table = /^(daily|before-delete)_/.test(stamp) ? "app_state_snapshot" : "app_state_backup";
  const record = await env.DB.prepare(
    `SELECT payload, version, created_at, created_by_username, created_by_hostname FROM ${table} WHERE stamp = ?1 ORDER BY id DESC LIMIT 1`
  ).bind(stamp).first();
  if (!record) return json({ error: "not_found" }, 404);
  return json({
    payload: JSON.parse(record.payload),
    version: record.version,
    createdAt: record.created_at,
    username: record.created_by_username,
    hostname: record.created_by_hostname,
  });
}

const MAX_AUDIT_LOG_ROWS = 5000;

async function recordAuditEvent(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const { username, hostname, action, detail } = body || {};
  if (!action || typeof action !== "string" || action.length > 100) {
    return json({ error: "invalid_payload" }, 400);
  }
  const detailText = detail === undefined || detail === null ? null : String(detail).slice(0, 2000);
  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO audit_log (ts, username, hostname, action, detail)
      VALUES (?1, ?2, ?3, ?4, ?5)
    `).bind(nowIso, username || null, hostname || null, action, detailText),
    env.DB.prepare(`
      DELETE FROM audit_log WHERE id NOT IN (
        SELECT id FROM audit_log ORDER BY id DESC LIMIT ?1
      )
    `).bind(MAX_AUDIT_LOG_ROWS),
  ]);
  return json({ ok: true, ts: nowIso });
}

// Masaüstü uygulaması kendi işlemlerini /api/audit ile kaydeder. Mobil
// yönetim uygulamasından yapılan kullanıcı/oturum işlemleri ise burada,
// sunucu tarafında kaydedilir (telefonda upload-token'ı bulunmaz).
const MOBILE_AUDIT_HOSTNAME = "Mobil uygulama";

async function recordMobileAudit(env, session, action, detail) {
  if (!session || session.purpose !== "mobile") return;
  try {
    const nowIso = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO audit_log (ts, username, hostname, action, detail)
        VALUES (?1, ?2, ?3, ?4, ?5)
      `).bind(nowIso, session.username || null, MOBILE_AUDIT_HOSTNAME, action, detail ? String(detail).slice(0, 2000) : null),
      env.DB.prepare(`
        DELETE FROM audit_log WHERE id NOT IN (
          SELECT id FROM audit_log ORDER BY id DESC LIMIT ?1
        )
      `).bind(MAX_AUDIT_LOG_ROWS),
    ]);
  } catch (error) {
    console.error("mobile_audit_failed", error && error.message);
  }
}

async function readAuditEvents(env, limit) {
  const { results } = await env.DB.prepare(`
    SELECT ts, username, hostname, action, detail FROM audit_log ORDER BY id DESC LIMIT ?1
  `).bind(limit).all();
  return (results || []).map(row => ({
    ts: row.ts,
    username: row.username,
    hostname: row.hostname,
    action: row.action,
    detail: row.detail,
  }));
}

async function listAuditEvents(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const auth = await requireSessionFromRequest(request, env, "admin");
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get("limit") || "200", 10) || 200));
  return json({ events: await readAuditEvents(env, limit) });
}

// ── Mobil yönetim uygulaması (/yonetim) veri uçları ─────────────────────
// Gövdede sessionToken taşır; mobil, konsol ya da masaüstü oturumu kabul
// edilir. Yalnızca okuma yapar — üretim planı burada değiştirilemez.
async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function mobilePlan(request, env) {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const auth = await requireSession(request, env, body, "viewer");
  if (auth.error) return auth.error;
  const table = planTableFor(body.which);
  const record = await env.DB.prepare(
    `SELECT payload, updated_at FROM ${table} WHERE id = 1`
  ).first();
  if (!record) return json({ plan: null, updatedAt: null });
  return json({ plan: JSON.parse(record.payload), updatedAt: record.updated_at });
}

// Bilgisayarlarda kayıtlı stok bilgisi (depo kg'ları, günlük kullanım, stok
// saati). Uygulama verisinin (app_state) yalnızca bu alt kümesi okunur;
// telefon bu değerleri değiştiremez.
const MOBILE_STOCK_DIAMETERS = ["127", "178", "203", "254"];

function extractStockSettings(settings) {
  const source = settings && typeof settings === "object" ? settings : {};
  const number = value => {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const stock = {};
  const usage = {};
  MOBILE_STOCK_DIAMETERS.forEach(diameter => {
    stock[diameter] = [1, 2, 3].map(index => number(source[`stock${diameter}_${index}`]));
    usage[diameter] = number(source[`usage${diameter}`]);
  });
  const baseTime = /^\d{1,2}:\d{2}$/.test(String(source.stockBaseTime || "")) ? source.stockBaseTime : null;
  return { stock, usage, stockBaseTime: baseTime };
}

async function mobileStock(request, env) {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const auth = await requireSession(request, env, body, "viewer");
  if (auth.error) return auth.error;
  const record = await env.DB.prepare(
    "SELECT json_extract(payload, '$.settings') AS settings, updated_at, updated_by_username FROM app_state WHERE id = 1"
  ).first();
  let settings = null;
  try {
    settings = record && record.settings ? JSON.parse(record.settings) : null;
  } catch {
    settings = null;
  }
  return json({
    ...extractStockSettings(settings),
    updatedAt: record ? record.updated_at : null,
    updatedBy: record ? record.updated_by_username : null,
  });
}

async function mobileHistory(request, env) {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const auth = await requireSession(request, env, body, "viewer");
  if (auth.error) return auth.error;
  const record = await env.DB.prepare(
    "SELECT payload, updated_at FROM completed_history WHERE id = 1"
  ).first();
  if (!record) return json({ records: [], updatedAt: null });
  return json({ records: JSON.parse(record.payload), updatedAt: record.updated_at });
}

async function mobileAudit(request, env) {
  const body = await readJsonBody(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const limit = Math.min(500, Math.max(1, parseInt(body.limit, 10) || 200));
  return json({ events: await readAuditEvents(env, limit) });
}

const ROLE_RANK = { viewer: 0, editor: 1, admin: 2 };
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// İstemci her 30 saniyede bir "buradayım" sinyali gönderiyor (bkz. main.js
// startSessionCheck). Ağ gecikmesi/aksama payı bırakmak için 3 katı kullanılıyor.
const SESSION_ACTIVE_WINDOW_MS = 90 * 1000;
// Cloudflare Workers'ın WebCrypto PBKDF2 uygulaması 100.000'in üzerindeki
// iterasyon sayılarını reddediyor (NotSupportedError) — bu yüzden bu değer
// sabit 100000'de tutulmalı, OWASP'ın önerdiği daha yüksek değerlere
// çıkarılamıyor. (Denendi ve tüm girişleri kırdığı görüldü.)
const PBKDF2_ITERATIONS = 100000;
const LOGIN_RATE_LIMIT_MAX_FAILS = 15;
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
// Yazma uçları (upload/history-upload/state) sadece paylaşılan upload-token'ı
// ile korunuyordu, deneme sayısı hiç sınırlanmıyordu. Token sızarsa sınırsız
// istek/DoS riski oluşturuyordu. login_attempts tablosunu "write:" önekiyle
// ayrı bir isim alanı olarak yeniden kullanıyoruz (yeni tablo/migration
// gerektirmez), böylece login sayaçlarıyla karışmaz.
// Ofis NAT'i arkasında birden fazla masaüstü istemcisi aynı IP'yi paylaşabilir,
// bu yüzden eşik bilinçli olarak yüksek tutuldu — amaç normal kullanımı değil
// sızmış token ile yapılan otomatik/sınırsız isteği durdurmak.
const WRITE_RATE_LIMIT_MAX = 300;
const WRITE_RATE_LIMIT_WINDOW_MS = 60 * 1000;

function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

async function hashPassword(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), { name: "PBKDF2" }, false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return { hash: bytesToHex(new Uint8Array(bits)), salt: bytesToHex(salt), iterations };
}

// Giriş denemesi hız sınırlama: kimliğe (genelde IP) göre son
// LOGIN_RATE_LIMIT_WINDOW_MS içindeki başarısız deneme sayısını izler.
async function isRateLimited(env, identifier) {
  if (!identifier) return false;
  const row = await env.DB.prepare(
    "SELECT fail_count, last_fail_at FROM login_attempts WHERE identifier = ?1"
  ).bind(identifier).first();
  if (!row) return false;
  if (Date.now() - Date.parse(row.last_fail_at) > LOGIN_RATE_LIMIT_WINDOW_MS) return false;
  return row.fail_count >= LOGIN_RATE_LIMIT_MAX_FAILS;
}

async function recordLoginFailure(env, identifier) {
  if (!identifier) return;
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(
    "SELECT fail_count, last_fail_at FROM login_attempts WHERE identifier = ?1"
  ).bind(identifier).first();
  const expired = row && (Date.now() - Date.parse(row.last_fail_at) > LOGIN_RATE_LIMIT_WINDOW_MS);
  const nextCount = (!row || expired) ? 1 : row.fail_count + 1;
  await env.DB.prepare(`
    INSERT INTO login_attempts (identifier, fail_count, first_fail_at, last_fail_at)
    VALUES (?1, ?2, ?3, ?3)
    ON CONFLICT(identifier) DO UPDATE SET
      fail_count = ?2,
      first_fail_at = CASE WHEN ?4 THEN ?3 ELSE login_attempts.first_fail_at END,
      last_fail_at = ?3
  `).bind(identifier, nextCount, nowIso, (!row || expired) ? 1 : 0).run();
}

async function clearLoginAttempts(env, identifier) {
  if (!identifier) return;
  await env.DB.prepare("DELETE FROM login_attempts WHERE identifier = ?1").bind(identifier).run();
}

// Yazma uçları için genel istek hız sınırlama (başarı/başarısızlık fark
// etmeksizin her istekte sayaç artar) — login_attempts tablosunu "write:"
// önekli ayrı bir isim alanı olarak kullanır.
async function isWriteRateLimited(env, clientIp) {
  const identifier = `write:${clientIp}`;
  const row = await env.DB.prepare(
    "SELECT fail_count, last_fail_at FROM login_attempts WHERE identifier = ?1"
  ).bind(identifier).first();
  if (!row) return false;
  if (Date.now() - Date.parse(row.last_fail_at) > WRITE_RATE_LIMIT_WINDOW_MS) return false;
  return row.fail_count >= WRITE_RATE_LIMIT_MAX;
}

async function recordWriteAttempt(env, clientIp) {
  const identifier = `write:${clientIp}`;
  const nowIso = new Date().toISOString();
  const row = await env.DB.prepare(
    "SELECT fail_count, last_fail_at FROM login_attempts WHERE identifier = ?1"
  ).bind(identifier).first();
  const expired = row && (Date.now() - Date.parse(row.last_fail_at) > WRITE_RATE_LIMIT_WINDOW_MS);
  const nextCount = (!row || expired) ? 1 : row.fail_count + 1;
  await env.DB.prepare(`
    INSERT INTO login_attempts (identifier, fail_count, first_fail_at, last_fail_at)
    VALUES (?1, ?2, ?3, ?3)
    ON CONFLICT(identifier) DO UPDATE SET
      fail_count = ?2,
      first_fail_at = CASE WHEN ?4 THEN ?3 ELSE login_attempts.first_fail_at END,
      last_fail_at = ?3
  `).bind(identifier, nextCount, nowIso, (!row || expired) ? 1 : 0).run();
}

function getClientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function getSession(env, token) {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const session = await env.DB.prepare(
    "SELECT token, user_id, username, role, expires_at, purpose FROM user_sessions WHERE token = ?1"
  ).bind(token).first();
  if (!session || session.expires_at < nowIso) return null;
  await env.DB.prepare("UPDATE user_sessions SET last_seen_at = ?1 WHERE token = ?2").bind(nowIso, token).run();
  return session;
}

// Oturum türleri (user_sessions.purpose):
//   NULL      -> masaüstü uygulaması. "Aynı anda tek yazar" kuralı yalnızca
//                bunlara uygulanır; Oturumlar listesi ve "çıkış yaptır" da
//                yalnızca bunları kapsar.
//   'console' -> /admin tarayıcı konsolu.
//   'mobile'  -> /yonetim mobil yönetim uygulaması (PWA).
// Masaüstü dışı oturumlar masaüstü oturumunu düşürmez ve uygulama verisini
// (app_state) okuyup yazamaz — çalınmış bir tarayıcı/telefon oturumu üretim
// verisini değiştiremez.
const NON_DESKTOP_SESSION_PURPOSES = ["console", "mobile"];

function resolveSessionPurpose(value) {
  return NON_DESKTOP_SESSION_PURPOSES.includes(value) ? value : null;
}

// disallowConsole=true olan çağrılar masaüstü dışı (konsol/mobil) oturumları reddeder.
async function requireSession(request, env, body, minRole = "viewer", { disallowConsole = false } = {}) {
  const session = await getSession(env, body && body.sessionToken);
  if (!session) return { error: json({ error: "session_expired" }, 401) };
  if (disallowConsole && session.purpose) {
    return { error: json({ error: "forbidden_role" }, 403) };
  }
  if ((ROLE_RANK[session.role] ?? -1) < (ROLE_RANK[minRole] ?? 0)) {
    return { error: json({ error: "forbidden_role" }, 403) };
  }
  return { session };
}

// GET uçları için: gövde taşıyamayan isteklerde oturum token'ı
// 'X-Session-Token' başlığından okunur. Paylaşılan upload-token'ı ele geçiren
// ama geçerli bir kullanıcı oturumu olmayan biri artık state/backup/audit
// verisini okuyamaz — sadece rolü yeterli, gerçek bir oturumu olan istemciler.
// Bu uçlar hep masaüstü istemcisinden çağrıldığı için konsol/mobil oturumları
// kabul etmiyoruz.
async function requireSessionFromRequest(request, env, minRole = "viewer") {
  const token = request.headers.get("X-Session-Token") || "";
  const session = await getSession(env, token);
  if (!session) return { error: json({ error: "session_expired" }, 401) };
  if (session.purpose) {
    return { error: json({ error: "forbidden_role" }, 403) };
  }
  if ((ROLE_RANK[session.role] ?? -1) < (ROLE_RANK[minRole] ?? 0)) {
    return { error: json({ error: "forbidden_role" }, 403) };
  }
  return { session };
}

async function bootstrapAdmin(request, env) {
  if (!(await requireUploadAuth(request, env))) return json({ error: "unauthorized" }, 401);
  const count = await env.DB.prepare("SELECT COUNT(*) as c FROM users").first();
  if (count && count.c > 0) return json({ error: "already_bootstrapped" }, 409);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const username = String(body && body.username || "").trim();
  const password = String(body && body.password || "");
  if (!username || password.length < 6) return json({ error: "invalid_payload" }, 400);
  const { hash, salt, iterations } = await hashPassword(password);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO users (username, password_hash, password_salt, password_iterations, role, created_at, created_by)
    VALUES (?1, ?2, ?3, ?4, 'admin', ?5, 'bootstrap')
  `).bind(username, hash, salt, iterations, nowIso).run();
  return json({ ok: true });
}

// Kullanıcı adı var olsun ya da olmasın aynı miktarda iş yapılır (dummy hash),
// böylece yanıt süresinden kullanıcı adının kayıtlı olup olmadığı anlaşılamaz.
const DUMMY_PASSWORD_SALT = "00000000000000000000000000000000";
const DUMMY_PASSWORD_ITERATIONS = 100000;

async function userLogin(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const clientIp = getClientIp(request);
  if (await isRateLimited(env, clientIp)) {
    return json({ error: "rate_limited" }, 429);
  }
  const username = String(body && body.username || "").trim();
  const password = String(body && body.password || "");
  if (!username || !password) return json({ error: "invalid_payload" }, 400);
  const user = await env.DB.prepare(
    "SELECT id, username, password_hash, password_salt, password_iterations, role FROM users WHERE username = ?1"
  ).bind(username).first();
  if (!user) {
    // Var olmayan kullanıcı için de gerçek bir PBKDF2 türetmesi çalıştır —
    // yoksa yanıt süresi kullanıcı adının var/yok olduğunu ele verir.
    await hashPassword(password, DUMMY_PASSWORD_SALT, DUMMY_PASSWORD_ITERATIONS);
    await recordLoginFailure(env, clientIp);
    return json({ error: "invalid_credentials" }, 401);
  }
  const { hash } = await hashPassword(password, user.password_salt, user.password_iterations || 100000);
  if (!(await secureEqual(hash, user.password_hash))) {
    await recordLoginFailure(env, clientIp);
    return json({ error: "invalid_credentials" }, 401);
  }
  await clearLoginAttempts(env, clientIp);
  if ((user.password_iterations || 100000) < PBKDF2_ITERATIONS) {
    // Şifre doğru girildi — bu fırsatta hash'i güncel iterasyon sayısına yükselt.
    const upgraded = await hashPassword(password);
    await env.DB.prepare(
      "UPDATE users SET password_hash = ?1, password_salt = ?2, password_iterations = ?3 WHERE id = ?4"
    ).bind(upgraded.hash, upgraded.salt, upgraded.iterations, user.id).run();
  }
  const purpose = resolveSessionPurpose(body && body.purpose);
  const nowIso = new Date().toISOString();
  if (!purpose && (user.role === "admin" || user.role === "editor")) {
    // Yazma yetkili hiyerarşi: yönetici > editör. Yönetici GERÇEKTEN açıkken
    // (son birkaç dakika içinde "buradayım" sinyali göndermiş) hiç kimse
    // (başka bir yönetici ya da bir editör) giriş yapamaz — girişi tamamen
    // reddedip net bir uyarı veriyoruz. Uygulama penceresi kapatılınca
    // sunucudaki kayıt silinmediği için (30 günlük "beni hatırla" süresi)
    // salt "süresi dolmamış" değil, "son görülme" zamanına bakılıyor.
    const activeSince = new Date(Date.now() - SESSION_ACTIVE_WINDOW_MS).toISOString();
    const activeAdmin = await env.DB.prepare(
      "SELECT username FROM user_sessions WHERE role = 'admin' AND purpose IS NULL AND expires_at > ?1 AND last_seen_at >= ?2 LIMIT 1"
    ).bind(nowIso, activeSince).first();
    if (activeAdmin) {
      if (user.role === "admin" && activeAdmin.username === user.username) {
        return json({ error: "already_logged_in" }, 409);
      }
      return json({ error: "admin_active" }, 409);
    }
    // Yönetici pasifse (ya da hiç yoksa): yönetici girişi tüm editör
    // oturumlarını düşürür; editör girişi ise sadece diğer editörleri düşürür.
    // Görüntüleyiciler zaten veri değiştiremediği için hem atılmazlar hem de
    // kimseyi atmazlar.
    const victims = await env.DB.prepare(
      "SELECT token FROM user_sessions WHERE role = 'editor' AND purpose IS NULL"
    ).all();
    await recordRevocations(env, (victims.results || []).map(r => r.token), "other_login");
    await env.DB.prepare(
      "DELETE FROM user_sessions WHERE role IN ('admin','editor') AND purpose IS NULL"
    ).run();
  }
  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(`
    INSERT INTO user_sessions (token, user_id, username, role, created_at, expires_at, last_seen_at, purpose)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?5, ?7)
  `).bind(token, user.id, user.username, user.role, nowIso, expiresAt, purpose).run();
  return json({ token, username: user.username, role: user.role, expiresAt });
}

const REVOCATION_REASON_TEXT = {
  other_login: "Hesabınızla başka bir yerden giriş yapıldığı için oturumunuz kapatıldı.",
  admin_kick: "Yönetici tarafından oturumunuz kapatıldı.",
};

async function recordRevocations(env, tokens, reason) {
  if (!tokens.length) return;
  const nowIso = new Date().toISOString();
  const pruneBefore = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const statements = tokens.map(token =>
    env.DB.prepare(
      "INSERT INTO session_revocations (token, reason, revoked_at) VALUES (?1, ?2, ?3) " +
      "ON CONFLICT(token) DO UPDATE SET reason = excluded.reason, revoked_at = excluded.revoked_at"
    ).bind(token, reason, nowIso)
  );
  statements.push(env.DB.prepare("DELETE FROM session_revocations WHERE revoked_at < ?1").bind(pruneBefore));
  await env.DB.batch(statements);
}

async function userWhoami(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const token = body && body.sessionToken;
  const session = await getSession(env, token);
  if (!session) {
    const revocation = token
      ? await env.DB.prepare("SELECT reason FROM session_revocations WHERE token = ?1").bind(token).first()
      : null;
    const reasonCode = revocation ? revocation.reason : null;
    return json({
      error: "session_expired",
      reason: reasonCode,
      reasonText: REVOCATION_REASON_TEXT[reasonCode] || "Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.",
    }, 401);
  }
  return json({ username: session.username, role: session.role });
}

async function userSessions(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const nowIso = new Date().toISOString();
  const activeSince = new Date(Date.now() - SESSION_ACTIVE_WINDOW_MS).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT username, role, created_at, expires_at, last_seen_at FROM user_sessions
     WHERE expires_at > ?1 AND purpose IS NULL AND last_seen_at >= ?2
     ORDER BY CASE role WHEN 'admin' THEN 2 WHEN 'editor' THEN 1 ELSE 0 END DESC, created_at ASC`
  ).bind(nowIso, activeSince).all();
  return json({ sessions: results || [] });
}

async function userKick(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const username = String(body.username || "").trim();
  if (!username) return json({ error: "invalid_payload" }, 400);
  // Kendi konsol oturumunu ve kendi token'ını asla silme — aksi halde işlemi
  // yapan yönetici de kendini dışarı atmış olur.
  const victims = await env.DB.prepare(
    "SELECT token FROM user_sessions WHERE username = ?1 AND purpose IS NULL AND token != ?2"
  ).bind(username, auth.session.token).all();
  await recordRevocations(env, (victims.results || []).map(r => r.token), "admin_kick");
  await env.DB.prepare(
    "DELETE FROM user_sessions WHERE username = ?1 AND purpose IS NULL AND token != ?2"
  ).bind(username, auth.session.token).run();
  await recordMobileAudit(env, auth.session, "kick:session", username);
  return json({ ok: true });
}

async function userLogout(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  if (body && body.sessionToken) {
    await env.DB.prepare("DELETE FROM user_sessions WHERE token = ?1").bind(body.sessionToken).run();
  }
  return json({ ok: true });
}

async function userList(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const { results } = await env.DB.prepare(
    "SELECT username, role, created_at, created_by FROM users ORDER BY created_at ASC"
  ).all();
  return json({ users: results || [] });
}

async function userCreate(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  const role = ["viewer", "editor", "admin"].includes(body.role) ? body.role : "viewer";
  if (!username || password.length < 6) return json({ error: "invalid_payload" }, 400);
  const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(username).first();
  if (existing) return json({ error: "username_taken" }, 409);
  const { hash, salt, iterations } = await hashPassword(password);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO users (username, password_hash, password_salt, password_iterations, role, created_at, created_by)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
  `).bind(username, hash, salt, iterations, role, nowIso, auth.session.username).run();
  await recordMobileAudit(env, auth.session, "add:user", `${username} (${role})`);
  return json({ ok: true });
}

async function userDelete(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const auth = await requireSession(request, env, body, "admin");
  if (auth.error) return auth.error;
  const username = String(body.username || "").trim();
  if (!username) return json({ error: "invalid_payload" }, 400);
  if (username === auth.session.username) return json({ error: "cannot_delete_self" }, 400);
  await env.DB.prepare("DELETE FROM users WHERE username = ?1").bind(username).run();
  await env.DB.prepare("DELETE FROM user_sessions WHERE username = ?1").bind(username).run();
  await recordMobileAudit(env, auth.session, "delete:user", username);
  return json({ ok: true });
}

function isValidPlan(plan) {
  return Boolean(
    plan &&
    typeof plan === "object" &&
    Array.isArray(plan.headers) &&
    plan.headers.length > 0 &&
    plan.headers.length <= 20 &&
    plan.headers.every(value => typeof value === "string" && value.length <= 100) &&
    Array.isArray(plan.rows) &&
    plan.rows.length <= 500 &&
    plan.rows.every(row =>
      row && Array.isArray(row.cells) &&
      row.cells.length === plan.headers.length &&
      row.cells.every(value => typeof value === "string" || typeof value === "number")
    )
  );
}

async function login(request, env) {
  const clientIp = getClientIp(request);
  const identifier = `viewer:${clientIp}`;
  if (await isRateLimited(env, identifier)) {
    return html(loginPage("Çok fazla başarısız deneme yapıldı. Lütfen biraz sonra tekrar deneyin."), 429);
  }
  const form = await request.formData();
  const password = String(form.get("password") || "");
  if (!(await secureEqual(password, env.VIEWER_PASSWORD || ""))) {
    await recordLoginFailure(env, identifier);
    return html(loginPage("Şifre hatalı."), 401);
  }
  await clearLoginAttempts(env, identifier);
  const expires = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const body = `v1.${expires}`;
  const signature = await sign(body, env.SESSION_SECRET);
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/",
      "Set-Cookie": `casting_plan_session=${body}.${signature}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`,
    },
  });
}

async function hasValidSession(request, env) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(/(?:^|;\s*)casting_plan_session=([^;]+)/);
  if (!match) return false;
  const parts = match[1].split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(`${parts[0]}.${parts[1]}`, env.SESSION_SECRET);
  return secureEqual(parts[2], expected);
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret || ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return toBase64Url(new Uint8Array(bytes));
}

async function secureEqual(left, right) {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(left))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(right))),
  ]);
  const aa = new Uint8Array(a);
  const bb = new Uint8Array(b);
  let difference = 0;
  for (let index = 0; index < aa.length; index++) difference |= aa[index] ^ bb[index];
  return difference === 0;
}

function toBase64Url(bytes) {
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // worker-src/manifest-src: /yonetim mobil uygulamasının service worker'ı ve manifesti için.
      "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; worker-src 'self'; manifest-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    },
  });
}

function loginPage(error = "") {
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kenan Metal · Üretim Planı</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef2f6;color:#17212b;font:16px system-ui,-apple-system,Segoe UI,sans-serif;padding:20px}
.card{width:min(100%,390px);background:#fff;border:1px solid #dce4ea;border-radius:18px;box-shadow:0 18px 50px #17212b1c;padding:28px}
.brand{font-size:13px;font-weight:800;letter-spacing:.12em;color:#2f6f65;text-transform:uppercase}h1{font-size:25px;margin:8px 0 6px}.sub{color:#64748b;margin:0 0 22px}
label{display:block;font-size:13px;font-weight:750;margin-bottom:7px}input{width:100%;border:1px solid #bdcbd4;border-radius:10px;font:inherit;padding:12px 13px;outline:none}input:focus{border-color:#2f6f65;box-shadow:0 0 0 3px #2f6f6520}
button{width:100%;border:0;border-radius:10px;background:#2f6f65;color:#fff;font:inherit;font-weight:800;padding:12px;margin-top:14px;cursor:pointer}.error{background:#fff1f2;color:#be123c;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:14px}
</style></head><body><main class="card"><div class="brand">Kenan Metal</div><h1>Üretim Planı</h1><p class="sub">Listeyi görüntülemek için şifrenizi girin.</p>
${error ? `<div class="error">${escapeHtml(error)}</div>` : ""}
<form action="/login" method="post"><label for="password">Görüntüleme şifresi</label><input id="password" name="password" type="password" required autofocus autocomplete="current-password"><button type="submit">Giriş yap</button></form>
</main></body></html>`;
}

function planPage() {
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kenan Metal · Üretim Planı</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#edf2f6;color:#17212b;font:14px system-ui,-apple-system,Segoe UI,sans-serif}
.top{background:#101820;color:#fff;padding:18px max(16px,calc((100vw - 1400px)/2));display:flex;align-items:center;justify-content:space-between;gap:15px;flex-wrap:wrap}
.brand{color:#8dd3c7;font-size:12px;font-weight:850;letter-spacing:.12em;text-transform:uppercase}.top h1{font-size:22px;margin:3px 0}.meta{color:#b8c4ce;font-size:12px}
.top-actions{display:flex;gap:8px;align-items:center}
button{border:1px solid #ffffff30;border-radius:8px;background:#ffffff12;color:#fff;padding:8px 11px;font-weight:700;cursor:pointer;font-size:13px}
button.active{background:#2f6f65;border-color:#2f6f65}
.shell{max-width:1400px;margin:18px auto;padding:0 12px}.card{background:#fff;border:1px solid #d9e3e9;border-radius:13px;box-shadow:0 8px 28px #17212b10;overflow:hidden}.scroll{overflow:auto;max-height:calc(100vh - 145px)}
table{width:100%;border-collapse:separate;border-spacing:0;min-width:850px}th{position:sticky;top:0;z-index:2;background:#f7fafc;color:#334155;font-size:11px;letter-spacing:.035em;text-transform:uppercase}th,td{border-right:1px solid #cbd5e1;border-bottom:1px solid #cbd5e1;padding:9px 8px;text-align:center;font-weight:700}th:last-child,td:last-child{border-right:0}td:nth-child(n+7){text-align:left}.empty,.loading{padding:40px;text-align:center;color:#64748b}
.hist-search{display:flex;gap:8px;padding:12px;border-bottom:1px solid #e2e8f0;background:#f8fafc}
.hist-search input{flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font:inherit;outline:none;min-width:0}
.hist-search input:focus{border-color:#2f6f65;box-shadow:0 0 0 3px #2f6f6520}
.hist-search select{border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font:inherit;outline:none;background:#fff}
@media(max-width:600px){.top{padding:14px}.top h1{font-size:19px}.shell{margin:10px auto;padding:0 7px}.scroll{max-height:calc(100vh - 145px)}th,td{padding:8px 6px;font-size:12px}.hist-search{flex-wrap:wrap}}
</style></head>
<body>
<header class="top">
  <div><div class="brand">Kenan Metal</div><h1 id="page-title">Üretim Planı</h1><div class="meta" id="updated">Yükleniyor…</div></div>
  <div class="top-actions">
    <button id="btn-plan" class="active" onclick="showView('plan')">Üretim Planı</button>
    <button id="btn-history" onclick="showView('history')">Geçmiş Dökümler</button>
    <form action="/logout" method="post" style="margin:0"><button type="submit">Çıkış</button></form>
  </div>
</header>
<main class="shell"><section class="card"><div id="content"><div class="loading">Plan yükleniyor…</div></div></section></main>
<script>
const escapeHtml=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
function safeColor(v,f){return /^#[0-9a-f]{3,8}$/i.test(v||"")?v:f}

let currentView='plan';
let historyRecords=[];
let historyFilter='';
let historyDiameter='';

function showView(view){
  currentView=view;
  document.getElementById('btn-plan').classList.toggle('active',view==='plan');
  document.getElementById('btn-history').classList.toggle('active',view==='history');
  document.getElementById('page-title').textContent=view==='plan'?'Üretim Planı':'Geçmiş Dökümler';
  if(view==='plan'){loadPlan();}else{loadHistory();}
}

async function loadPlan(){
  const content=document.getElementById("content");
  const response=await fetch("/api/plan",{cache:"no-store"});
  if(response.status===401){location.reload();return}
  const data=await response.json(),plan=data.plan;
  if(!plan){content.innerHTML='<div class="empty">Henüz bir plan gönderilmedi.</div>';document.getElementById("updated").textContent="Son plan bekleniyor";return}
  document.getElementById("updated").textContent="Son güncelleme: "+(plan.generatedAtText||new Date(data.updatedAt).toLocaleString("tr-TR"));
  const head=plan.headers.map(h=>'<th>'+escapeHtml(h)+'</th>').join("");
  const rows=plan.rows.map(row=>'<tr>'+row.cells.map(cell=>'<td style="background:'+safeColor(row.background,"#fff")+';color:'+safeColor(row.foreground,"#111")+'">'+escapeHtml(cell)+'</td>').join("")+'</tr>').join("");
  content.innerHTML='<div class="scroll"><table><thead><tr>'+head+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}

async function loadHistory(){
  const content=document.getElementById("content");
  document.getElementById("updated").textContent="";
  // Arama çubuğu yoksa bir kez oluştur (input yeniden oluşturulursa klavye kapanır)
  if(!document.getElementById("hist-search-bar")){
    content.innerHTML=
      '<div class="hist-search" id="hist-search-bar">'
        +'<input id="hist-q" type="search" placeholder="Müşteri, lot, kalite ara…" />'
        +'<select id="hist-diam"><option value="">Tüm çaplar</option></select>'
      +'</div>'
      +'<div id="hist-results"><div class="loading">Geçmiş yükleniyor…</div></div>';
    document.getElementById("hist-q").addEventListener("input",function(){historyFilter=this.value;renderHistoryResults();});
    document.getElementById("hist-diam").addEventListener("change",function(){historyDiameter=this.value;renderHistoryResults();});
  }else{
    document.getElementById("hist-results").innerHTML='<div class="loading">Geçmiş yükleniyor…</div>';
  }
  try{
    const response=await fetch("/api/history",{cache:"no-store"});
    if(response.status===401){location.reload();return}
    const data=await response.json();
    historyRecords=data.records||[];
    const upd=data.updatedAt?new Date(data.updatedAt).toLocaleString("tr-TR"):"";
    document.getElementById("updated").textContent=upd?"Son güncelleme: "+upd:historyRecords.length+" kayıt";
    // Çap seçeneklerini güncelle (select yeniden oluşturulmaz, değer korunur)
    const diameters=[...new Set(historyRecords.map(r=>String(r.diameter||'')).filter(Boolean))].sort();
    const sel=document.getElementById("hist-diam");
    const curDiam=sel.value;
    sel.innerHTML='<option value="">Tüm çaplar</option>'+diameters.map(d=>'<option value="'+escapeHtml(d)+'"'+(curDiam===d?' selected':'')+'>'+escapeHtml(d)+' mm</option>').join('');
    renderHistoryResults();
  }catch(e){
    document.getElementById("hist-results").innerHTML='<div class="empty">Geçmiş yüklenemedi. Sayfayı yenileyin.</div>';
  }
}

function renderHistoryResults(){
  const q=historyFilter.toLowerCase();
  const diam=historyDiameter;
  let records=historyRecords;
  if(q) records=records.filter(r=>
    String(r.lot||'').includes(q)||
    (r.customer||'').toLowerCase().includes(q)||
    (r.quality||'').toLowerCase().includes(q)||
    (r.note||'').toLowerCase().includes(q)
  );
  if(diam) records=records.filter(r=>String(r.diameter||'')===diam);

  const headers=['Tarih','Çap','Müşteri','Lot','Boy','Kalite','Analiz','Not'];
  const head=headers.map(h=>'<th>'+h+'</th>').join('');
  const rows=records.map(r=>{
    const completedAt=r.completedAt?new Date(r.completedAt).toLocaleString("tr-TR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"";
    const isKm=(r.customer||'').toUpperCase()==='KM';
    const bg=isKm?'#e0f2fe':'#fff';
    const fg=isKm?'#0c4a6e':'#17212b';
    return '<tr>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(completedAt)+'</td>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(r.diameter||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(r.customer||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(r.lot||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(r.length||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+'">'+escapeHtml(r.quality||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+';text-align:left">'+escapeHtml(r.analysis||'')+'</td>'
      +'<td style="background:'+bg+';color:'+fg+';text-align:left">'+escapeHtml(r.note||'')+'</td>'
      +'</tr>';
  }).join('');

  const resultsEl=document.getElementById("hist-results");
  if(records.length===0){
    resultsEl.innerHTML='<div class="empty">'+(historyRecords.length===0?'Henüz tamamlanan döküm kaydı yok.':'Arama kriterlerine uyan kayıt bulunamadı.')+'</div>';
  }else{
    resultsEl.innerHTML='<div class="scroll"><table><thead><tr>'+head+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
  }
}

loadPlan().catch(()=>{document.getElementById("content").innerHTML='<div class="empty">Plan yüklenemedi. Sayfayı yenileyin.</div>'});
setInterval(()=>{if(currentView==='plan')loadPlan().catch(()=>{});},15000);
</script></body></html>`;
}

function adminPage() {
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kenan Metal · Oturum Yönetimi</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#eef2f6;color:#17212b;font:16px system-ui,-apple-system,Segoe UI,sans-serif;padding:20px}
.card{width:min(100%,480px);margin:0 auto;background:#fff;border:1px solid #dce4ea;border-radius:18px;box-shadow:0 18px 50px #17212b1c;padding:24px}
.brand{font-size:13px;font-weight:800;letter-spacing:.12em;color:#2f6f65;text-transform:uppercase}h1{font-size:22px;margin:8px 0 18px}
label{display:block;font-size:13px;font-weight:750;margin-bottom:7px}input{width:100%;border:1px solid #bdcbd4;border-radius:10px;font:inherit;padding:12px 13px;outline:none;margin-bottom:12px}
button{border:0;border-radius:10px;background:#2f6f65;color:#fff;font:inherit;font-weight:800;padding:11px 14px;cursor:pointer}
button.kick{background:#be123c;padding:8px 12px;font-size:13px}
.error{background:#fff1f2;color:#be123c;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:14px}
.success{background:#f0fdf4;color:#15803d;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:14px}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #eef2f6}
.row:last-child{border-bottom:0}
.who{font-weight:750}.role{color:#64748b;font-size:13px}
.hidden{display:none}
</style></head><body>
<main class="card">
  <div class="brand">Kenan Metal</div><h1>Oturum Yönetimi</h1>
  <div id="loginBox">
    <div id="loginError" class="error hidden"></div>
    <label for="username">Kullanıcı adı</label><input id="username" autocomplete="username">
    <label for="password">Şifre</label><input id="password" type="password" autocomplete="current-password">
    <button onclick="doLogin()">Giriş yap</button>
  </div>
  <div id="sessionBox" class="hidden">
    <div id="sessionError" class="error hidden"></div>
    <div id="sessionSuccess" class="success hidden"></div>
    <div id="sessionList">Yükleniyor…</div>
    <button style="margin-top:16px;background:#64748b" onclick="doLogout()">Çıkış yap</button>
  </div>
</main>
<script>
let token = localStorage.getItem('adminToken') || '';
function showError(id, message) {
  const el = document.getElementById(id);
  document.getElementById('sessionSuccess').classList.add('hidden');
  el.textContent = message; el.classList.remove('hidden');
}
function showSuccess(message) {
  document.getElementById('sessionError').classList.add('hidden');
  const el = document.getElementById('sessionSuccess');
  el.textContent = message; el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4000);
}
async function doLogin() {
  document.getElementById('loginError').classList.add('hidden');
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const response = await fetch('/api/users/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, purpose: 'console' }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) { showError('loginError', 'Giriş başarısız.'); return; }
  if (data.role !== 'admin') {
    fetch('/api/users/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionToken: data.token }) }).catch(() => {});
    showError('loginError', 'Bu sayfa sadece yöneticiler içindir.');
    return;
  }
  token = data.token; localStorage.setItem('adminToken', token);
  document.getElementById('loginBox').classList.add('hidden');
  document.getElementById('sessionBox').classList.remove('hidden');
  loadSessions();
}
async function doLogout() {
  await fetch('/api/users/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionToken: token }) }).catch(() => {});
  token = ''; localStorage.removeItem('adminToken');
  document.getElementById('sessionBox').classList.add('hidden');
  document.getElementById('loginBox').classList.remove('hidden');
}
async function loadSessions() {
  const response = await fetch('/api/users/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionToken: token }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { doLogout(); return; }
  const roleLabel = { admin: 'Yönetici', editor: 'Düzenleyici', viewer: 'Görüntüleyici' };
  const list = document.getElementById('sessionList');
  list.innerHTML = '';
  const sessions = data.sessions || [];
  if (!sessions.length) { list.innerHTML = '<div class="role">Aktif oturum yok.</div>'; return; }
  sessions.forEach(s => {
    const row = document.createElement('div'); row.className = 'row';
    const info = document.createElement('div');
    const who = document.createElement('div'); who.className = 'who'; who.textContent = s.username;
    const role = document.createElement('div'); role.className = 'role'; role.textContent = roleLabel[s.role] || s.role;
    info.appendChild(who); info.appendChild(role);
    const btn = document.createElement('button'); btn.className = 'kick'; btn.textContent = 'Çıkış yaptır';
    btn.addEventListener('click', () => kick(s.username));
    row.appendChild(info); row.appendChild(btn);
    list.appendChild(row);
  });
}
async function kick(username) {
  const response = await fetch('/api/users/kick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionToken: token, username }) });
  if (!response.ok) { showError('sessionError', 'İşlem başarısız.'); return; }
  showSuccess('"' + username + '" oturumu kapatıldı.');
  loadSessions();
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[c]);
}
if (token) { document.getElementById('loginBox').classList.add('hidden'); document.getElementById('sessionBox').classList.remove('hidden'); loadSessions(); }
setInterval(() => { if (token) loadSessions(); }, 20000);
</script>
</body></html>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);
}

// Node'un yerleşik test çalıştırıcısıyla (node --test) doğrudan test
// edilebilmesi için saf/yan-etkisiz fonksiyonlar named export olarak
// açılıyor. Cloudflare Workers sadece `export default`'u kullanır, named
// export'lar onun davranışını etkilemez.
export { isValidPlan, secureEqual, escapeHtml, resolveSessionPurpose, planTableFor, extractStockSettings };
