import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { requireCapability } from '../auth.js';
import { logAction } from '../db.js';

const router = Router();
router.use(requireCapability('file-manager'));

function rootDir() {
  return process.env.MC_SERVER_DIR || '';
}

// Every path from the client is resolved against the server root and re-checked to still be
// inside it - blocks "../../whatever" from ever escaping the sandboxed directory regardless of
// how creatively it's encoded, since path.resolve normalizes before the containment check runs.
function safeResolve(relPath) {
  const root = rootDir();
  if (!root) return null;
  const resolved = path.resolve(root, '.' + path.sep + (relPath || ''));
  const normalizedRoot = path.resolve(root) + path.sep;
  if (resolved !== path.resolve(root) && !resolved.startsWith(normalizedRoot)) return null;
  return resolved;
}

router.get('/list', (req, res) => {
  if (!rootDir()) return res.status(400).json({ error: 'MC_SERVER_DIR-not-configured' });
  const target = safeResolve(req.query.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  try {
    const entries = fs.readdirSync(target, { withFileTypes: true }).map((e) => {
      const full = path.join(target, e.name);
      let size = 0;
      try {
        size = e.isFile() ? fs.statSync(full).size : 0;
      } catch {
        // race with something else touching the file - just show 0
      }
      return { name: e.name, isDir: e.isDirectory(), size };
    });
    entries.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    res.json({ path: req.query.path || '', entries });
  } catch (e) {
    res.status(404).json({ error: 'not-found', detail: e.message });
  }
});

const MAX_EDITABLE_SIZE = 2 * 1024 * 1024; // 2MB - a text editor in a browser tab isn't the place for huge files

router.get('/read', (req, res) => {
  const target = safeResolve(req.query.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  try {
    const stat = fs.statSync(target);
    if (stat.size > MAX_EDITABLE_SIZE) return res.status(413).json({ error: 'file-too-large-to-edit' });
    res.json({ content: fs.readFileSync(target, 'utf8') });
  } catch (e) {
    res.status(404).json({ error: 'not-found', detail: e.message });
  }
});

router.get('/download', (req, res) => {
  const target = safeResolve(req.query.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  if (!fs.existsSync(target)) return res.status(404).json({ error: 'not-found' });
  logAction(req.user.username, 'file-download', { path: req.query.path });
  res.download(target);
});

router.post('/write', (req, res) => {
  const target = safeResolve(req.body?.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  const content = req.body?.content ?? '';
  if (Buffer.byteLength(content, 'utf8') > MAX_EDITABLE_SIZE) return res.status(413).json({ error: 'too-large' });
  fs.writeFileSync(target, content, 'utf8');
  logAction(req.user.username, 'file-write', { path: req.body.path });
  res.json({ ok: true });
});

// Base64-in-JSON upload rather than multipart - avoids pulling in a multipart-parsing dependency
// just for this. Fine for config files and plugin jars; not meant for huge binaries (server.js's
// JSON body limit caps this - see index.js).
router.post('/upload', (req, res) => {
  const target = safeResolve(req.body?.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  const base64 = req.body?.contentBase64;
  if (typeof base64 !== 'string') return res.status(400).json({ error: 'missing-content' });
  fs.writeFileSync(target, Buffer.from(base64, 'base64'));
  logAction(req.user.username, 'file-upload', { path: req.body.path });
  res.json({ ok: true });
});

router.post('/mkdir', (req, res) => {
  const target = safeResolve(req.body?.path || '');
  if (!target) return res.status(400).json({ error: 'invalid-path' });
  fs.mkdirSync(target, { recursive: true });
  logAction(req.user.username, 'file-mkdir', { path: req.body.path });
  res.json({ ok: true });
});

router.delete('/', (req, res) => {
  const target = safeResolve(req.query.path || '');
  if (!target || target === path.resolve(rootDir())) return res.status(400).json({ error: 'invalid-path' });
  fs.rmSync(target, { recursive: true, force: true });
  logAction(req.user.username, 'file-delete', { path: req.query.path });
  res.status(204).end();
});

router.post('/rename', (req, res) => {
  const from = safeResolve(req.body?.from || '');
  const to = safeResolve(req.body?.to || '');
  if (!from || !to) return res.status(400).json({ error: 'invalid-path' });
  fs.renameSync(from, to);
  logAction(req.user.username, 'file-rename', { from: req.body.from, to: req.body.to });
  res.json({ ok: true });
});

export default router;
