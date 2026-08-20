import { Router } from 'express';
import { plugin, PluginError } from '../pluginClient.js';
import { requireSection, requireCapability } from '../auth.js';
import { logAction, getOnlineHeatmap } from '../db.js';

const router = Router();

async function forward(req, res, method, buildPath, actionLabel) {
  try {
    const result = method === 'GET' ? await plugin.get(buildPath) : await plugin.post(buildPath, req.body);
    if (actionLabel) logAction(req.user.username, actionLabel, { path: buildPath, body: req.body });
    res.json(result);
  } catch (e) {
    const status = e instanceof PluginError ? e.status : 502;
    res.status(status).json({ error: 'plugin-error', detail: e.message });
  }
}

const players = requireSection('players');
const economy = requireSection('economy');
const permissions = requireSection('permissions');

router.get('/lists', players, (req, res) => forward(req, res, 'GET', '/api/players/lists'));
router.get('/online', players, (req, res) => forward(req, res, 'GET', '/api/players/online'));
router.get('/positions', requireCapability('live-map'), (req, res) => forward(req, res, 'GET', '/api/players/positions'));
router.get('/online-heatmap', requireCapability('live-map'), (req, res) => {
  res.json(getOnlineHeatmap());
});
router.get('/activity-heatmap', requireCapability('live-map'), (req, res) => {
  const type = ['death', 'build', 'tnt'].includes(req.query.type) ? req.query.type : 'death';
  const dimension = req.query.dimension || 'world';
  forward(req, res, 'GET', `/api/heatmap?type=${type}&dimension=${encodeURIComponent(dimension)}`);
});
router.get('/:name', players, (req, res) => forward(req, res, 'GET', `/api/players/${encodeURIComponent(req.params.name)}`));

router.post('/:name/kick', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/kick`, 'kick-player'));
router.post('/:name/ban', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/ban`, 'ban-player'));
router.post('/:name/unban', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/unban`, 'unban-player'));
router.post('/:name/whitelist', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/whitelist`, 'whitelist-player'));
router.post('/:name/op', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/op`, 'op-player'));
router.post('/:name/teleport', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/teleport`, 'teleport-player'));
router.post('/:name/gamemode', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/gamemode`, 'set-gamemode'));
router.post('/:name/heal', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/heal`, 'heal-player'));
router.post('/:name/mute', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/mute`, 'mute-player'));

router.get('/:name/inventory', players, (req, res) =>
  forward(req, res, 'GET', `/api/players/${encodeURIComponent(req.params.name)}/inventory`));
router.post('/:name/inventory/give', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/inventory/give`, 'give-item'));
router.post('/:name/inventory/clear', players, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/inventory/clear`, 'clear-inventory'));

router.get('/:name/balance', economy, (req, res) =>
  forward(req, res, 'GET', `/api/players/${encodeURIComponent(req.params.name)}/balance`));
router.post('/:name/balance', economy, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/balance`, 'set-balance'));

router.get('/:name/groups', permissions, (req, res) =>
  forward(req, res, 'GET', `/api/players/${encodeURIComponent(req.params.name)}/groups`));
router.post('/:name/groups', permissions, (req, res) =>
  forward(req, res, 'POST', `/api/players/${encodeURIComponent(req.params.name)}/groups`, 'change-group'));

export default router;
