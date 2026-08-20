import { Router } from 'express';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { requireSection, hashApiToken } from '../auth.js';
import { db, logAction } from '../db.js';
import * as hosting from '../hosting.js';
import * as backups from '../backupManager.js';
import * as agent from '../hostAgent.js';

const router = Router();
router.use(requireSection('hosting'));

// One-time-per-account enrollment, driven entirely by the Electron app's "Стать резервным
// хостом" button - no .env editing by hand. Alongside the holder secret (decrypts backups),
// this also mints a standing nvp_ API token so the friend's machine authenticates with a
// static bearer token instead of storing their raw password. Both are returned ONCE; the
// Electron main process writes them straight into that machine's local panel.env and never
// shows them in the UI. Re-enrolling replaces both (old ones stop working).
router.post('/enroll', (req, res) => {
  const label = String(req.body?.label || req.user.username);
  const holderSecret = hosting.enroll(req.user.id, label);

  db.prepare('DELETE FROM api_tokens WHERE user_id = ? AND label = ?').run(req.user.id, 'hosting-agent');
  const apiToken = 'nvp_' + crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO api_tokens (user_id, label, token_hash) VALUES (?, ?, ?)').run(req.user.id, 'hosting-agent', hashApiToken(apiToken));

  // The friend shouldn't have to separately click "собрать бандл" first - if nobody's built
  // one yet, kick it off now in the background so it's ready by the time their agent asks.
  if (!backups.fullBundleMeta()) {
    backups.buildFullBundle().catch((e) => console.error('[hosting] background full-bundle build failed:', e.message));
  }

  logAction(req.user.username, 'hosting-enroll', { label });
  res.json({ holderSecret, apiToken });
});

router.get('/wrapped-key', (req, res) => {
  const row = hosting.getWrappedKey(req.user.id);
  if (!row) return res.status(404).json({ error: 'not-enrolled' });
  res.json({ label: row.label, wrappedKey: row.wrapped_key, iv: row.iv, authTag: row.auth_tag });
});

router.get('/snapshot/meta', (req, res) => res.json(backups.snapshotMeta() || {}));

router.get('/snapshot', (req, res) => {
  const p = backups.snapshotPath();
  if (!p) return res.status(404).json({ error: 'no-snapshot-yet' });
  logAction(req.user.username, 'hosting-download-snapshot', {});
  res.sendFile(p);
});

router.get('/full-bundle/meta', (req, res) => res.json(backups.fullBundleMeta() || {}));

router.post('/full-bundle/build', async (req, res) => {
  try {
    const meta = await backups.buildFullBundle();
    logAction(req.user.username, 'hosting-build-full-bundle', {});
    res.json(meta);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/full-bundle', (req, res) => {
  const p = backups.fullBundlePath();
  if (!p) return res.status(404).json({ error: 'no-bundle-yet' });
  logAction(req.user.username, 'hosting-download-full-bundle', {});
  res.sendFile(p);
});

router.get('/agent-status', (req, res) => res.json(agent.agentStatus()));

// The one and only button that actually starts a server on this machine from a failover copy -
// always a deliberate human click here, never automatic.
router.post('/agent-activate', async (req, res) => {
  try {
    const result = await agent.activateLocally();
    logAction(req.user.username, 'hosting-activate-failover', {});
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Admin: manage who else is allowed to host a failover copy.
router.get('/keys', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'admin-only' });
  res.json(hosting.listHostingKeys());
});

router.delete('/keys/:id', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'admin-only' });
  hosting.revokeHostingKey(Number(req.params.id));
  logAction(req.user.username, 'hosting-revoke-key', { id: req.params.id });
  res.status(204).end();
});

export default router;
