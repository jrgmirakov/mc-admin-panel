import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Extract } from 'unzipper';
import * as proc from './serverProcess.js';
import { decryptBuffer, decryptFileToStream } from './hosting.js';

// Runs on a FRIEND's machine, pointed at the primary owner's panel. While the primary is
// reachable, keeps a local encrypted copy of its latest world snapshot fresh. If the primary
// goes dark for a while, the panel UI still exposes a manual "activate" button - but if this
// friend already has their Minecraft launcher and game client open (meaning they're clearly
// trying to play), activateLocally() also fires on its own so they don't have to know the panel
// exists at all. This ONLY ever applies to an install configured with HOSTING_* env vars, i.e. a
// friend's failover copy - the owner's own primary install never has these set, so none of this
// code path is reachable there.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, '..', 'data', 'hosting-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });
const CACHED_SNAPSHOT = path.join(CACHE_DIR, 'snapshot.enc');
const CACHED_META = path.join(CACHE_DIR, 'meta.json');

const PRIMARY_URL = (process.env.HOSTING_PRIMARY_URL || '').replace(/\/$/, '');
const API_TOKEN = process.env.HOSTING_API_TOKEN || '';
const HOLDER_SECRET = process.env.HOSTING_HOLDER_SECRET || '';
const MC_SERVER_JAR = process.env.MC_SERVER_JAR || 'paper.jar';
const POLL_MS = Math.max(Number(process.env.HOSTING_POLL_SECONDS) || 30, 10) * 1000;
const OFFLINE_THRESHOLD = 3; // consecutive failed polls before we call the primary "down"

let consecutiveFailures = 0;
let state = { primaryReachable: null, lastCheckedAt: null, lastSnapshotAt: null, cachedReady: false, error: null };
let noticeShown = false;
let autoActivating = false;
let fullBundleFetched = false;

function isConfigured() {
  return Boolean(PRIMARY_URL && API_TOKEN && HOLDER_SECRET);
}

// Talks to the Electron main process, if we're running as its forked child (packaged desktop
// app on the friend's machine). No-op for a plain `node src/index.js` dev run.
function notifyDesktopShell(text) {
  console.log(`[hostAgent] ${text}`);
  if (process.send) process.send({ channel: 'hosting-notice', text });
}

const LAUNCHER_PROCESS_NAMES = ['MinecraftLauncher.exe', 'Minecraft.exe'];
const CLIENT_PROCESS_NAMES = ['javaw.exe', 'java.exe'];

// Best-effort heuristic via `tasklist` - javaw.exe/java.exe can't be told apart from the failover
// server's own JVM once that's running (guarded against separately via proc.isManaged()), or from
// some unrelated Java app the friend happens to have open. Good enough for "did they just open
// Minecraft", not a security boundary.
function listRunningProcessNames() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const names = stdout
        .split(/\r?\n/)
        .map((line) => line.split(',')[0]?.replace(/^"|"$/g, ''))
        .filter(Boolean);
      resolve(names);
    });
  });
}

async function detectMinecraftActivity() {
  const names = await listRunningProcessNames();
  return {
    launcherRunning: names.some((n) => LAUNCHER_PROCESS_NAMES.includes(n)),
    clientRunning: names.some((n) => CLIENT_PROCESS_NAMES.includes(n))
  };
}

// Runs alongside the snapshot poll: if the primary is confirmed down, we have a cached copy
// ready, and this friend's PC shows them clearly trying to play (launcher open, then the game
// client itself open), start the failover copy without waiting for anyone to click the panel's
// "activate" button. A notice fires as soon as just the launcher is open, ahead of the actual
// activation, so it's never a silent surprise.
async function autoActivateCheck() {
  if (!isConfigured()) return;
  if (state.primaryReachable !== false || !state.cachedReady) {
    noticeShown = false;
    return;
  }
  if (proc.isManaged() || autoActivating) return;

  const { launcherRunning, clientRunning } = await detectMinecraftActivity();

  if (launcherRunning && !noticeShown) {
    notifyDesktopShell('Основной сервер недоступен. Если запустишь Minecraft, резервная копия автоматически поднимется на этом компьютере.');
    noticeShown = true;
  }

  if (launcherRunning && clientRunning) {
    autoActivating = true;
    try {
      await activateLocally();
      notifyDesktopShell('Резервный сервер запущен на этом компьютере из последней копии — заходи как обычно.');
    } catch (e) {
      console.error('[hostAgent] auto-activate failed:', e.message);
      autoActivating = false; // allow retrying on the next tick
    }
  }
}

