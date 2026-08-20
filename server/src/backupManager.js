import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ZipArchive } from 'archiver';
import { fileURLToPath } from 'node:url';
import { plugin } from './pluginClient.js';
import { encryptStreamToFile, getContentKey } from './hosting.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.join(__dirname, '..', 'data', 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const SERVER_DIR = process.env.MC_SERVER_DIR || '';
const SNAPSHOT_ENC = path.join(BACKUP_DIR, 'latest-snapshot.enc');
const SNAPSHOT_META = path.join(BACKUP_DIR, 'latest-snapshot.meta.json');
const FULL_BUNDLE_ENC = path.join(BACKUP_DIR, 'full-bundle.enc');
const FULL_BUNDLE_META = path.join(BACKUP_DIR, 'full-bundle.meta.json');

// Just the world data + the handful of small files that change during normal play. Kept small
// on purpose so it can realistically run every 1-5 minutes without hammering disk/CPU.
const SNAPSHOT_ENTRIES = ['world', 'world_nether', 'world_the_end', 'server.properties', 'whitelist.json',
  'ops.json', 'banned-players.json', 'banned-ips.json', 'permissions.yml'];

// Everything needed to run the server from scratch on another machine (jars, plugin configs, etc).
// Heavy - only built on demand, not on the rolling timer.
const FULL_BUNDLE_EXCLUDE = new Set(['data', 'logs', '.console_history', 'cache']);

let timer = null;
let building = false;

// Minecraft holds session.lock open exclusively while the server is running (that's the whole
// point of the file - it's how the server detects another process touching the same world), so
// reading it for a zip entry throws EBUSY on Windows. Skip it; nothing is lost, world data is not
// stored in it, and it doesn't exist on the extract side anyway (Paper recreates it on boot).
const SKIP_FILENAMES = new Set(['session.lock']);

// Any of the ~40 plugins on this server can hold a file open exclusively at the moment a backup
// runs (a WAL-mode SQLite db, a plugin's own lock file, etc) - not just session.lock, and not
// predictable in advance. One locked file used to abort the ENTIRE bundle/snapshot with EBUSY;
// now it's skipped (logged once) and everything else still gets backed up. A live server can
// never guarantee every file is quiescent at backup time - that's normal, not a sign of a bad
// backup.
function addTree(archive, fullPath, entryName) {
  let stat;
  try {
    stat = fs.statSync(fullPath);
  } catch (e) {
    console.warn(`[backupManager] skipping unreadable "${entryName}": ${e.message}`);
    return;
  }
  if (stat.isDirectory()) {
    let children;
    try {
      children = fs.readdirSync(fullPath);
    } catch (e) {
      console.warn(`[backupManager] skipping unreadable directory "${entryName}": ${e.message}`);
      return;
    }
    for (const child of children) {
      if (SKIP_FILENAMES.has(child)) continue;
      addTree(archive, path.join(fullPath, child), `${entryName}/${child}`);
    }
  } else {
    addFile(archive, fullPath, entryName, stat.size);
  }
}

// A file that opens fine can still throw EBUSY on the actual read a moment later - some
// plugin's own database/state file can be under near-continuous write pressure the whole time
// the server is up, so the failure shows up mid-read, not at open. archiver's `.file(path)`
// hands the read entirely to its own internal scheduling with no way to retry a single entry,
// so for anything small enough to safely hold in memory, read it here instead (with retries)
// and hand archiver the finished buffer - one flaky read of a config file is then invisible to
// the rest of the backup. Large files (world region files etc) fall back to the streaming path,
// accepting the small residual risk rather than buffering hundreds of MB per file.
const INLINE_READ_MAX_BYTES = 64 * 1024 * 1024;
const READ_RETRY_ATTEMPTS = 4;
const READ_RETRY_DELAY_MS = 250;

function addFile(archive, fullPath, entryName, size) {
  if (size > INLINE_READ_MAX_BYTES) {
    archive.file(fullPath, { name: entryName });
    return;
  }
  for (let i = 1; i <= READ_RETRY_ATTEMPTS; i++) {
    try {
      archive.append(fs.readFileSync(fullPath), { name: entryName });
      return;
    } catch (e) {
      if (i === READ_RETRY_ATTEMPTS) {
        console.warn(`[backupManager] skipping locked file "${entryName}" after ${i} attempts: ${e.message}`);
        return;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, READ_RETRY_DELAY_MS);
    }
  }
}

