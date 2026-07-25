CREATE TABLE session_revocations (
  token TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  revoked_at TEXT NOT NULL
);
