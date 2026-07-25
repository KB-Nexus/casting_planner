-- Mevcut kullanıcıların şifre hash'i eski iterasyon sayısıyla üretildi;
-- düz metin şifre olmadan yeniden hash'lenemez, bu yüzden her satırın kendi
-- iterasyon sayısını tutuyoruz ve girişte gerekirse kademeli yükseltiyoruz.
ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000;

-- Giriş denemesi hız sınırlama (IP başına)
CREATE TABLE login_attempts (
  identifier TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  first_fail_at TEXT NOT NULL,
  last_fail_at TEXT NOT NULL
);

-- Sık sorgulanan kolonlara eksik indeksler
CREATE INDEX idx_user_sessions_username ON user_sessions (username);
CREATE INDEX idx_user_sessions_role_last_seen ON user_sessions (role, last_seen_at);

-- Kullanılmayan eski dosya-kilidi tablosu (login sırasında oturum devralma ile
-- değiştirildi, bkz. worker.js userLogin) — artık okunmuyor/yazılmıyor.
DROP TABLE IF EXISTS app_lock;
