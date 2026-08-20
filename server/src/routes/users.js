import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, ALL_SECTIONS, ALL_CAPABILITIES, logAction } from '../db.js';
import { requireAdmin } from '../auth.js';
import { plugin } from '../pluginClient.js';

const router = Router();

router.use(requireAdmin);

function serialize(u) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    sections: u.role === 'admin' ? ALL_SECTIONS : JSON.parse(u.sections || '[]'),
    capabilities: u.role === 'admin' ? ALL_CAPABILITIES : JSON.parse(u.capabilities || '[]'),
    linkedMcName: u.linked_mc_name,
    linkedMcUuid: u.linked_mc_uuid,
    createdAt: u.created_at
  };
}

router.get('/', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
  res.json(users.map(serialize));
});

router.post('/', (req, res) => {
  const { username, password, role, sections, capabilities } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'missing-fields' });
  if (!['admin', 'moderator'].includes(role)) return res.status(400).json({ error: 'bad-role' });

  const validSections = Array.isArray(sections) ? sections.filter((s) => ALL_SECTIONS.includes(s)) : [];
  const validCapabilities = Array.isArray(capabilities) ? capabilities.filter((c) => ALL_CAPABILITIES.includes(c)) : [];
  const hash = bcrypt.hashSync(password, 12);
  try {
    const info = db
      .prepare('INSERT INTO users (username, password_hash, role, sections, capabilities) VALUES (?, ?, ?, ?, ?)')
      .run(username, hash, role, JSON.stringify(validSections), JSON.stringify(validCapabilities));
    logAction(req.user.username, 'create-user', { username, role, sections: validSections, capabilities: validCapabilities });
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json(serialize(created));
  } catch (e) {
    res.status(409).json({ error: 'username-taken' });
  }
});

router.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not-found' });

  const { role, sections, capabilities, password } = req.body || {};
  if (role && ['admin', 'moderator'].includes(role)) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }
  if (Array.isArray(sections)) {
    const validSections = sections.filter((s) => ALL_SECTIONS.includes(s));
    db.prepare('UPDATE users SET sections = ? WHERE id = ?').run(JSON.stringify(validSections), id);
  }
  if (Array.isArray(capabilities)) {
    const validCapabilities = capabilities.filter((c) => ALL_CAPABILITIES.includes(c));
    db.prepare('UPDATE users SET capabilities = ? WHERE id = ?').run(JSON.stringify(validCapabilities), id);
  }
  if (password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 12), id);
  }
  logAction(req.user.username, 'update-user', { id, role, sections, passwordChanged: !!password });
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.json(serialize(updated));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'cannot-delete-self' });
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAction(req.user.username, 'delete-user', { id });
  res.status(204).end();
});

// Link a panel account to a Minecraft nickname so /panel in-game generates a one-click login for them.
router.post('/:id/link', async (req, res) => {
  const id = Number(req.params.id);
  const { mcName } = req.body || {};
  if (!mcName) return res.status(400).json({ error: 'missing-mc-name' });

  let info;
  try {
    info = await plugin.get(`/api/players/${encodeURIComponent(mcName)}`);
  } catch {
    return res.status(502).json({ error: 'plugin-unreachable' });
  }
  if (!info?.uuid) return res.status(404).json({ error: 'player-not-found' });

  db.prepare('UPDATE users SET linked_mc_uuid = ?, linked_mc_name = ? WHERE id = ?').run(info.uuid, info.name, id);
  logAction(req.user.username, 'link-mc-account', { id, mcName: info.name, uuid: info.uuid });
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.json(serialize(updated));
});

export default router;
