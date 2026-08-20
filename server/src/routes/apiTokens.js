import { Router } from 'express';
import crypto from 'node:crypto';
import { db, logAction } from '../db.js';
import { requireCapability, hashApiToken } from '../auth.js';

const router = Router();
router.use(requireCapability('api-tokens'));

router.get('/', (req, res) => {
  const rows = db
    .prepare('SELECT id, label, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json(rows);
});

router.post('/', (req, res) => {
  const label = String(req.body?.label || 'CLI').slice(0, 60);
  const token = 'nvp_' + crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO api_tokens (user_id, label, token_hash) VALUES (?, ?, ?)').run(req.user.id, label, hashApiToken(token));
  logAction(req.user.username, 'create-api-token', { label });
  res.status(201).json({ token, label });
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  logAction(req.user.username, 'revoke-api-token', { id: req.params.id });
  res.status(204).end();
});

export default router;
