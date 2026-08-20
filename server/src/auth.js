import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { db } from './db.js';

export function hashApiToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set in .env');
}

const TOKEN_TTL = '12h';

export function signSession(user) {
  return jwt.sign(
    { uid: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

function userToReqUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    sections: JSON.parse(user.sections || '[]'),
    capabilities: JSON.parse(user.capabilities || '[]')
  };
}

// Standing API tokens (prefix nvp_) let scripts/CLI tools use the exact same routes a browser
// session would, without a 12h JWT expiry - built for "own API to script against" per the
// owner's request. Same permission model as a normal session: whatever sections/capabilities
// the issuing user has, the token has.
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'unauthorized' });

  if (token.startsWith('nvp_')) {
    const row = db
      .prepare(
        `SELECT u.* FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`
      )
      .get(hashApiToken(token));
    if (!row) return res.status(401).json({ error: 'unauthorized' });
    db.prepare("UPDATE api_tokens SET last_used_at = strftime('%s','now') WHERE token_hash = ?").run(hashApiToken(token));
    req.user = userToReqUser(row);
    return next();
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid);
    if (!user) return res.status(401).json({ error: 'unauthorized' });
    req.user = userToReqUser(user);
    next();
  } catch {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

export function requireSection(section) {
  return (req, res, next) => {
    if (req.user.role === 'admin' || req.user.sections.includes(section)) {
      return next();
    }
    return res.status(403).json({ error: 'forbidden', section });
  };
}

export function requireCapability(capability) {
  return (req, res, next) => {
    if (req.user.role === 'admin' || req.user.capabilities.includes(capability)) {
      return next();
    }
    return res.status(403).json({ error: 'forbidden', capability });
  };
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}