// The api_tokens table backs this the same way it backs CLI scripting - a standing nvp_
// token tied to whatever account enrolled, no expiry, no password ever stored on this
// machine. If it's revoked (the owner clicked "Отозвать"), calls just start 401ing.
async function callPrimary(path, opts = {}) {
  return fetch(`${PRIMARY_URL}${path}`, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${API_TOKEN}` } });
}

function deriveKey(secretHex) {
  return crypto.scryptSync(secretHex, 'nova-panel-hosting', 32);
}

async function unwrapContentKey() {
  const res = await callPrimary('/api/hosting/wrapped-key');
  if (!res.ok) throw new Error('wrapped-key-unavailable');
  const { wrappedKey, iv, authTag } = await res.json();
  const blob = Buffer.concat([Buffer.from(iv, 'base64'), Buffer.from(authTag, 'base64'), Buffer.from(wrappedKey, 'base64')]);
  return decryptBuffer(blob, deriveKey(HOLDER_SECRET));
}

// The rolling snapshot only ever contains world data - the jars/plugins/configs needed to
// actually run a server come from the (one-time, heavier) full bundle. A friend who just
// clicked "Стать резервным хостом" has neither yet, so grab this once, automatically, the
// first time the primary is reachable - they never have to know "full bundle" is a concept.
async function ensureServerFilesReady() {
  if (fullBundleFetched || !process.env.MC_SERVER_DIR) return;
  if (fs.existsSync(path.join(process.env.MC_SERVER_DIR, MC_SERVER_JAR))) {
    fullBundleFetched = true;
    return;
  }
  const res = await callPrimary('/api/hosting/full-bundle');
  if (!res.ok || !res.body) return; // owner's bundle isn't built yet - try again next poll
  const contentKey = await unwrapContentKey();
  const tmpPath = path.join(CACHE_DIR, 'full-bundle.enc');
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmpPath));
  const tmpZipPath = path.join(CACHE_DIR, 'full-bundle-extract-tmp.zip');
  const out = fs.createWriteStream(tmpZipPath);
  await new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
    decryptFileToStream(tmpPath, out, contentKey).catch(reject);
  });
  fs.mkdirSync(process.env.MC_SERVER_DIR, { recursive: true });
  await fs.createReadStream(tmpZipPath).pipe(Extract({ path: process.env.MC_SERVER_DIR })).promise();
  fs.unlinkSync(tmpZipPath);
  fs.unlinkSync(tmpPath);
  fullBundleFetched = true;
  notifyDesktopShell('Файлы сервера скачаны и готовы — резервная копия сможет запуститься на этом компьютере, если понадобится.');
}

let polling = false;

async function poll() {
  if (!isConfigured() || polling) return; // a world snapshot can be multiple GB - if the
  // previous poll is still downloading it when the next tick fires, starting a second one on
  // top would just have them stomp on the same .tmp file forever and it would never finish.
  polling = true;
  state.lastCheckedAt = Date.now();
  try {
    const healthRes = await fetch(`${PRIMARY_URL}/api/health`, { signal: AbortSignal.timeout(8000) });
    if (!healthRes.ok) throw new Error('health-bad-status');

    consecutiveFailures = 0;
    state.primaryReachable = true;
    state.error = null;
    noticeShown = false;
    autoActivating = false;

    await ensureServerFilesReady().catch((e) => console.error('[hostAgent] full-bundle fetch failed:', e.message));

    const metaRes = await callPrimary('/api/hosting/snapshot/meta');
    if (!metaRes.ok) return;
    const remoteMeta = await metaRes.json();
    const localMeta = fs.existsSync(CACHED_META) ? JSON.parse(fs.readFileSync(CACHED_META, 'utf8')) : null;
    if (!remoteMeta.sha256 || remoteMeta.sha256 === localMeta?.sha256) return; // already have the latest

    const snapRes = await callPrimary('/api/hosting/snapshot');
    if (!snapRes.ok || !snapRes.body) return;
    // Streamed straight to disk - buffering the whole response in memory first falls over once
    // a world snapshot gets into the GB range (exactly the case that exposed this).
    const tmpPath = CACHED_SNAPSHOT + '.tmp';
    await pipeline(Readable.fromWeb(snapRes.body), fs.createWriteStream(tmpPath));
    fs.renameSync(tmpPath, CACHED_SNAPSHOT);
    fs.writeFileSync(CACHED_META, JSON.stringify(remoteMeta));
    state.lastSnapshotAt = Date.now();
    state.cachedReady = true;
  } catch (e) {
    consecutiveFailures++;
    if (consecutiveFailures >= OFFLINE_THRESHOLD) {
      state.primaryReachable = false;
    }
    state.error = e.message;
  } finally {
    polling = false;
  }
}

export function agentStatus() {
  return {
    configured: isConfigured(),
    ...state,
    cachedReady: fs.existsSync(CACHED_SNAPSHOT) && fs.existsSync(CACHED_META)
  };
}

const ACTIVITY_CHECK_MS = 15000;

export function startAgent() {
  if (!isConfigured()) return;
  console.log(`[hostAgent] watching primary panel at ${PRIMARY_URL} (poll every ${POLL_MS / 1000}s)`);
  poll();
  setInterval(poll, POLL_MS);
  setInterval(() => autoActivateCheck().catch((e) => console.error('[hostAgent] activity check failed:', e.message)), ACTIVITY_CHECK_MS);
}

/** Decrypts the cached snapshot and extracts it over MC_SERVER_DIR, then starts the local server process. */
export async function activateLocally() {
  if (!fs.existsSync(CACHED_SNAPSHOT)) throw new Error('no-cached-snapshot');
  if (!process.env.MC_SERVER_DIR) throw new Error('MC_SERVER_DIR-not-configured-locally');

  const contentKey = await unwrapContentKey();
  const tmpZipPath = path.join(CACHE_DIR, 'extract-tmp.zip');
  const out = fs.createWriteStream(tmpZipPath);
  await new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
    decryptFileToStream(CACHED_SNAPSHOT, out, contentKey).catch(reject);
  });

  await fs
    .createReadStream(tmpZipPath)
    .pipe(Extract({ path: process.env.MC_SERVER_DIR }))
    .promise();
  fs.unlinkSync(tmpZipPath);

  const result = proc.start();
  if (!result.ok) throw new Error(result.error || 'start-failed');
  return { ok: true };
}
