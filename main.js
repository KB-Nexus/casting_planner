const { app, BrowserWindow, Menu, ipcMain, screen, safeStorage, shell, clipboard, nativeImage } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const fsp = require('fs').promises;
const os = require('os');

// Yerel güvenlik ağı: bulut ulaşılamaz olduğunda elle kurtarma için son bilinen
// iyi durumun pasif bir kopyası. Otomatik okunmaz, sadece yazılır.
const LOCAL_BACKUP_DIR = 'C:\\apps\\casting-planner\\planner\\PlanlamaData2\\backups';
const LOCAL_SAFETY_NET_MAX_DAILY_FILES = 7;

const SESSION_CHECK_MS = 30 * 1000;
const CLOUD_TIMEOUT_MS = 10000;
const CLOUD_CONFIG_FILES = [
    path.join(app.getPath('userData'), 'cloud-plan.config.json'),
    path.join(__dirname, 'cloud-plan.config.json'),
];

let mainWindow = null;
let customerWindow = null;
let lastKnownStateVersion = 0;
let sessionCheckTimer = null;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();

// Bazı Windows sürümlerinde Chromium'un pencere görünürlüğünü izleme
// (occlusion) özelliği, gizli bir pencere ilk kez gösterilirken kısa bir
// beyaz ekran/çerçeve yeniden boyaması (flash) olarak kendini gösteriyor.
// Bu bilinen davranış devre dışı bırakılır.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

function getSessionFilePath() { return path.join(app.getPath('userData'), 'user-session.json'); }

// Oturum token'ı diskte düz metin durmasın diye OS kullanıcı hesabına bağlı
// safeStorage ile şifrelenir (Windows'ta DPAPI). Şifreleme kullanılamıyorsa
// (ör. bazı Linux ortamları) düz metne geri düşülür — oturum yine çalışır,
// sadece diskteki dosya korumasız kalır.
function loadStoredSession() {
    try {
        const raw = fs.readFileSync(getSessionFilePath());
        let jsonText;
        if (safeStorage.isEncryptionAvailable()) {
            try {
                jsonText = safeStorage.decryptString(raw);
            } catch {
                // Eski (düz metin) formattan geçiş: şifresiz JSON olarak dene.
                jsonText = raw.toString('utf8');
            }
        } else {
            jsonText = raw.toString('utf8');
        }
        const parsed = JSON.parse(jsonText);
        if (parsed && parsed.token && parsed.expiresAt && new Date(parsed.expiresAt) > new Date()) return parsed;
    } catch { /* oturum dosyası yok veya bozuk */ }
    return null;
}

function saveStoredSession(session) {
    try {
        if (session) {
            const jsonText = JSON.stringify(session);
            const toWrite = safeStorage.isEncryptionAvailable()
                ? safeStorage.encryptString(jsonText)
                : Buffer.from(jsonText, 'utf8');
            fs.writeFileSync(getSessionFilePath(), toWrite);
        } else if (fs.existsSync(getSessionFilePath())) {
            fs.unlinkSync(getSessionFilePath());
        }
    } catch { /* diske yazılamazsa oturum sadece bellekte kalır */ }
}

// "Beni hatırla" artık oturumu otomatik açmaz — sadece kullanıcı adı/şifreyi
// giriş ekranında hazır doldurmak için saklar, girişi yine kullanıcı tıklar.
function getRememberedLoginFilePath() { return path.join(app.getPath('userData'), 'remembered-login.json'); }

function loadRememberedLogin() {
    try {
        const raw = fs.readFileSync(getRememberedLoginFilePath());
        const jsonText = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
        const parsed = JSON.parse(jsonText);
        if (parsed && parsed.username && parsed.password) return parsed;
    } catch { /* kayıtlı bilgi yok veya bozuk */ }
    return null;
}

function saveRememberedLogin(creds) {
    try {
        if (creds) {
            const jsonText = JSON.stringify(creds);
            const toWrite = safeStorage.isEncryptionAvailable()
                ? safeStorage.encryptString(jsonText)
                : Buffer.from(jsonText, 'utf8');
            fs.writeFileSync(getRememberedLoginFilePath(), toWrite);
        } else if (fs.existsSync(getRememberedLoginFilePath())) {
            fs.unlinkSync(getRememberedLoginFilePath());
        }
    } catch { /* diske yazılamazsa sadece hatırlatma çalışmaz */ }
}

// safeStorage yalnızca app hazır olduktan sonra kullanılabilir; bu yüzden
// gerçek yükleme app.whenReady() içinde yapılır (bkz. aşağıda).
let currentSession = null;

function getUsername() { return (currentSession && currentSession.username) || os.userInfo().username || 'bilinmeyen'; }
function getHostname() { return os.hostname() || 'bilinmeyen'; }

// Zaman aşımlı async ağ erişim kontrolü
function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
    ]);
}

// Bulut backend'ine (Cloudflare Worker) kimlik doğrulamalı istek atar.
// Bağlantı hatalarını ve "yapılandırma yok" durumunu ayrı reason'larla döner,
// böylece çağıranlar network_unavailable / not_configured'ı ayırt edebilir.
async function cloudRequest(pathName, { method = 'GET', body, withSessionHeader = false, retryOnce = false } = {}) {
    const config = readCloudConfig();
    if (!config) return { ok: false, reason: 'not_configured' };
    try {
        const headers = {
            'Authorization': `Bearer ${config.uploadToken}`,
            'Content-Type': 'application/json; charset=utf-8',
        };
        if (withSessionHeader && currentSession && currentSession.token) {
            headers['X-Session-Token'] = currentSession.token;
        }
        const response = await withTimeout(fetch(`${config.url}${pathName}`, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
        }), CLOUD_TIMEOUT_MS);
        let data = null;
        try { data = await response.json(); } catch { /* boş gövde olabilir */ }
        return { ok: response.ok, status: response.status, data };
    } catch (err) {
        if (retryOnce) {
            // Geçici bir bağlantı sorunu olabilir (ör. uyanma sonrası) — bir kez daha dene.
            await new Promise(resolve => setTimeout(resolve, 2000));
            return cloudRequest(pathName, { method, body, withSessionHeader, retryOnce: false });
        }
        return { ok: false, reason: 'connection_error', message: err.message };
    }
}

