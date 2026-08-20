import { useEffect, useState } from 'react';
import { api } from '../api.js';

function PluginConfigDrawer({ pluginName, onClose }) {
  const [files, setFiles] = useState(null);
  const [selected, setSelected] = useState(null);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/api/plugins/${encodeURIComponent(pluginName)}/config-files`)
      .then((res) => setFiles(res.files || []))
      .catch(() => setError('Не удалось получить список конфигов'));
  }, [pluginName]);

  function openFile(path) {
    setSelected(path);
    setContent('');
    setNotice('');
    api
      .get(`/api/plugins/${encodeURIComponent(pluginName)}/config-file?path=${encodeURIComponent(path)}`)
      .then((res) => (res.ok ? setContent(res.content) : setError(res.error)))
      .catch(() => setError('Не удалось открыть файл'));
  }

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/api/plugins/${encodeURIComponent(pluginName)}/config-file`, { path: selected, content });
      if (res.ok) setNotice('Сохранено.');
      else setError(res.error);
    } catch {
      setError('Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    if (!confirm(`Перезагрузить плагин "${pluginName}" (выключить и включить обратно)? Некоторые плагины это не любят.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/api/plugins/${encodeURIComponent(pluginName)}/reload`, {});
      if (res.ok) setNotice('Плагин перезагружен.');
      else setError(res.error);
    } catch {
      setError('Не удалось перезагрузить');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <button className="btn small drawer-close" onClick={onClose}>✕</button>
        <h2 style={{ marginTop: 0 }}>{pluginName} — конфиг</h2>
        {error && <div className="error-banner">{error}</div>}
        {notice && <div className="hint" style={{ marginBottom: 12, color: 'var(--green)' }}>{notice}</div>}

        {files && files.length === 0 && <div className="empty-state">У этого плагина нет читаемых конфиг-файлов</div>}

        {files && files.length > 0 && (
          <div className="row wrap" style={{ marginBottom: 14, gap: 6 }}>
            {files.map((f) => (
              <button key={f} className={`btn small ${selected === f ? 'primary' : ''}`} onClick={() => openFile(f)}>
                {f}
              </button>
            ))}
          </div>
        )}

        {selected && (
          <>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              spellCheck={false}
              style={{
                width: '100%',
                minHeight: 360,
                background: '#04050c',
                color: '#b8c4d4',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                padding: 12,
                fontFamily: "'Cascadia Code', Consolas, monospace",
                fontSize: 12.5,
                lineHeight: 1.5
              }}
            />
            <div className="row" style={{ marginTop: 10, gap: 10 }}>
              <button className="btn primary small" disabled={busy} onClick={save}>
                Сохранить
              </button>
              <button className="btn small" disabled={busy} onClick={reload}>
                Перезагрузить плагин
              </button>
            </div>
            <div className="hint" style={{ marginTop: 8 }}>
              Изменения применятся только после перезагрузки плагина (или полного рестарта сервера) — большинство
              плагинов читают конфиг только при включении.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Monitoring() {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [plugins, setPlugins] = useState(null);
  const [onDisk, setOnDisk] = useState(null);
  const [loadingName, setLoadingName] = useState(null);
  const [configTarget, setConfigTarget] = useState(null);

  useEffect(() => {
    loadPlugins();
    loadOnDisk();
  }, []);

  function loadPlugins() {
    api
      .get('/api/plugins')
      .then(setPlugins)
      .catch(() => setError('Не удалось получить список плагинов'));
  }

  function loadOnDisk() {
    api
      .get('/api/plugins/on-disk')
      .then((res) => setOnDisk(res.unloaded || []))
      .catch(() => setOnDisk([]));
  }

  async function loadJar(filename) {
    setLoadingName(filename);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/api/plugins/load', { filename });
      if (res.ok) {
        setNotice(`${res.name} загружен и включён без перезапуска сервера.`);
        loadPlugins();
        loadOnDisk();
      } else {
        setError(`Не удалось загрузить ${filename}: ${res.error}${res.detail ? ' - ' + res.detail : ''}`);
      }
    } catch {
      setError(`Не удалось загрузить ${filename}`);
    } finally {
      setLoadingName(null);
    }
  }

  return (
    <div>
      <div className="topbar">
        <h1>Мониторинг и плагины</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="hint" style={{ marginBottom: 16, color: 'var(--green)' }}>{notice}</div>}

      {onDisk && onDisk.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3>Скачаны, но не загружены</h3>
          <div className="hint" style={{ marginBottom: 10 }}>
            Эти jar-файлы лежат в папке плагинов, но JVM их ещё не подхватила (обычно после установки из
            магазина). Можно включить прямо сейчас без перезапуска сервера.
          </div>
          {onDisk.map((filename) => (
            <div key={filename} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
              <span>{filename}</span>
              <button className="btn small primary" disabled={loadingName === filename} onClick={() => loadJar(filename)}>
                {loadingName === filename ? 'Загружаю...' : 'Загрузить и включить'}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>Плагины ({plugins?.length ?? '...'})</h3>
        {plugins && (
          <table>
            <thead>
              <tr>
                <th>Имя</th>
                <th>Версия</th>
                <th>Статус</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {plugins.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>{p.version}</td>
                  <td>
                    <span className={`badge ${p.enabled ? 'online' : 'offline'}`}>{p.enabled ? 'включён' : 'выключен'}</span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        className="btn small"
                        disabled={p.isBridge}
                        title={p.isBridge ? 'Нельзя отключить сам мост панели' : ''}
                        onClick={() =>
                          api.post(`/api/plugins/${p.name}/toggle`, { enabled: !p.enabled }).then(loadPlugins)
                        }
                      >
                        {p.enabled ? 'Выключить' : 'Включить'}
                      </button>
                      <button className="btn small" onClick={() => setConfigTarget(p.name)}>
                        Конфиг
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {configTarget && <PluginConfigDrawer pluginName={configTarget} onClose={() => setConfigTarget(null)} />}
    </div>
  );
}
