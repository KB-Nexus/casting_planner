-- Fason (başka firmaya yaptırılan döküm) planının mobil görünümü. Masaüstü
-- uygulaması Fason modundayken planı source:"fason" ile /api/upload'a
-- gönderir; Kenan planı eskisi gibi current_plan'da durur.
CREATE TABLE IF NOT EXISTS fason_plan (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
