import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { requireSection } from '../auth.js';
import { logAction, getGroqApiKey } from '../db.js';
import { plugin } from '../pluginClient.js';

const router = Router();
router.use(requireSection('plugins'));

const MODRINTH = 'https://api.modrinth.com/v2';
const UA = { 'User-Agent': 'nova-panel/1.0 (github.com/jrgmirakov admin panel plugin marketplace)' };
const LOADER_FACETS = ['paper', 'spigot', 'bukkit', 'purpur', 'folia'];
// A short curated list surfaced above the generic "top downloads" results - these are the
// well-known, broadly-useful picks a small survival server actually wants, not just whatever
// happens to have the most total downloads across all of Modrinth's history.
const FEATURED_SLUGS = [
  'luckperms',
  'essentialsx',
  'vault',
  'placeholderapi',
  'coreprotect',
  'worldedit',
  'multiverse-core',
  'chunky',
  'simple-voice-chat',
  'geyser',
  'floodgate',
  'lands'
];

function mapHit(h) {
  return {
    projectId: h.project_id,
    slug: h.slug,
    title: h.title,
    description: h.description,
    iconUrl: h.icon_url,
    downloads: h.downloads,
    follows: h.follows,
    categories: h.categories,
    author: h.author,
    dateModified: h.date_modified,
    modrinthUrl: `https://modrinth.com/plugin/${h.slug}`
  };
}

// Cached briefly - the running server's exact MC version rarely changes, and fetching it on
// every single marketplace request would mean an extra plugin round-trip per page load.
let versionCache = { value: null, at: 0 };
async function getServerMcVersion() {
  if (Date.now() - versionCache.at < 5 * 60_000) return versionCache.value;
  try {
    const stats = await plugin.get('/api/stats');
    const match = /MC:\s*([0-9.]+)/.exec(stats.version || '');
    versionCache = { value: match?.[1] || null, at: Date.now() };
  } catch {
    versionCache = { value: null, at: Date.now() };
  }
  return versionCache.value;
}

// Modrinth's project_type/categories facets are unreliable for filtering out client-only mods
// that happen to also carry "paper"/"bukkit" tags (VeinMiner, JourneyMap, Emotecraft etc. all
// show up otherwise) - the only signal that's actually true is "does this project have a real
// downloadable build for one of our loaders, on our exact game version". Checking that per-hit
// is an extra request each, so it's bounded to the current page and run with limited concurrency.
async function filterToRealCompatibility(hits, mcVersion) {
  const results = new Array(hits.length).fill(null);
  const CONCURRENCY = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < hits.length) {
      const i = cursor++;
      const hit = hits[i];
      try {
        const gv = mcVersion ? `&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}` : '';
        const url = `${MODRINTH}/project/${hit.projectId}/version?loaders=${encodeURIComponent(JSON.stringify(LOADER_FACETS))}${gv}`;
        const r = await fetch(url, { headers: UA });
        if (r.ok) {
          const versions = await r.json();
          if (versions.length > 0) results[i] = hit;
        }
      } catch {
        // Network hiccup on this one project - just drop it rather than fail the whole page.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, hits.length) }, worker));
  return results.filter(Boolean);
}

async function modrinthSearch({ query = '', limit = 24, offset = 0, sort = 'relevance' }) {
  const facets = JSON.stringify([LOADER_FACETS.map((l) => `categories:${l}`)]);
  const url = `${MODRINTH}/search?query=${encodeURIComponent(query)}&facets=${encodeURIComponent(facets)}&index=${sort}&limit=${Math.min(limit * 2, 60)}&offset=${offset}`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`modrinth-search-failed-${res.status}`);
  const data = await res.json();
  const mcVersion = await getServerMcVersion();
  const compatible = await filterToRealCompatibility((data.hits || []).map(mapHit), mcVersion);
  return { hits: compatible.slice(0, limit), total: data.total_hits || 0, serverVersion: mcVersion };
}

router.get('/search', async (req, res) => {
  try {
    const { query = '', sort = 'relevance', offset = '0', limit = '24' } = req.query;
    const result = await modrinthSearch({ query, sort, offset: Number(offset), limit: Number(limit) });
    res.json(result);
  } catch (e) {
    res.status(502).json({ error: 'marketplace-unreachable', detail: e.message });
  }
});

router.get('/popular', async (req, res) => {
  try {
    const top = await modrinthSearch({ sort: 'downloads', limit: 18 });
    res.json(top);
  } catch (e) {
    res.status(502).json({ error: 'marketplace-unreachable', detail: e.message });
  }
});

router.get('/featured', async (req, res) => {
  try {
    const mcVersion = await getServerMcVersion();
    const results = [];
    for (const slug of FEATURED_SLUGS) {
      try {
        const r = await fetch(`${MODRINTH}/project/${slug}`, { headers: UA });
        if (!r.ok) continue;
        const p = await r.json();
        results.push({
          projectId: p.id,
          slug: p.slug,
          title: p.title,
          description: p.description,
          iconUrl: p.icon_url,
          downloads: p.downloads,
          follows: p.followers,
          categories: p.categories,
          modrinthUrl: `https://modrinth.com/plugin/${p.slug}`
        });
      } catch {
        // skip - one bad lookup shouldn't break the whole featured row
      }
    }
    // Featured is a short trusted hand-picked list - still worth confirming against the real
    // server version so a featured pick doesn't show as installable when it plainly isn't.
    const compatible = await filterToRealCompatibility(results, mcVersion);
    res.json({ hits: compatible, serverVersion: mcVersion });
  } catch (e) {
    res.status(502).json({ error: 'marketplace-unreachable', detail: e.message });
  }
});

