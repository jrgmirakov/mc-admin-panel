import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../api.js';

function formatDownloads(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

// Shared renderer for Modrinth's markdown body: real headers/bold/lists, links that actually
// open (in a new tab, since they point off-panel to Modrinth/GitHub/etc), and images sized to
// fit instead of raw markdown syntax sitting there as plain unrendered text.
const markdownComponents = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  img: ({ node, ...props }) => <img {...props} loading="lazy" alt={props.alt || ''} />
};

function PluginCard({ p, installed, onInstall, installing, onOpen }) {
  return (
    <div className="card plugin-card" style={{ display: 'flex', gap: 12, padding: 14, cursor: 'pointer' }} onClick={() => onOpen(p)}>
      <img
        className="plugin-icon"
        src={p.iconUrl || undefined}
        alt=""
        onError={(e) => {
          e.currentTarget.style.visibility = 'hidden';
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
          <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</b>
          <span className="pill" style={{ fontSize: 11, flexShrink: 0 }}>
            ⬇ {formatDownloads(p.downloads || 0)}
          </span>
        </div>
        <div
          className="hint"
          style={{
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            marginBottom: 10,
            minHeight: 32
          }}
        >
          {p.description}
        </div>
        {installed ? (
          <span className="badge online">Установлен</span>
        ) : (
          <button
            className="btn small primary"
            disabled={installing}
            onClick={(e) => {
              e.stopPropagation();
              onInstall(p);
            }}
          >
            {installing ? 'Ставлю...' : 'Установить'}
          </button>
        )}
      </div>
    </div>
  );
}

function PluginDetailDrawer({ projectId, onClose, isInstalled, onInstall, installing }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [translated, setTranslated] = useState(null);
  const [showTranslated, setShowTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');

  useEffect(() => {
    setDetail(null);
    setError('');
    setTranslated(null);
    setShowTranslated(false);
    setTranslateError('');
    api
      .get(`/api/marketplace/project/${projectId}`)
      .then(setDetail)
      .catch(() => setError('Не удалось загрузить описание'));
  }, [projectId]);

  async function translate() {
    if (translated) {
      setShowTranslated(true);
      return;
    }
    setTranslating(true);
    setTranslateError('');
    try {
      const res = await api.post('/api/marketplace/translate', { text: detail.body || detail.description || '' });
      setTranslated(res.translated);
      setShowTranslated(true);
    } catch (e) {
      setTranslateError(e.data?.detail || 'Не удалось перевести');
    } finally {
      setTranslating(false);
    }
  }

  return (
    <div className="fullpage-backdrop">
      <div className="fullpage-content">
        <button className="btn small fullpage-close" onClick={onClose}>
          ✕ Закрыть
        </button>
        {error && <div className="error-banner">{error}</div>}
        {!detail && !error && <div className="empty-state">Загрузка...</div>}
        {detail && (
          <div className="card" style={{ padding: 20 }}>
            {detail.gallery?.[0] && (
              <div className="plugin-hero">
                <img src={detail.gallery[0]} alt="" />
              </div>
            )}

            <div className="row" style={{ alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <img src={detail.iconUrl} alt="" style={{ width: 48, height: 48, borderRadius: 10 }} />
              <div>
                <h2 style={{ margin: 0 }}>{detail.title}</h2>
                <div className="hint">
                  ⬇ {formatDownloads(detail.downloads || 0)} · ★ {formatDownloads(detail.follows || 0)}
                </div>
              </div>
            </div>

            {detail.categories?.length > 0 && (
              <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {detail.categories.map((c) => (
                  <span key={c} className="pill" style={{ fontSize: 11 }}>{c}</span>
                ))}
              </div>
            )}

            {detail.serverVersion && (
              <div className="hint" style={{ marginBottom: 12 }}>
                {detail.compatibleWithServer ? (
                  <span style={{ color: 'var(--green)' }}>✓ Совместим с твоей версией сервера ({detail.serverVersion})</span>
                ) : (
                  <span style={{ color: 'var(--red)' }}>⚠ Нет сборки под твою версию ({detail.serverVersion})</span>
                )}
              </div>
            )}

            <div className="row" style={{ gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <a className="btn small" href={detail.modrinthUrl} target="_blank" rel="noreferrer">
                Страница на Modrinth ↗
              </a>
              <a className="btn small" href={detail.versionsUrl} target="_blank" rel="noreferrer">
                Все версии ↗
              </a>
              {detail.sourceUrl && (
                <a className="btn small" href={detail.sourceUrl} target="_blank" rel="noreferrer">
                  Исходники ↗
                </a>
              )}
            </div>

            {detail.gallery?.length > 1 && (
              <>
                <h3>Скриншоты</h3>
                <div className="plugin-gallery">
                  {detail.gallery.slice(1).map((url) => (
                    <img key={url} src={url} alt="" loading="lazy" onClick={() => setLightbox(url)} />
                  ))}
                </div>
              </>
            )}

            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h3 style={{ margin: 0 }}>Описание</h3>
              {showTranslated ? (
                <button className="btn small" onClick={() => setShowTranslated(false)}>
                  Показать оригинал
                </button>
              ) : (
                <button className="btn small" disabled={translating} onClick={translate}>
                  {translating ? 'Перевожу...' : '🇷🇺 Перевести на русский'}
                </button>
              )}
            </div>
            {translateError && <div className="error-banner">{translateError}</div>}
            <div className="markdown-body" style={{ marginBottom: 16 }}>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {(showTranslated && translated) || detail.body || detail.description || ''}
              </ReactMarkdown>
            </div>

            <h3>Поддерживаемые версии Minecraft</h3>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
              {detail.supportedGameVersions?.slice(-16).map((v) => (
                <span key={v} className={`pill ${v === detail.serverVersion ? 'primary' : ''}`} style={{ fontSize: 11 }}>
                  {v}
                </span>
              ))}
            </div>

            <h3>Загрузчики</h3>
            <div className="hint" style={{ marginBottom: 20 }}>{detail.supportedLoaders?.join(', ')}</div>

            {isInstalled(detail) ? (
              <span className="badge online">Установлен</span>
            ) : (
              <button className="btn primary" style={{ width: '100%' }} disabled={installing} onClick={() => onInstall(detail)}>
                {installing ? 'Ставлю...' : `Установить (${detail.latestVersion || 'последняя версия'})`}
              </button>
            )}
          </div>
        )}
      </div>

      {lightbox && (
        <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
        </div>
      )}
    </div>
  );
}

export default function Marketplace() {
  const [query, setQuery] = useState('');
  const [featured, setFeatured] = useState(null);
  const [popular, setPopular] = useState(null);
  const [results, setResults] = useState(null);
  const [installedFiles, setInstalledFiles] = useState([]);
  const [error, setError] = useState('');
  const [installingId, setInstallingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [openProjectId, setOpenProjectId] = useState(null);
  const [serverVersion, setServerVersion] = useState(null);

  function loadInstalled() {
    api
      .get('/api/marketplace/installed-slugs')
      .then((res) => setInstalledFiles(res.files || []))
      .catch(() => {});
  }

  useEffect(() => {
    loadInstalled();
    api
      .get('/api/marketplace/featured')
      .then((res) => {
        setFeatured(res.hits);
        if (res.serverVersion) setServerVersion(res.serverVersion);
      })
      .catch(() => setError('Не удалось загрузить рекомендованные плагины'));
    api
      .get('/api/marketplace/popular')
      .then((res) => setPopular(res.hits))
      .catch(() => setError('Не удалось загрузить топ плагинов'));
  }, []);

  async function runSearch(e) {
    e?.preventDefault();
    if (!query.trim()) {
      setResults(null);
      return;
    }
    try {
      const res = await api.get(`/api/marketplace/search?query=${encodeURIComponent(query)}`);
      setResults(res.hits);
    } catch {
      setError('Не удалось выполнить поиск');
    }
  }

  function isInstalled(p) {
    return installedFiles.some((f) => f.includes(p.slug?.toLowerCase() || ' '));
  }

  async function install(p) {
    setInstallingId(p.projectId);
    setNotice('');
    setError('');
    try {
      const res = await api.post('/api/marketplace/install', { projectId: p.projectId });
      setNotice(`${p.title} установлен (${res.filename}). Зайди в «Мониторинг и плагины» — там можно включить его сразу, без перезапуска сервера.`);
      loadInstalled();
    } catch (e) {
      setError(e.data?.error === 'MC_SERVER_DIR-not-configured'
        ? 'Укажи MC_SERVER_DIR в .env бэкенда, чтобы панель знала, куда ставить плагины.'
        : `Не удалось установить ${p.title}`);
    } finally {
      setInstallingId(null);
    }
  }

  return (
    <div>
      <div className="topbar">
        <h1>Магазин плагинов</h1>
        {serverVersion && <span className="pill">Твой сервер: MC {serverVersion}</span>}
      </div>
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="hint" style={{ marginBottom: 16, color: 'var(--green)' }}>{notice}</div>}

      <form onSubmit={runSearch} className="row" style={{ marginBottom: 20 }}>
        <input
          type="text"
          placeholder="Поиск по Modrinth (например: economy, anti-grief, tab list...)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: 1 }}
        />
        <button className="btn primary" type="submit">
          Искать
        </button>
      </form>

      {results && (
        <>
          <h3>Результаты поиска</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12, marginBottom: 28 }}>
            {results.map((p) => (
              <PluginCard
                key={p.projectId}
                p={p}
                installed={isInstalled(p)}
                onInstall={install}
                installing={installingId === p.projectId}
                onOpen={(pp) => setOpenProjectId(pp.projectId)}
              />
            ))}
            {results.length === 0 && <div className="empty-state">Ничего не нашлось</div>}
          </div>
        </>
      )}

      {!results && (
        <>
          <h3>Рекомендуем для выживания</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12, marginBottom: 28 }}>
            {!featured && <div className="empty-state">Загрузка...</div>}
            {featured?.map((p) => (
              <PluginCard
                key={p.projectId}
                p={p}
                installed={isInstalled(p)}
                onInstall={install}
                installing={installingId === p.projectId}
                onOpen={(pp) => setOpenProjectId(pp.projectId)}
              />
            ))}
          </div>

          <h3>Топ по скачиваниям</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
            {!popular && <div className="empty-state">Загрузка...</div>}
            {popular?.map((p) => (
              <PluginCard
                key={p.projectId}
                p={p}
                installed={isInstalled(p)}
                onInstall={install}
                installing={installingId === p.projectId}
                onOpen={(pp) => setOpenProjectId(pp.projectId)}
              />
            ))}
          </div>
        </>
      )}

      {openProjectId && (
        <PluginDetailDrawer
          projectId={openProjectId}
          onClose={() => setOpenProjectId(null)}
          isInstalled={isInstalled}
          onInstall={install}
          installing={installingId === openProjectId}
        />
      )}
    </div>
  );
}
