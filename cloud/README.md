# KM Planlayıcı — mobil yönetim uygulaması (`/yonetim/`)

Worker adresinin sonuna `/yonetim/` eklenerek açılan, telefona "Ana ekrana
ekle" ile kurulan web uygulaması (PWA). Kaynağı `src/mobile-app.js`.

- Giriş, Döküm Planlayıcı kullanıcı adı/şifresiyle `purpose: "mobile"` olarak
  yapılır. Bu oturum masaüstündeki "aynı anda tek yazar" kuralına sayılmaz,
  masaüstü oturumunu düşürmez ve uygulama verisini (`/api/state`) okuyup
  yazamaz.
- Herkes: Üretim Planı (Kenan) ve Geçmiş Dökümler.
- Yalnızca yönetici: Kullanıcılar (ekle/sil), Oturumlar (masaüstü
  oturumlarına çıkış yaptır), Aktivite Geçmişi. Mobilden yapılan kullanıcı ve
  oturum işlemleri aktivite geçmişine "Mobil uygulama" olarak yazılır.
- İkon `src/mobile-icon.js` içinde gömülüdür (kenan-metal-logo.png).

Yerel deneme: `cloud/.dev.vars` dosyasına üç gizli değeri yazıp
`npx wrangler d1 migrations apply casting-plan --local --config cloud/wrangler.toml`
ve `npx wrangler dev --local --config cloud/wrangler.toml` çalıştırın.

# Salt-okunur mobil üretim planı

Bu Worker son üretim planını D1 içinde tutar. Görüntüleme şifreyle, masaüstü
uygulamasından yükleme ise ayrı bir gizli anahtarla korunur.

## İlk kurulum

Cloudflare hesabında oturum açtıktan sonra proje kökünde:

1. `npx wrangler login`
2. `npx wrangler d1 create casting-plan`
3. Komutun verdiği `database_id` değerini `cloud/wrangler.toml` içine yazın.
4. `npm run cloud:db:init`
5. Üç güçlü ve birbirinden farklı gizli değer oluşturun:
   - `npx wrangler secret put VIEWER_PASSWORD --config cloud/wrangler.toml`
   - `npx wrangler secret put UPLOAD_TOKEN --config cloud/wrangler.toml`
   - `npx wrangler secret put SESSION_SECRET --config cloud/wrangler.toml`
6. `npm run cloud:deploy`

Dağıtım sonunda verilen `https://...workers.dev` adresini ve `UPLOAD_TOKEN`
değerini `%APPDATA%\casting-planner\cloud-plan.config.json` dosyasına yazın:

```json
{
  "url": "https://kenan-metal-casting-plan.HESAP.workers.dev",
  "uploadToken": "UPLOAD_TOKEN_DEGERI"
}
```

Uygulamayı yeniden başlatın ve planda bir değişiklik yapın. Son plan otomatik
olarak yüklenir. Telefon kullanıcıları Worker adresini açıp `VIEWER_PASSWORD`
ile giriş yapar.
