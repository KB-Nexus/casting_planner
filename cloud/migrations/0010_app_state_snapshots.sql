-- Uzun süreli yedekler: app_state_backup yalnızca son ~2,5 saati kapsıyor.
-- kind = 'daily'         : her günün ilk kaydı, 90 gün saklanır.
-- kind = 'before-delete' : Geçmiş Dökümler'den tek kayıtta 2+ kayıt çıkarılmadan
--                          hemen önceki hal, son 60 tanesi saklanır.
CREATE TABLE app_state_snapshot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  stamp TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  version INTEGER,
  history_count INTEGER,
  created_at TEXT NOT NULL,
  created_by_username TEXT,
  created_by_hostname TEXT
);

CREATE INDEX idx_app_state_snapshot_kind ON app_state_snapshot (kind, id);
