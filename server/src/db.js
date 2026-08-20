import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

// Node's built-in SQLite (stable enough for our needs: a handful of local accounts + an audit log).
// Avoids the better-sqlite3 native build, which needs MSVC build tools this machine doesn't have.
export const db = new DatabaseSync(path.join(dataDir, 'panel.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'moderator',
    sections TEXT NOT NULL DEFAULT '[]',
    capabilities TEXT NOT NULL DEFAULT '[]',
    linked_mc_uuid TEXT,
    linked_mc_name TEXT,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS panel_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Standing CLI/script tokens, one user can hold several (e.g. one per machine/purpose).
  CREATE TABLE IF NOT EXISTS api_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    last_used_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Single-row vault holding the random AES key that actually encrypts backup snapshots.
  -- Never leaves this machine in the clear.
  CREATE TABLE IF NOT EXISTS hosting_vault (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    content_key_hex TEXT NOT NULL
  );

  -- One row per person/machine authorized to host a failover copy. content_key wrapped with
  -- that holder's own secret (only they ever see the unwrapped secret, once, at enroll time).
  CREATE TABLE IF NOT EXISTS hosting_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    wrapped_key TEXT NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Periodic online-player-count samples, aggregated by day-of-week/hour to show peak times.
  CREATE TABLE IF NOT EXISTS online_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    taken_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    player_count INTEGER NOT NULL
  );
`);

// Migration for DBs created before the capabilities column existed - SQLite has no
// "ADD COLUMN IF NOT EXISTS", so just try it and ignore the "duplicate column" error.
try {
  db.exec("ALTER TABLE users ADD COLUMN capabilities TEXT NOT NULL DEFAULT '[]'");
} catch {
  // already has it
}

export const ALL_SECTIONS = ['players', 'world', 'economy', 'permissions', 'monitoring', 'plugins', 'server', 'settings', 'hosting'];

// Finer-grained than sections - these gate individually risky/powerful features so a
// moderator with "server" access doesn't automatically get, say, arbitrary code execution.
// Admins implicitly have all of these; only matters for moderator accounts.
export const ALL_CAPABILITIES = [
  'code-exec',
  'file-manager',
  'ftp-sftp',
  'database',
  'api-tokens',
  'ddos-tools',
  'ports',
  'scheduler',
  'ai-moderation',
  'live-map'
];

// Several features want an occasional Groq call (crash diagnosis, translation) but it's the same
// key the owner already pasted in once for AI log analysis - no reason to make them paste it
// again per feature.
export function getGroqApiKey() {
  return getSetting('ai_log_analysis', {}).groqApiKey || '';
}

export function getSetting(key, defaultValue = null) {
  const row = db.prepare('SELECT value FROM panel_settings WHERE key = ?').get(key);
  if (!row) return defaultValue;
  try {
    return JSON.parse(row.value);
  } catch {
    return row.value;
  }
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO panel_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

function bootstrapAdmin() {
  const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (count > 0) return;

  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    console.warn('[db] No users exist and ADMIN_USERNAME/ADMIN_PASSWORD are not set in .env - you will not be able to log in.');
    return;
  }
  const hash = bcrypt.hashSync(password, 12);
  db.prepare(
    'INSERT INTO users (username, password_hash, role, sections, linked_mc_name) VALUES (?, ?, ?, ?, ?)'
  ).run(username, hash, 'admin', JSON.stringify(ALL_SECTIONS), username);
  console.log(`[db] Bootstrapped admin account "${username}". The plaintext password from .env is never stored - only its hash.`);
}

bootstrapAdmin();

export function logAction(username, action, detail) {
  db.prepare('INSERT INTO audit_log (username, action, detail) VALUES (?, ?, ?)').run(
    username,
    action,
    typeof detail === 'string' ? detail : JSON.stringify(detail ?? null)
  );
}

export function recordOnlineSnapshot(count) {
  db.prepare('INSERT INTO online_snapshots (player_count) VALUES (?)').run(count);
}

// 7x24 grid (day-of-week 0=Sunday .. 6=Saturday, hour 0-23) of average online count, built from
// whatever history has accumulated so far - sparse at first, fills in as the server runs longer.
export function getOnlineHeatmap(days = 30) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const rows = db
    .prepare(
      `SELECT CAST(strftime('%w', taken_at, 'unixepoch', 'localtime') AS INTEGER) AS dow,
              CAST(strftime('%H', taken_at, 'unixepoch', 'localtime') AS INTEGER) AS hour,
              AVG(player_count) AS avg_count,
              COUNT(*) AS samples
       FROM online_snapshots
       WHERE taken_at >= ?
       GROUP BY dow, hour`
    )
    .all(since);
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ avg: 0, samples: 0 })));
  for (const row of rows) {
    grid[row.dow][row.hour] = { avg: row.avg_count, samples: row.samples };
  }
  return grid;
}

export function getAuditLog(limit = 200) {
  return db
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?')
    .all(Math.min(Math.max(Number(limit) || 200, 1), 1000));
}
