import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { getSetting } from './db.js';

// Manages the actual `java -jar paper.jar` process so the panel can start the Minecraft
// server from cold (the plugin itself can't do this - it only exists once the JVM is up).
// If the server was started outside the panel (e.g. the owner launched it by hand), this
// module simply has nothing to manage - /api/server/stop still works by calling the plugin.

const SERVER_DIR = process.env.MC_SERVER_DIR || '';
const JAVA_PATH = process.env.MC_JAVA_PATH || 'java';
const JAR_NAME = process.env.MC_SERVER_JAR || 'paper.jar';

// -Xms/-Xmx come from panel_settings (adjustable in Settings without touching .env or
// restarting the panel) - any -Xms/-Xmx baked into MC_JAVA_ARGS is stripped so the two can't
// disagree. Everything else in MC_JAVA_ARGS (GC tuning flags etc.) passes through untouched.
const ENV_EXTRA_ARGS = (process.env.MC_JAVA_ARGS || '')
  .split(' ')
  .filter(Boolean)
  .filter((arg) => !/^-Xm[sx]/i.test(arg));

function envDefaultGb(flag, fallback) {
  const match = (process.env.MC_JAVA_ARGS || '').match(new RegExp(`-X${flag}(\\d+)G`, 'i'));
  return match ? Number(match[1]) : fallback;
}

export function getMemorySettings() {
  return getSetting('server_memory', {
    minGb: envDefaultGb('ms', 2),
    maxGb: envDefaultGb('mx', 4)
  });
}

function buildJavaArgs() {
  const { minGb, maxGb } = getMemorySettings();
  return [`-Xms${minGb}G`, `-Xmx${maxGb}G`, ...ENV_EXTRA_ARGS];
}

export const events = new EventEmitter();

let child = null;
let booting = false;
let startedAt = null;
const recentLines = [];
const RECENT_LINES_MAX = 300;

export function recentLog() {
  return recentLines.slice();
}

export function isConfigured() {
  return Boolean(SERVER_DIR);
}

export function isManaged() {
  return child !== null;
}

export function statusInfo() {
  return { managed: isManaged(), booting, configured: isConfigured() };
}

export function bootedAt() {
  return startedAt;
}

export function start() {
  if (!SERVER_DIR) return { ok: false, error: 'not-configured' };
  if (child) return { ok: false, error: 'already-managed' };
  if (!existsSync(path.join(SERVER_DIR, JAR_NAME))) return { ok: false, error: `jar-not-found: ${JAR_NAME}` };

  booting = true;
  startedAt = Date.now();
  child = spawn(JAVA_PATH, [...buildJavaArgs(), '-jar', JAR_NAME, '--nogui'], {
    cwd: SERVER_DIR,
    stdio: ['pipe', 'pipe', 'pipe']
  });

  child.on('error', (err) => {
    booting = false;
    child = null;
    events.emit('spawn-error', err);
  });

  const onOutput = (buf) => {
    const text = buf.toString();
    for (const line of text.split(/\r?\n/)) {
      if (!line) continue;
      recentLines.push(line);
      if (recentLines.length > RECENT_LINES_MAX) recentLines.shift();
      events.emit('line', line);
      if (booting && line.includes('Done (')) {
        booting = false;
        events.emit('ready');
      }
    }
  };
  child.stdout.on('data', onOutput);
  child.stderr.on('data', onOutput);

  child.on('exit', (code) => {
    child = null;
    booting = false;
    startedAt = null;
    events.emit('exit', code);
  });

  return { ok: true };
}

export function writeStdin(line) {
  if (child && child.stdin.writable) child.stdin.write(line + '\n');
}

export function killForcefully() {
  if (child) child.kill();
}