// Yazma yetkili (admin/editor) oturumunun sunucuda hâlâ geçerli olup olmadığını
// denetler. Başka bir yerden aynı rolle giriş yapılırsa sunucu bu oturumu
// düşürür; burada tespit edip renderer'ı bilgilendirip giriş ekranına döneriz.
function stopSessionCheck() {
    if (sessionCheckTimer) clearInterval(sessionCheckTimer);
    sessionCheckTimer = null;
}

async function checkSessionOnce() {
    // Her rol için pingleniyor: bu hem /admin oturum listesinde sadece
    // gerçekten açık uygulamaların görünmesini sağlıyor (last_seen_at),
    // hem de sunucu bu oturumu (editör çakışması ya da elle çıkarma
    // yüzünden) düşürmüşse anında fark edilmesini sağlıyor.
    if (!currentSession) return;
    const config = readCloudConfig();
    if (!config) return;
    try {
        const response = await withTimeout(fetch(`${config.url}/api/users/whoami`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ sessionToken: currentSession.token }),
        }), CLOUD_TIMEOUT_MS);
        if (response.status === 401) {
            const data = await response.json().catch(() => null);
            currentSession = null;
            saveStoredSession(null);
            stopSessionCheck();
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('auth-forced-logout', (data && data.reasonText) || 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.');
            }
        }
    } catch { /* geçici bağlantı sorunu — bir sonraki denemede tekrar kontrol edilir */ }
}

function startSessionCheck() {
    stopSessionCheck();
    // Diskten yüklenmiş ama sunucuda artık geçersiz olabilecek bir oturumu
    // (ör. başka bir cihazda düzgünce çıkış yapılmışsa) döngünün ilk
    // periyodunu (30sn) beklemeden hemen doğrula.
    checkSessionOnce();
    sessionCheckTimer = setInterval(checkSessionOnce, SESSION_CHECK_MS);
}

// Yerel güvenlik ağı: bulut uzun süre ulaşılamaz olursa elle kurtarma için
// son bilinen iyi durumun pasif bir kopyası. IPC/UI'a açılmaz, hata olursa
// ana akışı asla etkilemez.
function writeLocalSafetyNet(data) {
    try {
        fs.mkdirSync(LOCAL_BACKUP_DIR, { recursive: true });
        const json = JSON.stringify(data, null, 2);
        fs.writeFileSync(path.join(LOCAL_BACKUP_DIR, 'last-known-good.json'), json, 'utf8');
        const dayStamp = new Date().toISOString().slice(0, 10);
        const dailyFile = path.join(LOCAL_BACKUP_DIR, `last-known-good_${dayStamp}.json`);
        if (!fs.existsSync(dailyFile)) {
            fs.writeFileSync(dailyFile, json, 'utf8');
            const dailyFiles = fs.readdirSync(LOCAL_BACKUP_DIR)
                .filter(f => f.startsWith('last-known-good_') && f.endsWith('.json'))
                .sort();
            while (dailyFiles.length > LOCAL_SAFETY_NET_MAX_DAILY_FILES) {
                fs.unlinkSync(path.join(LOCAL_BACKUP_DIR, dailyFiles.shift()));
            }
        }
    } catch { /* pasif güvenlik ağı — ana akışı asla etkilemez */ }
}

function readCloudConfig() {
    const envUrl = String(process.env.CASTING_PLAN_CLOUD_URL || '').trim();
    const envToken = String(process.env.CASTING_PLAN_UPLOAD_TOKEN || '').trim();
    if (envUrl && envToken) {
        return { url: envUrl.replace(/\/+$/, ''), uploadToken: envToken };
    }
    for (const configFile of CLOUD_CONFIG_FILES) {
        try {
            const config = JSON.parse(fs.readFileSync(configFile, 'utf8').replace(/^\uFEFF/, ''));
            const url = String(config.url || '').trim().replace(/\/+$/, '');
            const uploadToken = String(config.uploadToken || '').trim();
            if (url && uploadToken) return { url, uploadToken };
        } catch { /* sonraki konumu dene */ }
    }
    return null;
}

