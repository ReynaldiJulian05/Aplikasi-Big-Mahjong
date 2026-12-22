-- Cloudflare D1 (SQLite) schema for BIG MAHJONG Operasional v4
-- Run: npx wrangler d1 execute big_mahjong_db --file=./schema.sql

CREATE TABLE IF NOT EXISTS daily_reports (
  report_date TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_reports_expires ON daily_reports (expires_at);

CREATE TABLE IF NOT EXISTS photos_meta (
  id TEXT PRIMARY KEY,
  report_date TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Operasional',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_photos_meta_date ON photos_meta (report_date);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  report_date TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_date ON audit_logs (report_date);
