import { Router } from 'express';
import { requireSection } from '../auth.js';
import { logAction } from '../db.js';
import { plugin, PluginError } from '../pluginClient.js';
import * as proc from '../serverProcess.js';

const router = Router();
router.use(requireSection('server'));

async function isOnline() {
  try {
    await plugin.get('/api/health');
    return true;
  } catch {
    return false;
  }
}

router.get('/status', async (req, res) => {
  const online = await isOnline();
  res.json({ online, ...proc.statusInfo() });
});

router.post('/start', async (req, res) => {
  if (await isOnline()) return res.status(400).json({ error: 'already-online' });
  const result = proc.start();
  if (!result.ok) return res.status(400).json(result);
  logAction(req.user.username, 'server-start', {});
  res.json(result);
});

router.post('/stop', async (req, res) => {
  try {
    await plugin.post('/api/server/stop');
    logAction(req.user.username, 'server-stop', {});
    return res.json({ ok: true });
  } catch (e) {
    if (proc.isManaged()) {
      proc.writeStdin('stop');
      logAction(req.user.username, 'server-stop', { forced: true });
      return res.json({ ok: true, forced: true });
    }
    const status = e instanceof PluginError ? e.status : 502;
    return res.status(status).json({ error: 'plugin-unreachable' });
  }
});

router.post('/restart', async (req, res) => {
  if (!(await isOnline())) return res.status(400).json({ error: 'not-online' });
  try {
    await plugin.post('/api/server/stop');
  } catch {
    /* fall through - we still poll below */
  }
  logAction(req.user.username, 'server-restart', {});
  res.json({ ok: true, note: 'stopping-then-auto-relaunch' });

  // The plugin now warns players 10s before actually shutting down, and the JVM can keep
  // flushing/exiting for a few more seconds after that - so we can't just fire proc.start()
  // once on the first "offline" reading. Keep retrying until it actually succeeds, tolerating
  // the "already-managed" race where the old process hasn't emitted 'exit' yet.
  const poll = setInterval(async () => {
    if (proc.isManaged()) return;
    if (await isOnline()) return;
    const result = proc.start();
    if (result.ok || result.error !== 'already-managed') {
      clearInterval(poll);
      if (!result.ok) console.error('[server] auto-relaunch after restart failed:', result.error);
    }
  }, 2000);
  setTimeout(() => clearInterval(poll), 180000);
});

export default router;
