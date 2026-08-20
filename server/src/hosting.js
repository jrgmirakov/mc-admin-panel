import crypto from 'node:crypto';
import fs from 'node:fs';
import { db } from './db.js';

// Envelope encryption: every backup snapshot is encrypted with one random "content key" that
// never leaves this machine unencrypted. Each authorized friend gets their own "holder secret"
// (shown to them exactly once, at enroll time) which only wraps/unwraps that content key - it
// never touches the snapshot data directly. Revoking a friend = delete their wrapped-key row;
// they can no longer unwrap anything NEW (whatever they already cached locally stays theirs,
// same as any other DRM - we told the user up front this can't be made truly unbreakable).

function getOrCreateContentKey() {
  const row = db.prepare('SELECT content_key_hex FROM hosting_vault WHERE id = 1').get();
  if (row) return Buffer.from(row.content_key_hex, 'hex');
  const key = crypto.randomBytes(32);
  db.prepare('INSERT INTO hosting_vault (id, content_key_hex) VALUES (1, ?)').run(key.toString('hex'));
  return key;
}

function deriveKey(secretHex) {
  return crypto.scryptSync(secretHex, 'nova-panel-hosting', 32);
}

export function encryptBuffer(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, enc]); // iv(12) + tag(16) + ciphertext
}

export function decryptBuffer(blob, key) {
  const iv = blob.subarray(0, 12);
  const authTag = blob.subarray(12, 28);
  const enc = blob.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export function encryptWithContentKey(plainBuffer) {
  return encryptBuffer(plainBuffer, getOrCreateContentKey());
}

export function decryptWithContentKey(blob) {
  return decryptBuffer(blob, getOrCreateContentKey());
}

export function getContentKey() {
  return getOrCreateContentKey();
}

// Node's cipher.update() throws RangeError ("data is too long") once a single call gets a
// buffer beyond roughly 1GB - fine for the tiny wrapped-key blobs above, but a whole-world zip
// blows way past that. These stream instead: constant memory regardless of world size, format
// is [iv 12][ciphertext...][tag 16] (tag has to go last - GCM only knows it once everything has
// been fed through).
export function encryptStreamToFile(readable, destPath, key) {
  return new Promise((resolve, reject) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const out = fs.createWriteStream(destPath);
    let plainSize = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    out.on('error', fail);
    cipher.on('error', fail);
    readable.on('error', fail);

    // Everything below must run synchronously in this tick, before readable/cipher get a
    // chance to start flowing - attaching a 'data' listener or awaiting anything here first
    // would drop bytes emitted before the pipe chain is wired up.
    out.write(iv);
    readable.pipe(cipher);
    cipher.on('data', (chunk) => {
      plainSize += chunk.length;
    });
    cipher.pipe(out, { end: false });

    cipher.on('end', () => {
      const authTag = cipher.getAuthTag();
      out.end(authTag, () => {
        if (settled) return;
        settled = true;
        resolve({ plainSize });
      });
    });
  });
}

export function decryptFileToStream(srcPath, writable, key) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(srcPath).size;
    const ivBuf = Buffer.alloc(12);
    const ivFd = fs.openSync(srcPath, 'r');
    fs.readSync(ivFd, ivBuf, 0, 12, 0);
    const tagBuf = Buffer.alloc(16);
    fs.readSync(ivFd, tagBuf, 0, 16, size - 16);
    fs.closeSync(ivFd);

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, ivBuf);
    decipher.setAuthTag(tagBuf);

    const cipherStream = fs.createReadStream(srcPath, { start: 12, end: size - 16 - 1 });
    writable.on('error', reject);
    decipher.on('error', reject);
    cipherStream.on('error', reject);
    decipher.on('end', resolve);
    cipherStream.pipe(decipher).pipe(writable);
  });
}

/** Creates (or replaces) this user's hosting enrollment. Returns the holder secret ONCE - callers must not persist it server-side. */
export function enroll(userId, label) {
  const holderSecret = crypto.randomBytes(32).toString('hex');
  const contentKey = getOrCreateContentKey();
  const wrappedBlob = encryptBuffer(contentKey, deriveKey(holderSecret));
  const iv = wrappedBlob.subarray(0, 12).toString('base64');
  const authTag = wrappedBlob.subarray(12, 28).toString('base64');
  const wrapped = wrappedBlob.subarray(28).toString('base64');

  db.prepare(
    `INSERT INTO hosting_keys (user_id, label, wrapped_key, iv, auth_tag)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET label = excluded.label, wrapped_key = excluded.wrapped_key,
       iv = excluded.iv, auth_tag = excluded.auth_tag, created_at = strftime('%s','now')`
  ).run(userId, label, wrapped, iv, authTag);

  return holderSecret;
}

export function getWrappedKey(userId) {
  return db.prepare('SELECT label, wrapped_key, iv, auth_tag, created_at FROM hosting_keys WHERE user_id = ?').get(userId);
}

export function listHostingKeys() {
  return db
    .prepare(
      `SELECT hk.id, hk.label, hk.created_at, u.username
       FROM hosting_keys hk JOIN users u ON u.id = hk.user_id
       ORDER BY hk.created_at DESC`
    )
    .all();
}

export function revokeHostingKey(id) {
  db.prepare('DELETE FROM hosting_keys WHERE id = ?').run(id);
}
