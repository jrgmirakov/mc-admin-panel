import { db, getSetting, setSetting, recordOnlineSnapshot } from './db.js';
import * as proc from './serverProcess.js';
import { plugin } from './pluginClient.js';

async function sendDiscordNotification(message) {
  const cfg = getSetting('notifications', { enabled: false, discordWebhookUrl: '' });
  if (!cfg.enabled || !cfg.discordWebhookUrl) return;
  try {
    await fetch(cfg.discordWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: message })
    });
  } catch {
    // Best-effort - a failed notification shouldn't cascade into anything else breaking.
  }
}

export function notifyDangerousAction(who, action, detail) {
  const cfg = getSetting('notifications', { enabled: false, onDangerousAction: true });
  if (!cfg.enabled || !cfg.onDangerousAction) return;
  sendDiscordNotification(`⚠️ **${who}** выполнил(а) действие \`${action}\`${detail ? `: ${detail}` : ''}`);
}

export function notifyCrash(detail) {
  const cfg = getSetting('notifications', { enabled: false, onCrash: true });
  if (!cfg.enabled || !cfg.onCrash) return;
  sendDiscordNotification(`🔴 Сервер упал/остановился неожиданно${detail ? `: ${detail}` : ''}`);
}

// Instead of making an admin scroll thousands of log lines after a crash, ask Groq for a plain
// summary of the last ~300 lines. Uses its own API key (separate field from chat moderation's -
// that one lives in the plugin's config and the plugin is the thing that just crashed, so it's
// unreachable at exactly the moment this is needed).
async function diagnoseCrash(exitCode) {
  const cfg = getSetting('ai_log_analysis', { enabled: false, groqApiKey: '' });
  if (!cfg.enabled || !cfg.groqApiKey) return;

  const lines = proc.recentLog();
  if (lines.length === 0) return;
  const tail = lines.slice(-300).join('\n').slice(-12000);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.groqApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        temperature: 0,
        max_tokens: 200,
        messages: [
          {
            role: 'system',
            content: 'You diagnose Minecraft Paper server crash logs. Given the tail of the console output, ' +
              'reply in Russian with 1-3 short sentences: what most likely caused the crash/stop, and a concrete ' +
              'recommendation if there is one. If the log looks like a normal/intentional shutdown, say so plainly.'
          },
          { role: 'user', content: `Exit code: ${exitCode}\n\nLast log lines:\n${tail}` }
        ]
      })
    });
    if (!res.ok) return;
    const data = await res.json();
    const summary = data.choices?.[0]?.message?.content?.trim();
    if (!summary) return;
    setSetting('last_crash_diagnosis', { at: Date.now(), exitCode, summary });
    sendDiscordNotification(`🩺 Диагностика ИИ: ${summary}`);
  } catch {
    // best-effort - a failed diagnosis call shouldn't block the rest of the crash handling
  }
}

async function runScheduledTasks() {
  const tasks = db.prepare('SELECT * FROM scheduled_tasks WHERE enabled = 1').all();
  const now = Date.now();
  for (const task of tasks) {
    const dueAt = (task.last_run_at || 0) * 1000 + task.interval_minutes * 60_000;
    if (now < dueAt) continue;
    db.prepare('UPDATE scheduled_tasks SET last_run_at = strftime(\'%s\',\'now\') WHERE id = ?').run(task.id);
    const payload = JSON.parse(task.payload || '{}');
    try {
      if (task.kind === 'broadcast') {
        await plugin.post('/api/console/dispatch', { command: `say ${payload.message || task.name}` });
      } else if (task.kind === 'run-command') {
        await plugin.post('/api/console/dispatch', { command: payload.command || '' });
      } else if (task.kind === 'restart-server') {
        await plugin.post('/api/console/dispatch', { command: 'say Плановый перезапуск через минуту' });
        setTimeout(async () => {
          try {
            await plugin.post('/api/server/stop');
          } catch {
            if (proc.isManaged()) proc.writeStdin('stop');
          }
        }, 60_000);
      }
    } catch {
      // Server might be offline when a task fires - just skip this run, next interval will retry.
    }
  }
}

let autoRestartTimer = null;
async function checkAutoRestart() {
  const cfg = getSetting('auto_restart', { enabled: false, everyHours: 5 });
  if (!cfg.enabled) return;
  const status = proc.statusInfo();
  if (!status.managed) return; // only auto-restarts servers the panel itself started/adopted
  const bootedAt = proc.bootedAt ? proc.bootedAt() : null;
  if (!bootedAt) return;
  const uptimeMs = Date.now() - bootedAt;
  const targetMs = cfg.everyHours * 60 * 60_000;
  if (uptimeMs >= targetMs - 60_000 && uptimeMs < targetMs) {
    try {
      await plugin.post('/api/console/dispatch', { command: 'say Автоматический перезапуск сервера через 1 минуту' });
    } catch {
      // ignore
    }
  } else if (uptimeMs >= targetMs) {
    try {
      await plugin.post('/api/server/stop');
    } catch {
      if (proc.isManaged()) proc.writeStdin('stop');
    }
  }
}

async function sampleOnlineCount() {
  try {
    const stats = await plugin.get('/api/stats');
    if (typeof stats.online === 'number') recordOnlineSnapshot(stats.online);
  } catch {
    // server offline - nothing to sample this tick, next one will retry
  }
}

export function startSchedulerRunner() {
  setInterval(() => runScheduledTasks().catch(() => {}), 30_000);
  setInterval(() => checkAutoRestart().catch(() => {}), 60_000);
  setInterval(() => sampleOnlineCount().catch(() => {}), 5 * 60_000);

  proc.events.on('exit', (code) => {
    if (code !== 0) {
      notifyCrash(`код выхода ${code}`);
      diagnoseCrash(code).catch(() => {});
    }
  });
}
