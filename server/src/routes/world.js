import { Router } from 'express';
import { plugin, PluginError } from '../pluginClient.js';
import { requireSection, requireAdmin } from '../auth.js';
import { logAction } from '../db.js';

const router = Router();
router.use(requireSection('world'));

async function forward(req, res, method, path, actionLabel) {
  try {
    const result = method === 'GET' ? await plugin.get(path) : await plugin.post(path, req.body);
    if (actionLabel) logAction(req.user.username, actionLabel, { path, body: req.body });
    res.json(result);
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
}

router.get('/', (req, res) => forward(req, res, 'GET', '/api/worlds'));
router.get('/:name/gamerules', (req, res) => forward(req, res, 'GET', `/api/worlds/${encodeURIComponent(req.params.name)}/gamerules`));
router.post('/:name/gamerule', (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/gamerule`, 'set-gamerule'));
router.post('/:name/time', (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/time`, 'set-time'));
router.post('/:name/weather', (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/weather`, 'set-weather'));
router.post('/:name/difficulty', (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/difficulty`, 'set-difficulty'));
router.post('/:name/pvp', (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/pvp`, 'set-pvp'));
router.post('/:name/clear-region', requireAdmin, (req, res) =>
  forward(req, res, 'POST', `/api/worlds/${encodeURIComponent(req.params.name)}/clear-region`, 'clear-region'));

export default router;
