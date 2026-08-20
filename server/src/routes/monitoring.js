import { Router } from 'express';
import { plugin, PluginError } from '../pluginClient.js';
import { requireSection } from '../auth.js';
import { logAction, getAuditLog } from '../db.js';

const router = Router();
router.use(requireSection('monitoring'));

router.get('/audit-log', (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'audit-log-admin-only' });
  res.json(getAuditLog(req.query.limit));
});

router.get('/stats', async (req, res) => {
  try {
    res.json(await plugin.get('/api/stats'));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.get('/console/history', async (req, res) => {
  try {
    res.json(await plugin.get('/api/console/history'));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.post('/console/dispatch', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'console-admin-only' });
  try {
    logAction(req.user.username, 'console-dispatch', req.body?.command);
    res.json(await plugin.post('/api/console/dispatch', req.body));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

export default router;
