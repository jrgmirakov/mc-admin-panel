import { Router } from 'express';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireCapability } from '../auth.js';
import { getSetting, setSetting, logAction, db } from '../db.js';
import * as proc from '../serverProcess.js';
import { plugin } from '../pluginClient.js';

const router = Router();

// --- Code execution: runs on THIS machine (the panel owner's PC), not inside the Minecraft
// JVM. Equivalent in risk to the shell access this app's owner already has to their own
// computer - gated behind its own capability so it's never bundled into a broad "server" grant.
const RUNNERS = {
  python: { cmd: 'python', ext: '.py', args: (f) => [f] },
  javascript: { cmd: 'node', ext: '.js', args: (f) => [f] },
  java: { cmd: null, ext: '.java', args: null } // handled specially: compile then run
};
const EXEC_TIMEOUT_MS = 15_000;
const MAX_OUTPUT = 100_000;

function runProcess(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { ...opts, windowsHide: true });
    let out = '';
    let err = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill();
    }, EXEC_TIMEOUT_MS);

    child.stdout.on('data', (d) => {
      if (out.length < MAX_OUTPUT) out += d.toString();
    });
    child.stderr.on('data', (d) => {
      if (err.length < MAX_OUTPUT) err += d.toString();
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, stdout: out, stderr: err + '\n' + e.message, timedOut: false });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && !killed, stdout: out, stderr: err, code, timedOut: killed });
    });
  });
}

router.post('/exec', requireCapability('code-exec'), async (req, res) => {
  const { language, code } = req.body || {};
  if (!RUNNERS[language]) return res.status(400).json({ error: 'unsupported-language' });
  if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'empty-code' });

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-exec-'));
  logAction(req.user.username, 'code-exec', { language, codeLength: code.length });

  try {
    let result;
    if (language === 'java') {
      const className = 'Main';
      const file = path.join(workDir, `${className}.java`);
      fs.writeFileSync(file, code);
      const compile = await runProcess('javac', [file], { cwd: workDir });
      if (!compile.ok) {
        result = { ok: false, stdout: compile.stdout, stderr: compile.stderr, stage: 'compile' };
      } else {
        result = await runProcess('java', [className], { cwd: workDir });
        result.stage = 'run';
      }
    } else {
      const runner = RUNNERS[language];
      const file = path.join(workDir, `script${runner.ext}`);
      fs.writeFileSync(file, code);
      result = await runProcess(runner.cmd, runner.args(file), { cwd: workDir });
    }
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'exec-failed', detail: e.message });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

// --- Port overview: what's actually listening locally, mapped to what each one is for.
router.get('/ports', requireCapability('ports'), async (req, res) => {
  const known = [
    { port: Number(process.env.PORT) || 4000, label: 'Панель (API/веб)' },
    { port: 8081, label: 'Мост плагина (AdminPanelBridge)' },
    { port: 24454, label: 'Simple Voice Chat (UDP)' }
  ];
  try {
    const stats = await plugin.get('/api/stats').catch(() => null);
    const propsPort = stats ? null : null;
    known.push({ port: 25565, label: 'Minecraft-сервер (обычно)' });
  } catch {
    // best-effort only
  }
  res.json({ ports: known });
});

// --- Basic DDoS protection: connection-rate limiting is handled plugin-side (join spam etc);
// this just exposes the on/off + threshold config, persisted in panel_settings.
router.get('/ddos-config', requireCapability('ddos-tools'), (req, res) => {
  res.json(getSetting('ddos_protection', { enabled: false, maxJoinsPerIpPerMinute: 6, maxPacketsPerSecond: 200 }));
});

router.post('/ddos-config', requireCapability('ddos-tools'), async (req, res) => {
  const cfg = {
    enabled: !!req.body?.enabled,
    maxJoinsPerIpPerMinute: Number(req.body?.maxJoinsPerIpPerMinute) || 6,
    maxPacketsPerSecond: Number(req.body?.maxPacketsPerSecond) || 200
  };
  setSetting('ddos_protection', cfg);
  logAction(req.user.username, 'ddos-config', cfg);
  try {
    await plugin.post('/api/ddos/config', cfg);
  } catch {
    // Plugin might be offline - config is saved and will apply once it reconnects/reads on boot.
  }
  res.json(cfg);
});

// --- Scheduler: simple stored task list, executed by a tick loop started from index.js.
db.exec(`
  CREATE TABLE IF NOT EXISTS scheduled_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    interval_minutes INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_run_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );
`);

router.get('/scheduler', requireCapability('scheduler'), (req, res) => {
  res.json(db.prepare('SELECT * FROM scheduled_tasks ORDER BY id DESC').all());
});

router.post('/scheduler', requireCapability('scheduler'), (req, res) => {
  const { name, kind, payload, intervalMinutes } = req.body || {};
  if (!name || !['restart-server', 'run-command', 'broadcast'].includes(kind) || !intervalMinutes) {
    return res.status(400).json({ error: 'missing-fields' });
  }
  const info = db
    .prepare('INSERT INTO scheduled_tasks (name, kind, payload, interval_minutes) VALUES (?, ?, ?, ?)')
    .run(name, kind, JSON.stringify(payload || {}), Math.max(Number(intervalMinutes), 1));
  logAction(req.user.username, 'create-scheduled-task', { name, kind, intervalMinutes });
  res.status(201).json(db.prepare('SELECT * FROM scheduled_tasks WHERE id = ?').get(Number(info.lastInsertRowid)));
});

router.patch('/scheduler/:id', requireCapability('scheduler'), (req, res) => {
  const id = Number(req.params.id);
  if (typeof req.body?.enabled === 'boolean') {
    db.prepare('UPDATE scheduled_tasks SET enabled = ? WHERE id = ?').run(req.body.enabled ? 1 : 0, id);
  }
  res.json(db.prepare('SELECT * FROM scheduled_tasks WHERE id = ?').get(id));
});

router.delete('/scheduler/:id', requireCapability('scheduler'), (req, res) => {
  db.prepare('DELETE FROM scheduled_tasks WHERE id = ?').run(Number(req.params.id));
  logAction(req.user.username, 'delete-scheduled-task', { id: req.params.id });
  res.status(204).end();
});

// --- Notifications + auto-restart, both off by default.
router.get('/notifications', requireCapability('scheduler'), (req, res) => {
  res.json(
    getSetting('notifications', {
      enabled: false,
      discordWebhookUrl: '',
      onCrash: true,
      onDangerousAction: true
    })
  );
});

router.post('/notifications', requireCapability('scheduler'), (req, res) => {
  const cfg = {
    enabled: !!req.body?.enabled,
    discordWebhookUrl: String(req.body?.discordWebhookUrl || ''),
    onCrash: !!req.body?.onCrash,
    onDangerousAction: !!req.body?.onDangerousAction
  };
  setSetting('notifications', cfg);
  logAction(req.user.username, 'notifications-config', { enabled: cfg.enabled });
  res.json(cfg);
});

router.get('/auto-restart', requireCapability('scheduler'), (req, res) => {
  res.json(getSetting('auto_restart', { enabled: false, everyHours: 5 }));
});

router.post('/auto-restart', requireCapability('scheduler'), (req, res) => {
  const cfg = { enabled: !!req.body?.enabled, everyHours: Math.max(Number(req.body?.everyHours) || 5, 1) };
  setSetting('auto_restart', cfg);
  logAction(req.user.username, 'auto-restart-config', cfg);
  res.json(cfg);
});

export default router;