function zipEntries(archive, baseDir, entries) {
  for (const entry of entries) {
    const full = path.join(baseDir, entry);
    if (!fs.existsSync(full)) continue;
    addTree(archive, full, entry);
  }
}

function sha256OfFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (c) => hash.update(c));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

// Streams the zip straight through encryption to disk - never holds the whole world in memory,
// so this has no upper bound on world size (the old buffer-everything approach hit a hard
// ~1GB ceiling in Node's cipher.update() and crashed the whole backend once Chunky pregen grew
// the world past it).
async function writeEncryptedStreamAtomicOnce(finalPath, metaPath, builderFn) {
  const key = getContentKey();
  const tmpPath = finalPath + '.tmp';
  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', () => {});
  builderFn(archive);
  archive.finalize();

  const { plainSize } = await encryptStreamToFile(archive, tmpPath, key);
  await fs.promises.rename(tmpPath, finalPath);

  const [sizeBytes, sha256] = await Promise.all([
    fs.promises.stat(finalPath).then((s) => s.size),
    sha256OfFile(finalPath)
  ]);
  const meta = { sizeBytes, plainSizeBytes: plainSize, sha256, createdAt: Date.now() };
  await fs.promises.writeFile(metaPath, JSON.stringify(meta));
  return meta;
}

// The pre-check in addTree catches most locked files, but a plugin can still grab a lock in the
// split second between that check and archiver actually reading it - a live server never has a
// truly quiescent instant. Retry a couple of times rather than let one unlucky timing fail the
// whole backup outright.
async function writeEncryptedStreamAtomic(finalPath, metaPath, builderFn, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await writeEncryptedStreamAtomicOnce(finalPath, metaPath, builderFn);
    } catch (e) {
      if (i === attempts || !/EBUSY/.test(e.message)) throw e;
      console.warn(`[backupManager] attempt ${i} hit ${e.message}, retrying...`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export async function takeSnapshot() {
  if (!SERVER_DIR || building) return null;
  building = true;
  try {
    try {
      await plugin.post('/api/server/save-all');
    } catch {
      // Server might be offline or unreachable - back up whatever is on disk anyway.
    }
    return await writeEncryptedStreamAtomic(SNAPSHOT_ENC, SNAPSHOT_META, (archive) =>
      zipEntries(archive, SERVER_DIR, SNAPSHOT_ENTRIES)
    );
  } finally {
    building = false;
  }
}

export async function buildFullBundle() {
  if (!SERVER_DIR) throw new Error('MC_SERVER_DIR not configured');
  const names = fs.readdirSync(SERVER_DIR).filter((n) => !FULL_BUNDLE_EXCLUDE.has(n));
  return await writeEncryptedStreamAtomic(FULL_BUNDLE_ENC, FULL_BUNDLE_META, (archive) => zipEntries(archive, SERVER_DIR, names));
}

export function snapshotMeta() {
  return fs.existsSync(SNAPSHOT_META) ? JSON.parse(fs.readFileSync(SNAPSHOT_META, 'utf8')) : null;
}

export function fullBundleMeta() {
  return fs.existsSync(FULL_BUNDLE_META) ? JSON.parse(fs.readFileSync(FULL_BUNDLE_META, 'utf8')) : null;
}

export function snapshotPath() {
  return fs.existsSync(SNAPSHOT_ENC) ? SNAPSHOT_ENC : null;
}

export function fullBundlePath() {
  return fs.existsSync(FULL_BUNDLE_ENC) ? FULL_BUNDLE_ENC : null;
}

export function startRollingSnapshots() {
  if (!SERVER_DIR || timer) return;
  const minutes = Math.max(Number(process.env.BACKUP_INTERVAL_MINUTES) || 1, 1);
  timer = setInterval(() => {
    takeSnapshot().catch((e) => console.error('[backupManager] snapshot failed:', e));
  }, minutes * 60_000);
  console.log(`[backupManager] rolling encrypted world snapshots every ${minutes} min -> ${SNAPSHOT_ENC}`);
}
