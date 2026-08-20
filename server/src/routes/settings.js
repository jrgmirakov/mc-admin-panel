import { Router } from 'express';
import { requireSection, requireCapability, requireAdmin } from '../auth.js';
import { logAction, getSetting, setSetting } from '../db.js';
import { plugin, PluginError } from '../pluginClient.js';
import { getMemorySettings, isManaged } from '../serverProcess.js';

const router = Router();
const settings = requireSection('settings');

async function forward(req, res, method, path, actionLabel) {
  try {
    const result = method === 'GET' ? await plugin.get(path) : await plugin.post(path, req.body);
    if (actionLabel) logAction(req.user.username, actionLabel, { path, body: req.body });
    res.json(result);
  } catch (e) {
    const status = e instanceof PluginError ? e.status : 502;
    res.status(status).json({ error: 'plugin-error', detail: e.message });
  }
}

router.get('/', settings, (req, res) => forward(req, res, 'GET', '/api/settings'));
router.post('/health-display', settings, (req, res) =>
  forward(req, res, 'POST', '/api/settings/health-display', 'toggle-health-display'));
router.get('/server-properties', settings, (req, res) => forward(req, res, 'GET', '/api/settings/server-properties'));
router.post('/server-properties', settings, (req, res) =>
  forward(req, res, 'POST', '/api/settings/server-properties', 'update-server-properties'));
router.post('/broadcast', requireSection('players'), (req, res) =>
  forward(req, res, 'POST', '/api/settings/broadcast', 'broadcast-message'));

router.get('/ai-moderation', requireCapability('ai-moderation'), (req, res) =>
  forward(req, res, 'GET', '/api/settings/ai-moderation'));
router.post('/ai-moderation', requireCapability('ai-moderation'), (req, res) =>
  forward(req, res, 'POST', '/api/settings/ai-moderation', 'ai-moderation-config'));

// Only the owner/admins should be able to lock everyone else out of the server, so this is
// gated by role rather than a delegable capability.
router.get('/maintenance', requireAdmin, (req, res) => forward(req, res, 'GET', '/api/settings/maintenance'));
router.post('/maintenance', requireAdmin, (req, res) =>
  forward(req, res, 'POST', '/api/settings/maintenance', 'toggle-maintenance'));

router.get('/xray-watch', settings, (req, res) => forward(req, res, 'GET', '/api/settings/xray-watch'));
router.post('/xray-watch', requireAdmin, (req, res) =>
  forward(req, res, 'POST', '/api/settings/xray-watch', 'xray-watch-config'));

router.get('/telegram', requireAdmin, (req, res) => forward(req, res, 'GET', '/api/settings/telegram'));
router.post('/telegram', requireAdmin, (req, res) =>
  forward(req, res, 'POST', '/api/settings/telegram', 'telegram-config'));

router.get('/dupe-watch', settings, (req, res) => forward(req, res, 'GET', '/api/settings/dupe-watch'));
router.post('/dupe-watch', requireAdmin, (req, res) =>
  forward(req, res, 'POST', '/api/settings/dupe-watch', 'dupe-watch-config'));
router.post('/dupe-watch/unfreeze', requireAdmin, (req, res) =>
  forward(req, res, 'POST', '/api/dupe-watch/unfreeze', 'dupe-watch-unfreeze'));

// These two are Node-native (not proxied to the plugin) because they need to work AFTER a crash,
// when the plugin/JVM that just died obviously can't answer anything.
router.get('/ai-log-analysis', requireAdmin, (req, res) => {
  const cfg = getSetting('ai_log_analysis', { enabled: false, groqApiKey: '' });
  res.json({ enabled: cfg.enabled, hasApiKey: !!cfg.groqApiKey });
});
router.post('/ai-log-analysis', requireAdmin, (req, res) => {
  const existing = getSetting('ai_log_analysis', { enabled: false, groqApiKey: '' });
  const enabled = !!req.body?.enabled;
  const groqApiKey = typeof req.body?.groqApiKey === 'string' && req.body.groqApiKey.trim()
    ? req.body.groqApiKey.trim()
    : existing.groqApiKey;
  setSetting('ai_log_analysis', { enabled, groqApiKey });
  logAction(req.user.username, 'ai-log-analysis-config', { enabled });
  res.json({ ok: true });
});
router.get('/last-crash-diagnosis', settings, (req, res) => {
  res.json(getSetting('last_crash_diagnosis', null));
});

// Same bot as the alert-only Telegram card, but this is the "act on incoming messages" half -
// Node-native since Node is what actually owns server start/stop/restart.
router.get('/telegram-control', requireAdmin, (req, res) => {
  const cfg = getSetting('telegram_control', { enabled: false, botToken: '', ownerChatId: '' });
  res.json({ enabled: cfg.enabled, hasBotToken: !!cfg.botToken, ownerChatId: cfg.ownerChatId });
});
router.post('/telegram-control', requireAdmin, (req, res) => {
  const existing = getSetting('telegram_control', { enabled: false, botToken: '', ownerChatId: '' });
  const enabled = !!req.body?.enabled;
  const botToken = typeof req.body?.botToken === 'string' && req.body.botToken.trim()
    ? req.body.botToken.trim()
    : existing.botToken;
  const ownerChatId = typeof req.body?.ownerChatId === 'string' ? req.body.ownerChatId.trim() : existing.ownerChatId;
  setSetting('telegram_control', { enabled, botToken, ownerChatId });
  logAction(req.user.username, 'telegram-control-config', { enabled, ownerChatId });
  res.json({ ok: true });
});

// The address this panel tells people (friends, update feed) to use - separate from any one
// install's local "Адрес панели" field on the login screen, this is the owner's canonical
// "here's how to reach me" value, shown/copyable from the Hosting page.
router.get('/panel-address', (req, res) => {
  res.json({ url: getSetting('panel_public_url', '') });
});
router.post('/panel-address', requireAdmin, (req, res) => {
  const url = String(req.body?.url || '').trim();
  setSetting('panel_public_url', url);
  logAction(req.user.username, 'set-panel-address', { url });
  res.json({ url });
});

// RAM allocated to the Minecraft JVM (-Xms/-Xmx). Only takes effect the next time the server
// process is (re)started by the panel - the JVM can't have its heap resized while it's running.
router.get('/server-memory', settings, (req, res) => {
  res.json({ ...getMemorySettings(), appliesOnNextStart: isManaged() });
});
router.post('/server-memory', requireAdmin, (req, res) => {
  const minGb = Math.round(Number(req.body?.minGb));
  const maxGb = Math.round(Number(req.body?.maxGb));
  if (!Number.isFinite(minGb) || !Number.isFinite(maxGb) || minGb < 1 || maxGb < 1 || maxGb > 64) {
    return res.status(400).json({ error: 'invalid-memory-values' });
  }
  if (minGb > maxGb) {
    return res.status(400).json({ error: 'min-exceeds-max' });
  }
  setSetting('server_memory', { minGb, maxGb });
  logAction(req.user.username, 'set-server-memory', { minGb, maxGb });
  res.json({ minGb, maxGb, appliesOnNextStart: true });
});

export default router;
