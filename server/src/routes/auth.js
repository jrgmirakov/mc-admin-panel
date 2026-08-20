import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, ALL_SECTIONS, ALL_CAPABILITIES } from '../db.js';
import { signSession, requireAuth } from '../auth.js';
import { plugin } from '../pluginClient.js';
import { logAction } from '../db.js';

const router = Router();

// Login attempts are reachable from the open internet once someone tunnels this port (Playit.gg
// etc), so a plain unthrottled bcrypt-compare endpoint is a brute-force target. Track failures
// per source IP in memory - simple, no extra storage, and this process restarting occasionally
// resetting the counters is an acceptable trade-off for a small self-hosted panel.
const FAILED_LOGIN_LIMIT = 6;
const LOCKOUT_MS = 5 * 60_000;
const WINDOW_MS = 10 * 60_000;
const failedAttempts = new Map(); // ip -> { count, firstAt, lockedUntil }

function loginRateLimit(req, res, next) {
  const ip = req.ip;
  const entry = failedAttempts.get(ip);
  if (entry?.lockedUntil && Date.now() < entry.lockedUntil) {
    const secs = Math.ceil((entry.lockedUntil - Date.now()) / 1000);
    return res.status(429).json({ error: 'too-many-attempts', retryAfterSeconds: secs });
  }
  next();
}

function noteFailedLogin(ip) {
  const now = Date.now();
  let entry = failedAttempts.get(ip);
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    entry = { count: 0, firstAt: now, lockedUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= FAILED_LOGIN_LIMIT) {
    entry.lockedUntil = now + LOCKOUT_MS;
    entry.count = 0;
    entry.firstAt = now;
  }
  failedAttempts.set(ip, entry);
}

function clearFailedLogins(ip) {
  failedAttempts.delete(ip);
}

// Fresh install with no accounts yet (no ADMIN_USERNAME/PASSWORD in .env either): let whoever
// opens the app first choose their own admin username/password, instead of us generating and
// displaying one - a generated password shown in a dialog is visible to anyone at the keyboard
// and isn't how a real admin setup should work.
router.get('/needs-setup', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  res.json({ needsSetup: count === 0 });
});

router.post('/setup', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || typeof username !== 'string' || username.length < 3) {
    return res.status(400).json({ error: 'username-too-short' });
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'password-too-short' });
  }

  const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (count > 0) return res.status(409).json({ error: 'already-set-up' });

  const hash = bcrypt.hashSync(password, 12);
  db.prepare(
    'INSERT INTO users (username, password_hash, role, sections, linked_mc_name) VALUES (?, ?, ?, ?, ?)'
  ).run(username, hash, 'admin', JSON.stringify(ALL_SECTIONS), username);

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const token = signSession(user);
  logAction(username, 'first-run-setup', null);
  res.json({ token, user: { username: user.username, role: user.role, sections: ALL_SECTIONS, capabilities: ALL_CAPABILITIES } });
});

router.post('/login', loginRateLimit, (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'missing-credentials' });

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    noteFailedLogin(req.ip);
    return res.status(401).json({ error: 'invalid-credentials' });
  }
  clearFailedLogins(req.ip);

  const token = signSession(user);
  logAction(username, 'login', null);
  res.json({
    token,
    user: {
      username: user.username,
      role: user.role,
      sections: user.role === 'admin' ? ALL_SECTIONS : JSON.parse(user.sections || '[]'),
      capabilities: user.role === 'admin' ? ALL_CAPABILITIES : JSON.parse(user.capabilities || '[]')
    }
  });
});

// Called from the in-game /panel clickable link: exchanges the plugin's one-time
// launch token for a panel session, if this Minecraft account is linked to a panel user.
router.post('/launch', async (req, res) => {
  const { token } = req.body || {};
  if (!token) return res.status(400).json({ error: 'missing-token' });

  let exchanged;
  try {
    exchanged = await plugin.post('/api/auth/exchange-launch-token', { token });
  } catch {
    return res.status(502).json({ error: 'plugin-unreachable' });
  }
  if (!exchanged?.valid) return res.status(404).json({ error: 'invalid-or-expired-token' });

  const user = db.prepare('SELECT * FROM users WHERE linked_mc_uuid = ?').get(exchanged.uuid);
  if (!user) {
    return res.status(404).json({ error: 'not-linked', mcName: exchanged.name, mcUuid: exchanged.uuid });
  }

  const sessionToken = signSession(user);
  logAction(user.username, 'login-via-ingame-link', null);
  res.json({
    token: sessionToken,
    user: {
      username: user.username,
      role: user.role,
      sections: user.role === 'admin' ? ALL_SECTIONS : JSON.parse(user.sections || '[]'),
      capabilities: user.role === 'admin' ? ALL_CAPABILITIES : JSON.parse(user.capabilities || '[]')
    }
  });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