function formatReleaseNotes(releaseNotes) {
    const raw = Array.isArray(releaseNotes)
        ? releaseNotes.map(item => item && (item.note || item.notes || item)).filter(Boolean).join('\n')
        : String(releaseNotes || '').trim();
    if (!raw) {
        return 'Bu sürümde performans, güvenilirlik ve kullanım kolaylığı iyileştirmeleri yapıldı.';
    }
    return raw
        .replace(/\r/g, '')
        .replace(/^#{1,6}\s*/gm, '')
        .replace(/^\s*[-*]\s+/gm, '• ')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
}

function createUpdatePromptWindow(version, notes) {
    const win = new BrowserWindow({
        width: 460, height: 340,
        resizable: false, minimizable: false, maximizable: false,
        frame: false, show: false,
        title: 'Güncelleme',
        icon: path.join(__dirname, 'icon.ico'),
        backgroundColor: '#0f172a',
        webPreferences: { nodeIntegration: false, contextIsolation: true },
    });
    win.__noEscClose = true;
    const safeVersion = String(version).replace(/[<>&"']/g, '');
    const safeNotes = String(notes).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&#39;','"':'&quot;'}[c]))
        .replace(/•/g, '<span class="bullet">•</span>');
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Segoe UI",sans-serif;background:#0f172a;color:#e2e8f0;height:340px;display:flex;flex-direction:column;overflow:hidden}
.header{background:linear-gradient(135deg,#0f766e,#0d9488);padding:20px 24px 18px;flex-shrink:0;-webkit-app-region:drag}
.badge{font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#99f6e4;margin-bottom:6px}
.title{font-size:19px;font-weight:800;color:#fff;line-height:1.2}
.version{font-size:12px;color:#ccfbf1;margin-top:4px;font-weight:500}
.body{flex:1;padding:18px 24px;overflow-y:scroll}
.notes-label{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#64748b;margin-bottom:8px}
.notes{font-size:12.5px;color:#94a3b8;line-height:1.65;white-space:pre-wrap}
.bullet{color:#14b8a6;margin-right:4px}
.footer{padding:14px 24px;display:flex;gap:10px;justify-content:flex-end;background:#0f172a;border-top:1px solid #1e293b;flex-shrink:0}
button{border:none;border-radius:8px;font-size:13px;font-weight:700;padding:9px 22px;cursor:pointer;transition:opacity .15s}
.btn-update{background:linear-gradient(135deg,#0f766e,#0d9488);color:#fff}
.btn-update:hover{opacity:.88}
.btn-skip{background:#1e293b;color:#94a3b8}
.btn-skip:hover{background:#273549}
</style></head><body>
<div class="header">
  <div class="badge">Kenan Metal Döküm Planlayıcı</div>
  <div class="title">Yeni sürüm hazır</div>
  <div class="version">v${safeVersion} — mevcut: v${app.getVersion()}</div>
</div>
<div class="body">
  <div class="notes-label">Bu sürümde neler değişti</div>
  <div class="notes">${safeNotes}</div>
</div>
<div class="footer">
  <button class="btn-skip" onclick="location.href='app://update-skip'">Şimdi değil</button>
  <button class="btn-update" onclick="location.href='app://update-accept'">Güncelle ve yeniden başlat</button>
</div></body></html>`;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.once('ready-to-show', () => win.show());
    return win;
}

function createUpdateProgressWindow(version, notes) {
    const win = new BrowserWindow({
        width: 460, height: 340,
        resizable: false, minimizable: false, maximizable: false,
        closable: false, frame: false, show: false,
        title: 'Döküm Planlayıcı Güncelleniyor',
        icon: path.join(__dirname, 'icon.ico'),
        backgroundColor: '#0f172a',
        webPreferences: { nodeIntegration: false, contextIsolation: true },
    });
    win.__noEscClose = true;
    const safeVersion = String(version).replace(/[<>&"']/g, '');
    const safeNotes = String(notes || '').replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))
        .replace(/•/g, '<span class="bullet">•</span>');
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Segoe UI",sans-serif;background:#0f172a;color:#e2e8f0;height:340px;display:flex;flex-direction:column;overflow:hidden}
.header{background:linear-gradient(135deg,#0f766e,#0d9488);padding:20px 24px 18px;flex-shrink:0;-webkit-app-region:drag}
.badge{font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#99f6e4;margin-bottom:6px}
.title{font-size:19px;font-weight:800;color:#fff;line-height:1.2}
.version{font-size:12px;color:#ccfbf1;margin-top:4px;font-weight:500}
.body{flex:1;padding:16px 24px 12px;overflow-y:scroll}
.notes-label{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#64748b;margin-bottom:8px}
.notes{font-size:12.5px;color:#94a3b8;line-height:1.65;white-space:pre-wrap}
.bullet{color:#14b8a6;margin-right:4px}
.footer{padding:14px 24px 16px;background:#0f172a;border-top:1px solid #1e293b;flex-shrink:0}
.status{font-size:12px;color:#64748b;margin-bottom:10px}
.track{height:6px;background:#1e293b;border-radius:99px;overflow:hidden}
.bar{height:100%;width:2%;background:linear-gradient(90deg,#0f766e,#14b8a6);border-radius:99px;transition:width .3s ease}
.foot{display:flex;justify-content:space-between;color:#475569;font-size:11px;margin-top:7px}
</style></head><body>
<div class="header">
  <div class="badge">Kenan Metal Döküm Planlayıcı</div>
  <div class="title">Güncelleme indiriliyor…</div>
  <div class="version">v${safeVersion} yükleniyor — lütfen bekleyin</div>
</div>
<div class="body">
  <div class="notes-label">Bu sürümde neler değişti</div>
  <div class="notes">${safeNotes}</div>
</div>
<div class="footer">
  <div class="status" id="status">İndirme devam ediyor, uygulama birazdan yeniden başlayacak…</div>
  <div class="track"><div class="bar" id="bar"></div></div>
  <div class="foot"><span>Güvenli güncelleme</span><b id="percent">0%</b></div>
</div>
</body></html>`;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.once('ready-to-show', () => win.show());
    return win;
}

async function checkForStartupUpdate() {
    if (!app.isPackaged) return false;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    let progressWindow = null;

    try {
        const checkResult = await Promise.race([
            autoUpdater.checkForUpdates(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('update_check_timeout')), 6000)),
        ]);
        if (!checkResult || !checkResult.isUpdateAvailable) return false;

        const info = checkResult.updateInfo;
        const notes = formatReleaseNotes(info.releaseNotes);

        // Onay yok — direkt progress ekranı aç ve indir
        startupUpdateInProgress = true;
        startupUpdateLastProgressAt = Date.now();
        progressWindow = createUpdateProgressWindow(info.version, notes);
        const onProgress = progress => {
            startupUpdateLastProgressAt = Date.now();
            const percent = Math.max(0, Math.min(100, Math.round(progress.percent || 0)));
            if (!progressWindow.isDestroyed()) {
                progressWindow.webContents.executeJavaScript(
                    `document.getElementById("bar").style.width="${percent}%";` +
                    `document.getElementById("percent").textContent="${percent}%";` +
                    `document.getElementById("status").textContent="İndiriliyor… ${percent}%";`
                ).catch(() => {});
            }
        };
        autoUpdater.on('download-progress', onProgress);
        try {
            await autoUpdater.downloadUpdate();
        } finally {
            autoUpdater.removeListener('download-progress', onProgress);
        }
        // Tamamlandı — bar'ı %100'e getir, pencereyi açık bırak, hemen kur
        // Pencereyi kapatmıyoruz: quitAndInstall app'i sonlandırınca otomatik kapanır
        if (!progressWindow.isDestroyed()) {
            await progressWindow.webContents.executeJavaScript(
                `document.getElementById("bar").style.width="100%";` +
                `document.getElementById("percent").textContent="100%";` +
                `document.getElementById("status").textContent="Kurulum yapılıyor…";`
            ).catch(() => {});
        }
        autoUpdater.quitAndInstall(true, true);
        return true;
    } catch (error) {
        startupUpdateInProgress = false;
        if (progressWindow && !progressWindow.isDestroyed()) progressWindow.destroy();
        console.warn('Açılış güncelleme kontrolü başarısız:', error && error.message);
        return false;
    }
}

ipcMain.handle('app-version', () => app.getVersion());

// IPC: load data from cloud backend
ipcMain.handle('network-load', async () => {
    let result = await cloudRequest('/api/state', { method: 'GET', withSessionHeader: true });
    if (result.reason === 'connection_error') {
        // Geçici bir bağlantı sorunu olabilir (ör. uyanma sonrası) — bir kez daha dene.
        await new Promise(resolve => setTimeout(resolve, 2000));
        result = await cloudRequest('/api/state', { method: 'GET', withSessionHeader: true });
    }
    if (result.reason === 'not_configured') return { ok: false, reason: 'not_configured' };
    if (result.reason === 'connection_error') return { ok: false, reason: 'network_unavailable' };
    if (!result.ok) return { ok: false, reason: 'read_error', message: result.data && result.data.error };
    lastKnownStateVersion = (result.data && result.data.version) || 0;
    const data = result.data ? result.data.payload : null;
    if (data) writeLocalSafetyNet(data);
    return { ok: true, data };
});

// IPC: save data to cloud backend
// Not: sunucu tek seferde tek gerçek kullanıcı oturumuna izin veriyor (girişte
// önceki oturum düşürülüyor) — yani bir "version_conflict" ASLA gerçekten
// "başka biri kaydetti" anlamına gelmiyor, sadece AYNI kullanıcının birden
// fazla penceresinin (ana pencere + Müşteriler) neredeyse aynı anda
// kaydetmeye çalışıp kendi kendine yarışması demek. Bu yüzden kullanıcıyı
// hiçbir zaman alarma edip sayfa yenilemeye zorlamıyoruz — sürümü güncelleyip
// SESSİZCE birkaç kez daha deneriz; neredeyse her zaman ilk denemede çözülür.
ipcMain.handle('network-save', async (event, data) => {
    const attemptSave = () => cloudRequest('/api/state', {
        method: 'POST',
        body: {
            payload: data,
            expectedVersion: lastKnownStateVersion,
            username: getUsername(),
            hostname: getHostname(),
            sessionToken: currentSession && currentSession.token,
        },
    });

    const MAX_SAVE_ATTEMPTS = 5;
    let result = await attemptSave();
    for (let attempt = 1; result.status === 409 && attempt < MAX_SAVE_ATTEMPTS; attempt++) {
        lastKnownStateVersion = (result.data && result.data.currentVersion) || lastKnownStateVersion;
        result = await attemptSave();
    }

    if (result.reason === 'not_configured') return { ok: false, reason: 'not_configured' };
    if (result.reason === 'connection_error') return { ok: false, reason: 'network_unavailable' };
    if (!result.ok) {
        if (result.status === 403) {
            return { ok: false, reason: 'forbidden_role' };
        }
        if (result.status === 401 && result.data && result.data.error === 'session_expired') {
            currentSession = null;
            saveStoredSession(null);
            return { ok: false, reason: 'session_expired' };
        }
        if (result.status === 409) {
            // MAX_SAVE_ATTEMPTS kez denedik, yine de çakıştı — son derece
            // nadir olmalı (art arda çok yoğun eşzamanlı yazma).
            lastKnownStateVersion = (result.data && result.data.currentVersion) || lastKnownStateVersion;
            return { ok: false, reason: 'version_conflict', currentVersion: lastKnownStateVersion };
        }
        return { ok: false, reason: 'write_error', message: result.data && result.data.error };
    }
    lastKnownStateVersion = result.data.version;
    writeLocalSafetyNet(data);
    return { ok: true };
});

// IPC: bulut bağlantısı erişilebilir mi
ipcMain.handle('network-status', async () => {
    const result = await cloudRequest('/api/state', { method: 'GET', withSessionHeader: true });
    return { available: !result.reason, myUsername: getUsername(), myHostname: getHostname() };
});

// IPC: giriş yapan kullanıcının oturumunu döner (varsa)
ipcMain.handle('auth-get-session', () => currentSession);

// IPC: "beni hatırla" ile saklanan kullanıcı adı/şifreyi döner (varsa) —
// giriş ekranını otomatik atlamaz, sadece alanları hazır doldurur.
ipcMain.handle('auth-get-remembered', () => loadRememberedLogin());

// IPC: kullanıcı adı/şifre ile buluta giriş yapar, oturumu diske kaydeder
ipcMain.handle('auth-login', async (event, username, password, remember) => {
    const config = readCloudConfig();
    if (!config) return { ok: false, reason: 'not_configured' };
    try {
        const response = await withTimeout(fetch(`${config.url}/api/users/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ username, password }),
        }), CLOUD_TIMEOUT_MS);
        const data = await response.json().catch(() => null);
        if (!response.ok) return { ok: false, reason: (data && data.error) || 'login_failed' };
        currentSession = { token: data.token, username: data.username, role: data.role, expiresAt: data.expiresAt };
        // Oturum token'ı hiçbir zaman diske yazılmaz: her açılışta kullanıcı
        // giriş ekranını görüp kendi tıklamasıyla giriş yapar (otomatik/sessiz
        // giriş yok). "Beni hatırla" yalnızca kullanıcı adı/şifreyi giriş
        // ekranında hazır doldurmak için saklanır.
        saveStoredSession(null);
        if (remember) saveRememberedLogin({ username, password });
        else saveRememberedLogin(null);
        startSessionCheck();
        // "Müşteriler" ilk tıklamada da anında açılsın diye arka planda
        // gizlice hazırlanır — ama ancak GERÇEKTEN giriş yapıldıktan sonra:
        // daha erken (ör. uygulama açılışından sabit birkaç saniye sonra)
        // hazırlanırsa, henüz oturum yokken yüklenip kendi bayat giriş
        // ekranını gösterip öyle kalıyor, sonra "Müşteriler"e tıklanınca
        // -giriş yapılmış olmasına rağmen- o eski giriş ekranı görünüyordu.
        setTimeout(prewarmCustomerWindow, 2000);
        return { ok: true, username: currentSession.username, role: currentSession.role };
    } catch (err) {
        return { ok: false, reason: 'connection_error', message: err.message };
    }
});

ipcMain.handle('auth-logout', async () => {
    const outgoingSession = currentSession;
    // Yerel oturumu hemen temizle; sunucudaki oturum kaydını arka planda,
    // renderer'ı bekletmeden sil (yavaş/ölü ağda çıkış anında olsun).
    currentSession = null;
    saveStoredSession(null);
    stopSessionCheck();
    const config = readCloudConfig();
    if (config && outgoingSession) {
        fetch(`${config.url}/api/users/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ sessionToken: outgoingSession.token }),
        }).catch(() => { /* en iyi çaba */ });
    }
    return { ok: true };
});

async function authenticatedUsersRequest(pathName, extraBody) {
    const config = readCloudConfig();
    if (!config) return { ok: false, reason: 'not_configured' };
    if (!currentSession) return { ok: false, reason: 'unauthorized' };
    try {
        const response = await withTimeout(fetch(`${config.url}${pathName}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ sessionToken: currentSession.token, ...extraBody }),
        }), CLOUD_TIMEOUT_MS);
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            const reason = (data && data.error) || 'error';
            if (response.status === 401) {
                currentSession = null;
                saveStoredSession(null);
                stopSessionCheck();
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('auth-forced-logout', (data && data.reasonText) || 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.');
                }
            }
            return { ok: false, reason };
        }
        return { ok: true, data };
    } catch (err) {
        return { ok: false, reason: 'connection_error', message: err.message };
    }
}

ipcMain.handle('auth-list-users', () => authenticatedUsersRequest('/api/users/list'));
ipcMain.handle('auth-create-user', (event, { username, password, role }) =>
    authenticatedUsersRequest('/api/users/create', { username, password, role }));
ipcMain.handle('auth-delete-user', (event, username) =>
    authenticatedUsersRequest('/api/users/delete', { username }));

// IPC: buluttaki denetim (audit) kayıtlarını listeler
ipcMain.handle('cloud-audit-list', async (event, limit) => {
    return cloudRequest(`/api/audit?limit=${encodeURIComponent(limit || 300)}`, { method: 'GET', withSessionHeader: true });
});

// IPC: list backups
ipcMain.handle('network-list-backups', async () => {
    const result = await cloudRequest('/api/state/backups', { method: 'GET', withSessionHeader: true });
    if (result.reason === 'not_configured') return { ok: false, reason: 'not_configured' };
    if (result.reason === 'connection_error') return { ok: false, reason: 'network_unavailable' };
    if (!result.ok) return { ok: false, reason: 'read_error', message: result.data && result.data.error };
    const backups = (result.data.backups || []).map(b => b.stamp);
    return { ok: true, backups };
});

// IPC: load specific backup
ipcMain.handle('network-load-backup', async (event, filename) => {
    const stamp = path.basename(filename);
    const result = await cloudRequest(`/api/state/backups/${encodeURIComponent(stamp)}`, { method: 'GET', withSessionHeader: true });
    if (result.reason === 'not_configured') return { ok: false, reason: 'not_configured' };
    if (result.reason === 'connection_error') return { ok: false, reason: 'network_unavailable' };
    if (result.status === 404) return { ok: false, reason: 'not_found' };
    if (!result.ok) return { ok: false, reason: 'read_error', message: result.data && result.data.error };
    return { ok: true, data: result.data.payload };
});

// IPC: salt-okunur mobil planı Cloudflare'a gönder
ipcMain.handle('cloud-plan-upload', async (event, plan) => {
    const config = readCloudConfig();
    if (!config) return { ok: false, reason: 'not_configured' };
    const result = await cloudRequest('/api/upload', { method: 'POST', body: plan, retryOnce: true });
    if (result.reason) return result;
    if (!result.ok) return { ok: false, reason: 'http_error', status: result.status };
    return { ok: true, publicUrl: config.url };
});

// IPC: tamamlanan dökümleri Cloudflare'a gönder
ipcMain.handle('cloud-history-upload', async (event, records) => {
    const result = await cloudRequest('/api/history-upload', { method: 'POST', body: { records }, retryOnce: true });
    if (result.reason) return result;
    if (!result.ok) return { ok: false, reason: 'http_error', status: result.status };
    return { ok: true };
});

// IPC: kritik işlemleri buluttaki audit_log tablosuna kaydet
ipcMain.handle('cloud-audit-log', async (event, action, detail) => {
    const result = await cloudRequest('/api/audit', {
        method: 'POST',
        body: { username: getUsername(), hostname: getHostname(), action, detail },
        retryOnce: true,
    });
    if (result.reason) return result;
    if (!result.ok) return { ok: false, reason: 'http_error', status: result.status };
    return { ok: true };
});

// IPC: report penceresini aç (temp dosya üzerinden)
ipcMain.handle('open-report-window', async (event, html) => {
    try {
        const tmpPath = path.join(os.tmpdir(), 'casting_plan_report.html');
        const baseHref = 'file:///' + __dirname.replace(/\\/g, '/') + '/';
        html = html.replace('<head>', `<head><base href="${baseHref}">`);
        await fsp.writeFile(tmpPath, html, 'utf8');
        const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
        const winW = Math.min(1400, sw);
        const winH = sh;
        const win = new BrowserWindow({
            width: winW,
            height: winH,
            x: Math.max(0, Math.round((sw - winW) / 2)),
            y: Math.max(0, Math.round((sh - winH) / 2)),
            title: 'Üretim Planı',
            icon: path.join(__dirname, 'kenan-metal-logo.png'),
            resizable: true,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                preload: path.join(__dirname, 'preload.js'),
            },
        });
        await win.loadFile(tmpPath);
        Menu.setApplicationMenu(null);
        return { ok: true };
    } catch (err) {
        return { ok: false, reason: 'write_error', message: err.message };
    }
});

// IPC: görseli panoya gerçek bir resim olarak yazar.
// Tarayıcının navigator.clipboard.write'ı pencere odakta değilken (ör.
// kopyalama Plan Çıktısı penceresinden tetiklendiğinde) reddediliyor ya da
// büyük görselde geç tamamlanıyordu; o arada panoda yalnızca HTML içine
// gömülü data-URL resmi kalıyor, WhatsApp bunu yapıştıramayıp hata
// veriyordu ("birkaç denemede oluyor"). Electron panosu odaktan bağımsız ve
// anında yazar; WhatsApp gibi uygulamalar bunu doğrudan resim olarak alır.
ipcMain.handle('clipboard-write-image', (event, dataUrl) => {
    try {
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
            return { ok: false, reason: 'invalid_image' };
        }
        const image = nativeImage.createFromDataURL(dataUrl);
        if (image.isEmpty()) return { ok: false, reason: 'empty_image' };
        clipboard.writeImage(image);
        return { ok: true };
    } catch (err) {
        return { ok: false, reason: 'clipboard_error', message: err.message };
    }
});

// Ana pencere dışındaki pencereler (Plan Çıktısı, raporlar, Geçmiş Dökümler,
// kayıtlı liste önizlemesi vb.) ESC ile kapanır. Müşteriler penceresi kendi
// içinde açık bir onay penceresi olabileceği için ESC'yi kendisi yönetir
// (index.html), güncelleme pencereleri ise hiç kapanmaz.
app.on('browser-window-created', (createdEvent, win) => {
    win.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || input.key !== 'Escape') return;
        if (win === mainWindow || win.__noEscClose) return;
        if (String(win.webContents.getURL()).includes('view=customers')) return;
        event.preventDefault();
        win.close();
    });
});

// IPC: mevcut pencereyi yazdır (webContents.print ile)
ipcMain.handle('print-current-window', (event) => {
    return new Promise((resolve) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (!win) {
            resolve({ ok: false, reason: 'no_window' });
            return;
        }
        win.webContents.print({ silent: false, printBackground: true }, (success, errorType) => {
            if (!success && errorType !== 'cancelled') console.error('Print error:', errorType);
            resolve({ ok: success, reason: success ? undefined : errorType });
        });
    });
});

// Müşteriler panelini ayrı, gerçek bir OS penceresi (native küçült/büyüt/kapat) olarak açar.
// Oturum bilgisi (currentSession) bu process'te tutulduğu için ikinci pencere de
// aynı oturumu paylaşır, tekrar giriş istenmez.
//
// Hız için: pencere her tıklamada sıfırdan kurulup koca index.html'i baştan
// yüklemek yerine, arka planda ÖNCEDEN hazırlanmış (gizli, içeriği yüklenip
// hazır sinyalini vermiş) bir "prewarmedCustomerWindow" tutulur — tıklanınca
// sadece show() edilir, anında açılır. Kapatıldığında o pencere yok edilir
// (veri bayatlamasın diye) ve bir sonraki tıklama için hemen arka planda
// yenisi hazırlanmaya başlanır.
let prewarmedCustomerWindow = null;
let prewarmedCustomerWindowReady = false;

function buildCustomerWindow() {
    const win = new BrowserWindow({
        width: 1100,
        height: 820,
        minWidth: 760,
        minHeight: 520,
        show: false,
        icon: path.join(__dirname, 'kenan-metal-logo.png'),
        title: 'Müşteriler',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
        },
        backgroundColor: '#f0f4f8',
    });
    win.loadFile('index.html', { search: 'view=customers' });
    return win;
}

// Bir sonraki "Müşteriler" tıklaması için arka planda gizli bir pencere
// hazırlar (içeriği yüklenip 'customer-window-ready' sinyalini verene kadar
// bekler). Zaten hazırlanmış/hazırlanmakta olan bir pencere varsa tekrar
// başlatmaz.
function prewarmCustomerWindow() {
    if (prewarmedCustomerWindow && !prewarmedCustomerWindow.isDestroyed()) return;
    prewarmedCustomerWindowReady = false;
    const win = buildCustomerWindow();
    prewarmedCustomerWindow = win;
    const onReady = (event) => {
        if (BrowserWindow.fromWebContents(event.sender) === win) {
            prewarmedCustomerWindowReady = true;
        }
    };
    ipcMain.on('customer-window-ready', onReady);
    win.on('closed', () => {
        ipcMain.removeListener('customer-window-ready', onReady);
        if (prewarmedCustomerWindow === win) {
            prewarmedCustomerWindow = null;
            prewarmedCustomerWindowReady = false;
        }
    });
}

function createCustomerWindow() {
    if (customerWindow && !customerWindow.isDestroyed()) {
        if (customerWindow.isMinimized()) customerWindow.restore();
        customerWindow.show();
        customerWindow.focus();
        return;
    }

    const usePrewarmed = prewarmedCustomerWindow && !prewarmedCustomerWindow.isDestroyed() && prewarmedCustomerWindowReady;
    if (usePrewarmed) {
        customerWindow = prewarmedCustomerWindow;
        prewarmedCustomerWindow = null;
        prewarmedCustomerWindowReady = false;
        customerWindow.show();
        customerWindow.focus();
        customerWindow.on('closed', () => {
            customerWindow = null;
            // Kapandı; bir sonraki tıklama anında açılsın diye hemen yenisini hazırla.
            prewarmCustomerWindow();
        });
        return;
    }

    // Önceden hazırlanmış pencere henüz hazır değilse (ör. çok erken
    // tıklanmışsa) onu iptal edip normal (biraz daha yavaş) yoldan aç.
    if (prewarmedCustomerWindow && !prewarmedCustomerWindow.isDestroyed()) {
        prewarmedCustomerWindow.destroy();
    }
    prewarmedCustomerWindow = null;
    prewarmedCustomerWindowReady = false;

    customerWindow = buildCustomerWindow();
    // "ready-to-show" sayfanın ilk boyanmasında tetiklenir — bu an, oturum
    // kontrolü (asenkron IPC) ve müşteri panelinin gerçek içerikle
    // doldurulmasından ÖNCE olabilir, bu yüzden pencereyi erken gösterirsek
    // kısa bir an ana planlayıcı ekranı görünüp müşteri paneli üstüne
    // oturana kadar bir "yanıp sönme" hissi oluşuyordu. Bunun yerine
    // renderer, kendi içeriğini (giriş ekranı ya da müşteri paneli) tam
    // hazırladıktan sonra 'customer-window-ready' sinyali gönderir; pencere
    // ancak o zaman gösterilir. Sinyal bir sebeple gelmezse (hata vb.)
    // yine de takılı kalmasın diye kısa bir yedek süre sonunda gösterilir.
    let customerWindowShown = false;
    const showCustomerWindowOnce = () => {
        if (customerWindowShown || !customerWindow || customerWindow.isDestroyed()) return;
        customerWindowShown = true;
        customerWindow.show();
    };
    const onCustomerWindowReady = (event) => {
        if (BrowserWindow.fromWebContents(event.sender) === customerWindow) showCustomerWindowOnce();
    };
    ipcMain.on('customer-window-ready', onCustomerWindowReady);
    customerWindow.once('ready-to-show', () => setTimeout(showCustomerWindowOnce, 500));
    customerWindow.on('closed', () => {
        ipcMain.removeListener('customer-window-ready', onCustomerWindowReady);
        customerWindow = null;
        // Bir sonraki tıklama anında açılsın diye hemen arka planda yenisini hazırla.
        prewarmCustomerWindow();
    });
}

ipcMain.handle('open-customer-window', () => {
    createCustomerWindow();
    return { ok: true };
});

// Açılışta güncelleme kontrolü bitene kadar (aşağıda whenReady içinde)
// ana pencerenin gösterilmesini erteler: aksi halde pencere önce görünüp
// az sonra güncelleme bulunursa uygulama hemen yeniden başlayacağı için
// kullanıcı "bir pencere anlık açılıp kapandı" hissi yaşıyordu.
let startupUpdateGateOpen = false;
let triggerMainWindowShow = null;
// Açılışta bir güncelleme gerçekten indiriliyorsa true olur. Aşağıdaki mutlak
// güvenlik ağı zaman aşımının, indirme sürerken ana pencereyi (giriş ekranını)
// göstermesini engeller: indirme birkaç dakika sürebildiği için pencere
// açılıyor, indirme bitince quitAndInstall uygulamayı kapatıyordu ve kullanıcı
// "güncelleme bitmeden giriş ekranı açılıyor, sonra kapanıyor" yaşıyordu.
let startupUpdateInProgress = false;
// İndirme (ya da indirme bitince quitAndInstall) takılırsa pencere sonsuza
// kadar gizli kalmasın diye son ilerleme anı tutulur; uzun süre hiç ilerleme
// yoksa güvenlik ağı yine devreye girip ana pencereyi gösterir.
let startupUpdateLastProgressAt = 0;
const STARTUP_UPDATE_STALL_MS = 180000;

function isStartupUpdateActive() {
    return startupUpdateInProgress &&
        Date.now() - startupUpdateLastProgressAt < STARTUP_UPDATE_STALL_MS;
}

function createWindow() {
    // Pencere daha en başta, oluşturulduğu anda zaten doğru tam ekran
    // boyutunda açılır. Önceki sürümde 1440x920 ile oluşturulup gösterilmeden
    // hemen önce setBounds() ile büyütülüyordu — ekran kaydıyla doğrulandı:
    // bu, ekranın bir kısmının boyanmamış (beyaz) kalıp diğer kısmının doğru
    // renkte göründüğü bir kısmi-yeniden-boyama hatasına yol açıyordu.
    // Hiç yeniden boyutlandırma yapmadan, ilk andan itibaren doğru boyutta
    // oluşturmak bu sınıf hataları tamamen ortadan kaldırır.
    const primaryWorkArea = screen.getPrimaryDisplay().workArea;
    mainWindow = new BrowserWindow({
        x: primaryWorkArea.x,
        y: primaryWorkArea.y,
        width: primaryWorkArea.width,
        height: primaryWorkArea.height,
        minWidth: 900,
        minHeight: 600,
        show: false,
        icon: path.join(__dirname, 'kenan-metal-logo.png'),
        title: 'Kenan Metal - Döküm Planlayıcı',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
        },
        backgroundColor: '#f0f4f8',
    });

    Menu.setApplicationMenu(null);

    const DESIGN_WIDTH = 2560;
    const DESIGN_HEIGHT = 1350;
    const applyResponsiveZoom = () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const display = screen.getDisplayMatching(mainWindow.getBounds());
        const width = mainWindow.getContentBounds().width || display.workAreaSize.width;
        const height = mainWindow.getContentBounds().height || display.workAreaSize.height;
        const factor = Math.max(
            0.30,
            Math.min(1, width / DESIGN_WIDTH, height / DESIGN_HEIGHT)
        );
        mainWindow.webContents.setZoomFactor(factor);
    };
    mainWindow.loadFile('index.html');

    // "ready-to-show" ilk boyamada tetiklenir — bu an, oturum kontrolü
    // (asenkron IPC) ve giriş ekranının/ana panonun asıl içeriğiyle
    // doldurulmasından ÖNCE olabilir. Pencereyi o an gösterirsek, içerik
    // bir sonraki adımda yerine oturana kadar kısa bir "ekran git gel"
    // hissi oluşuyordu. Bunun yerine renderer kendi içeriğini (giriş ekranı
    // ya da dolu ana pano) hazırladıktan sonra 'main-window-ready' sinyali
    // gönderir; pencere ancak o zaman gösterilir. Sinyal bir sebeple
    // gelmezse yine de takılı kalmasın diye kısa bir yedek süre sonunda
    // gösterilir.
    // maximize() de show()'dan önce değil, tam o anda çağrılıyor: gizli bir
    // pencereyi önceden büyütmek bazı Windows kurulumlarında pencere
    // görünür olduğunda beyaz bir çerçeve/anlık beyaz ekran (flash) olarak
    // yeniden boyanmasına yol açabiliyor.
    // İki ayrı koşul var ve İKİSİ de sağlanmadan pencere gösterilmemeli:
    // (1) açılış güncelleme kontrolü sonuçlanmış olmalı (updateCheckDone),
    // (2) renderer içeriğini gerçekten hazırlamış olmalı (contentReady).
    // Önceki sürümde bu ikisi karışmıştı: güncelleme kontrolü bitince pencere
    // içerik henüz yüklenmeden gösteriliyordu (did-finish-load'dan yüzlerce
    // ms önce), bu da "boş/beyaz ekran anlık görünüp içerik üstüne oturuyor"
    // şeklindeki flaşın asıl nedeniydi (log ile doğrulandı).
    let mainWindowShown = false;
    let updateCheckDone = false;
    let contentReady = false;
    const tryShowMainWindow = () => {
        if (mainWindowShown || !mainWindow || mainWindow.isDestroyed()) return;
        if (!updateCheckDone || !contentReady) return;
        mainWindowShown = true;
        // Pencere zaten oluşturulduğu andan beri doğru tam ekran boyutunda
        // (bkz. createWindow). Burada artık setBounds() ile yeniden
        // boyutlandırma YAPILMIYOR — ekran kaydıyla doğrulandı: gösterilmeden
        // hemen önce boyut değiştirmek, ekranın bir kısmının boyanmamış
        // (beyaz) kalıp diğer kısmının doğru renkte göründüğü bir kısmi-
        // yeniden-boyama hatasına yol açıyordu. maximize() sadece OS'un
        // "maximized" durum bayrağını (görev çubuğu/geri yükle davranışı
        // için) ayarlar; boyut zaten doğru olduğundan görünür bir animasyon
        // tetiklemiyor.
        mainWindow.maximize();
        applyResponsiveZoom();
        mainWindow.show();
    };
    triggerMainWindowShow = () => {
        updateCheckDone = true;
        tryShowMainWindow();
    };
    const onMainWindowReady = (event) => {
        if (BrowserWindow.fromWebContents(event.sender) === mainWindow) {
            contentReady = true;
            tryShowMainWindow();
        }
    };
    ipcMain.on('main-window-ready', onMainWindowReady);
    mainWindow.once('ready-to-show', () => setTimeout(() => {
        contentReady = true;
        tryShowMainWindow();
    }, 500));
    // MUTLAK GÜVENLİK AĞI: yukarıdaki iki tetikleyici de (renderer sinyali,
    // ready-to-show sonrası 500ms) "ready-to-show" olayının gerçekleşmesine
    // bağlı. Renderer çökerse ya da ilk boyama hiç gerçekleşmezse bu olay
    // hiç ateşlenmez ve pencere SONSUZA KADAR gizli kalır — süreç yine de
    // çalışmaya devam edip tek-örnek kilidini elinde tutar, bu yüzden
    // sonraki her açma denemesi de sessizce hiçbir şey göstermeden ölür.
    // Ekran kaydıyla doğrulanan "uygulama hiç açılmıyor" şikâyetinin asıl
    // nedeni buydu. 'ready-to-show'dan bağımsız, mutlak bir zaman aşımı ile
    // pencere ne olursa olsun görünür hale getiriliyor.
    // Ancak bu ağ, açılışta gerçekten bir güncelleme İNDİRİLİYORKEN devreye
    // girmemeli: indirme (yüzlerce MB) 8 saniyeden çok daha uzun sürer, bu
    // yüzden zaman aşımı giriş ekranını güncelleme ekranının üstüne açıyor,
    // indirme bitince de quitAndInstall uygulamayı kapatıyordu. İndirme
    // sürdüğü sürece bekle; bittiğinde ya da başarısız olduğunda ağ yine
    // görevini yapabilsin diye yeniden kuruluyor.
    const armAbsoluteShowFallback = () => setTimeout(() => {
        if (mainWindowShown) return;
        if (isStartupUpdateActive()) {
            armAbsoluteShowFallback();
            return;
        }
        updateCheckDone = true;
        contentReady = true;
        tryShowMainWindow();
    }, 8000);
    armAbsoluteShowFallback();
    mainWindow.webContents.on('did-finish-load', applyResponsiveZoom);
    mainWindow.on('resize', applyResponsiveZoom);
    mainWindow.on('move', applyResponsiveZoom);
    const thisWindowTrigger = triggerMainWindowShow;
    mainWindow.on('closed', () => {
        ipcMain.removeListener('main-window-ready', onMainWindowReady);
        if (triggerMainWindowShow === thisWindowTrigger) triggerMainWindowShow = null;
        // Arka planda önceden hazırlanmış (gizli, kullanıcıya görünmeyen)
        // bir Müşteriler penceresi varsa, ana pencere kapanırken onu da yok
        // et — aksi halde Electron bu görünmez pencereyi "hâlâ açık pencere
        // var" sayıp 'window-all-closed' hiç tetiklenmez ve uygulama görünmez
        // şekilde arka planda çalışmaya devam eder.
        if (prewarmedCustomerWindow && !prewarmedCustomerWindow.isDestroyed()) {
            prewarmedCustomerWindow.destroy();
        }
    });
}

app.whenReady().then(async () => {
    if (!gotSingleInstanceLock) return;
    currentSession = loadStoredSession();
    // Pencereyi (gizli) HEMEN oluştur — asıl gösterimi zaten renderer'ın
    // hazır sinyaline kadar erteliyoruz, ama pencerenin kendisi bu kadar
    // erken var olmazsa Windows, uygulama açılış güncelleme kontrolünü
    // (ağ isteği, birkaç saniyeye kadar sürebilir) bitirene kadar geçen
    // sürede gerçek pencere yerine boş/beyaz bir "hayalet" pencere
    // gösterebiliyor — kullanıcının "başka bir pencere açılıp kapanıyor
    // gibi" olarak tarif ettiği şey muhtemelen budur.
    createWindow();
    let updateApplied = false;
    try {
        updateApplied = await checkForStartupUpdate();
    } finally {
        if (!updateApplied) {
            startupUpdateGateOpen = true;
            if (triggerMainWindowShow) triggerMainWindowShow();
        }
    }
    if (updateApplied) return;
    if (currentSession) {
        // Sayfa (ve renderer'daki 'auth-forced-logout' dinleyicisi) tam
        // yüklenmeden ilk anlık kontrolü tetiklersek olay kaybolabilir —
        // bu yüzden yükleme bitene kadar bekleniyor.
        mainWindow.webContents.once('did-finish-load', () => startSessionCheck());
    }
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
        createWindow();
        return;
    }
    // Pencere ekran dışında bir konuma sıkışmış olabilir (ör. artık bağlı
    // olmayan ikinci bir monitörün koordinatlarında) — bu yüzden görünür
    // olmasını sadece show()/focus()'a değil, ekranın çalışma alanına
    // zorla taşımaya da bırakıyoruz.
    if (mainWindow.isMinimized()) mainWindow.restore();
    try {
        const workArea = screen.getDisplayMatching(mainWindow.getBounds()).workArea;
        mainWindow.setBounds(workArea);
        mainWindow.maximize();
    } catch { /* ekran bilgisi alınamazsa sadece show/focus ile devam et */ }
    mainWindow.show();
    mainWindow.focus();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

// Uygulama düzgün kapatıldığında sunucudaki oturum kaydını hemen sil — aksi
// halde "son görülme" penceresi dolana kadar (bkz. SESSION_ACTIVE_WINDOW_MS)
// başka bir cihazdan bakan biri hâlâ "açık" görür. Diskteki oturum dosyasına
// dokunulmuyor: "beni hatırla" işaretliyse bir sonraki açılışta otomatik
// giriş için token orada kalmaya devam eder, sadece sunucu tarafı kapatılır.
let sessionEndedBeforeQuit = false;
app.on('before-quit', (event) => {
    if (sessionEndedBeforeQuit || !currentSession) return;
    event.preventDefault();
    sessionEndedBeforeQuit = true;
    const config = readCloudConfig();
    const token = currentSession.token;
    const finish = () => app.quit();
    if (!config || !token) { finish(); return; }
    withTimeout(fetch(`${config.url}/api/users/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ sessionToken: token }),
    }), 3000).catch(() => { /* en iyi çaba; pasif zaman aşımı yedek olarak kalır */ }).finally(finish);
});
