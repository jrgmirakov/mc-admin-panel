import { Router } from 'express';
import { plugin, PluginError } from '../pluginClient.js';
import { requireSection } from '../auth.js';
import { logAction } from '../db.js';

const router = Router();
router.use(requireSection('plugins'));

router.get('/', async (req, res) => {
  try {
    res.json(await plugin.get('/api/plugins'));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.post('/:name/toggle', async (req, res) => {
  try {
    logAction(req.user.username, 'toggle-plugin', { name: req.params.name, body: req.body });
    res.json(await plugin.post(`/api/plugins/${encodeURIComponent(req.params.name)}/toggle`, req.body));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

// Jars sitting in plugins/ that the running JVM hasn't loaded yet - typically just downloaded
// from the marketplace. Lets the panel offer "load now" instead of forcing a full restart.
router.get('/on-disk', async (req, res) => {
  try {
    res.json(await plugin.get('/api/plugins/on-disk'));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.post('/load', async (req, res) => {
  try {
    logAction(req.user.username, 'load-plugin', req.body);
    res.json(await plugin.post('/api/plugins/load', req.body));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.get('/:name/config-files', async (req, res) => {
  try {
    res.json(await plugin.get(`/api/plugins/${encodeURIComponent(req.params.name)}/config-files`));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.get('/:name/config-file', async (req, res) => {
  try {
    const path = encodeURIComponent(req.query.path || '');
    res.json(await plugin.get(`/api/plugins/${encodeURIComponent(req.params.name)}/config-file?path=${path}`));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.post('/:name/config-file', async (req, res) => {
  try {
    logAction(req.user.username, 'edit-plugin-config', { name: req.params.name, path: req.body?.path });
    res.json(await plugin.post(`/api/plugins/${encodeURIComponent(req.params.name)}/config-file`, req.body));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

router.post('/:name/reload', async (req, res) => {
  try {
    logAction(req.user.username, 'reload-plugin', { name: req.params.name });
    res.json(await plugin.post(`/api/plugins/${encodeURIComponent(req.params.name)}/reload`, {}));
  } catch (e) {
    res.status(e instanceof PluginError ? e.status : 502).json({ error: 'plugin-error', detail: e.message });
  }
});

export default router;