// Full detail for the "click a card" modal: long description (markdown body), gallery, the
// actual list of supported game versions/loaders, and a link back to the real Modrinth page.
router.get('/project/:idOrSlug', async (req, res) => {
  try {
    const id = encodeURIComponent(req.params.idOrSlug);
    const [projectRes, versionsRes] = await Promise.all([
      fetch(`${MODRINTH}/project/${id}`, { headers: UA }),
      fetch(`${MODRINTH}/project/${id}/version?loaders=${encodeURIComponent(JSON.stringify(LOADER_FACETS))}`, { headers: UA })
    ]);
    if (!projectRes.ok) return res.status(404).json({ error: 'not-found' });
    const p = await projectRes.json();
    const versions = versionsRes.ok ? await versionsRes.json() : [];
    const allGameVersions = [...new Set(versions.flatMap((v) => v.game_versions))].sort();
    const mcVersion = await getServerMcVersion();

    res.json({
      projectId: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      body: p.body,
      iconUrl: p.icon_url,
      downloads: p.downloads,
      follows: p.followers,
      categories: p.categories,
      gallery: (p.gallery || []).map((g) => g.url),
      sourceUrl: p.source_url,
      issuesUrl: p.issues_url,
      wikiUrl: p.wiki_url,
      discordUrl: p.discord_url,
      donationUrls: p.donation_urls,
      modrinthUrl: `https://modrinth.com/plugin/${p.slug}`,
      versionsUrl: `https://modrinth.com/plugin/${p.slug}/versions`,
      supportedGameVersions: allGameVersions,
      supportedLoaders: [...new Set(versions.flatMap((v) => v.loaders))],
      serverVersion: mcVersion,
      compatibleWithServer: mcVersion ? allGameVersions.includes(mcVersion) : null,
      latestVersion: versions[0]?.version_number || null
    });
  } catch (e) {
    res.status(502).json({ error: 'marketplace-unreachable', detail: e.message });
  }
});

// Translates a plugin's markdown description to Russian via Groq, keeping markdown syntax
// (links/images/code/headers) intact rather than mangling it - most Modrinth descriptions are
// English-only and pretty unreadable if you don't read English comfortably.
router.post('/translate', async (req, res) => {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    return res.status(400).json({ error: 'no-groq-key', detail: 'Добавь Groq-ключ в Настройках (карточка "ИИ-диагностика краша")' });
  }
  const text = String(req.body?.text || '').slice(0, 12000);
  if (!text.trim()) return res.json({ translated: '' });

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.2,
        max_tokens: 4000,
        messages: [
          {
            role: 'system',
            content: 'Translate the given Markdown document to Russian. Preserve all Markdown syntax exactly ' +
              '(headers, links, images, code blocks, tables, bold/italic) - translate only the human-readable ' +
              'text content, never the URLs, code, or markdown punctuation. Reply with the translated Markdown only, no commentary.'
          },
          { role: 'user', content: text }
        ]
      })
    });
    if (!groqRes.ok) {
      const detail = await groqRes.text();
      return res.status(502).json({ error: 'groq-error', detail: detail.slice(0, 300) });
    }
    const data = await groqRes.json();
    const translated = data.choices?.[0]?.message?.content?.trim() || '';
    logAction(req.user.username, 'translate-plugin-description', {});
    res.json({ translated });
  } catch (e) {
    res.status(502).json({ error: 'translate-failed', detail: e.message });
  }
});

// List what's already installed so the UI can show "Установлен" instead of an install button.
router.get('/installed-slugs', async (req, res) => {
  const dir = process.env.MC_SERVER_DIR;
  if (!dir) return res.json({ files: [] });
  try {
    const files = fs
      .readdirSync(path.join(dir, 'plugins'))
      .filter((f) => f.toLowerCase().endsWith('.jar'))
      .map((f) => f.toLowerCase());
    res.json({ files });
  } catch {
    res.json({ files: [] });
  }
});

router.post('/install', async (req, res) => {
  const dir = process.env.MC_SERVER_DIR;
  if (!dir) return res.status(400).json({ error: 'MC_SERVER_DIR-not-configured' });

  const { projectId } = req.body || {};
  if (!projectId) return res.status(400).json({ error: 'missing-projectId' });

  try {
    const mcVersion = await getServerMcVersion();
    const gv = mcVersion ? `&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}` : '';
    const versionsRes = await fetch(
      `${MODRINTH}/project/${encodeURIComponent(projectId)}/version?loaders=${encodeURIComponent(JSON.stringify(LOADER_FACETS))}${gv}`,
      { headers: UA }
    );
    if (!versionsRes.ok) throw new Error(`no-compatible-versions-${versionsRes.status}`);
    const versions = await versionsRes.json();
    if (!versions.length) return res.status(404).json({ error: 'no-compatible-versions' });

    const latest = versions[0];
    const primaryFile = latest.files.find((f) => f.primary) || latest.files[0];
    if (!primaryFile) return res.status(404).json({ error: 'no-downloadable-file' });

    const fileRes = await fetch(primaryFile.url);
    if (!fileRes.ok) throw new Error(`download-failed-${fileRes.status}`);
    const buf = Buffer.from(await fileRes.arrayBuffer());

    const pluginsDir = path.join(dir, 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });
    const destPath = path.join(pluginsDir, primaryFile.filename);
    fs.writeFileSync(destPath, buf);

    logAction(req.user.username, 'marketplace-install', { projectId, filename: primaryFile.filename, version: latest.version_number });
    res.json({ ok: true, filename: primaryFile.filename, version: latest.version_number, needsRestart: true });
  } catch (e) {
    res.status(502).json({ error: 'install-failed', detail: e.message });
  }
});

export default router;
