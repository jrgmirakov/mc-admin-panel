import { Router } from 'express';
import { db, logAction } from '../db.js';
import { requireCapability } from '../auth.js';

const router = Router();
router.use(requireCapability('database'));

function listTables() {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => r.name);
}

router.get('/tables', (req, res) => {
  const tables = listTables().map((name) => {
    const count = db.prepare(`SELECT COUNT(*) as c FROM "${name}"`).get().c;
    return { name, rows: count };
  });
  res.json(tables);
});

router.get('/table/:name', (req, res) => {
  const tables = listTables();
  if (!tables.includes(req.params.name)) return res.status(404).json({ error: 'not-found' });
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const columns = db.prepare(`PRAGMA table_info("${req.params.name}")`).all().map((c) => c.name);
  const rows = db.prepare(`SELECT * FROM "${req.params.name}" LIMIT ? OFFSET ?`).all(limit, offset);
  res.json({ columns, rows });
});

// Read-only ad-hoc queries - this is a small self-hosted panel and the person hitting this
// endpoint already has the 'database' capability (admin, or explicitly granted), so the real
// guard here is against accidental data loss, not a hostile actor: block anything but a single
// SELECT statement.
router.post('/query', (req, res) => {
  const sql = String(req.body?.sql || '').trim();
  if (!/^select\s/i.test(sql)) return res.status(400).json({ error: 'select-only' });
  if (sql.slice(0, -1).includes(';')) return res.status(400).json({ error: 'single-statement-only' });

  try {
    const rows = db.prepare(sql).all();
    logAction(req.user.username, 'db-query', { sql: sql.slice(0, 200) });
    res.json({ rows });
  } catch (e) {
    res.status(400).json({ error: 'query-failed', detail: e.message });
  }
});

export default router;
