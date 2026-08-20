import { useEffect, useState } from 'react';
import { api, getApiBase } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function formatBytes(n) {
  if (!n) return '-';
  const mb = n / (1024 * 1024);
  return mb > 1024 ? `${(mb / 1024).toFixed(2)} ГБ` : `${mb.toFixed(1)} МБ`;
}

function formatWhen(ts) {
  if (!ts) return 'ещё не было';
  return new Date(ts).toLocaleString('ru-RU');
}

export default function Hosting() {
  const { user } = useAuth();

  return (
    <div>
      <div className="topbar">
        <h1>Резервный хостинг</h1>
      </div>
      <div className="hint" style={{ marginBottom: 20 }}>
        Если этот компьютер выключен, доверенный человек может запустить сервер у себя из
        свежей зашифрованной копии. Никакое шифрование не делает файлы 100% неизвлекаемыми
        с чужого компьютера — это усложняет извлечение, а не исключает его полностью.
      </div>

      <PanelAddressShareCard />
      <SnapshotStatusCard />
      <EnrollCard />
      {user.role === 'admin' && <KeysCard />}
      <AgentCard />
    </div>
  );
}

function PanelAddressShareCard() {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.get('/api/settings/panel-address').then((res) => setUrl(res.url)).catch(() => {});
  }, []);

  if (!url) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Адрес для друга</h3>
      <div className="hint" style={{ marginBottom: 8 }}>
        Дай этот адрес другу — он вписывает его в поле «Адрес панели» на экране входа своей копии.
      </div>
      <div className="row">
        <code style={{ flex: 1, padding: 8, background: 'var(--bg-2, rgba(0,0,0,0.3))', borderRadius: 8 }}>{url}</code>
        <button
          className="btn small"
          onClick={() => {
            navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
    </div>
  );
}

function SnapshotStatusCard() {
  const [meta, setMeta] = useState(null);
  const [bundleMeta, setBundleMeta] = useState(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');

  function load() {
    api.get('/api/hosting/snapshot/meta').then(setMeta).catch(() => {});
    api.get('/api/hosting/full-bundle/meta').then(setBundleMeta).catch(() => {});
  }

  useEffect(() => {
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);

  async function buildBundle() {
    setBuilding(true);
    setError('');
    try {
      await api.post('/api/hosting/full-bundle/build');
      load();
    } catch {
      setError('Не удалось собрать полный бандл (проверь MC_SERVER_DIR в .env бэкенда).');
    } finally {
      setBuilding(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Резервные копии (эта машина)</h3>
      {error && <div className="error-banner">{error}</div>}
      <div className="row wrap" style={{ marginBottom: 10 }}>
        <span className="pill">Мир (каждую минуту): {formatWhen(meta?.createdAt)}</span>
        <span className="pill">Размер: {formatBytes(meta?.sizeBytes)}</span>
      </div>
      <div className="hint" style={{ marginBottom: 14 }}>
        Быстрый снимок содержит только данные мира и ключевые файлы (whitelist, ops и т.п.) —
        именно он держит резервного хоста свежим.
      </div>

      <div className="row wrap" style={{ alignItems: 'center' }}>
        <span className="pill">Полный бандл (jars + конфиги): {formatWhen(bundleMeta?.createdAt)}</span>
        <button className="btn small" disabled={building} onClick={buildBundle}>
          {building ? 'Собираю…' : 'Собрать полный бандл'}
        </button>
      </div>
      <div className="hint" style={{ marginTop: 6 }}>
        Полный бандл нужен резервному хосту только один раз для первоначальной установки — тяжёлый,
        поэтому собирается вручную, а не каждую минуту.
      </div>
    </div>
  );
}

function EnrollCard() {
  const isElectron = Boolean(window.electronAPI?.hosting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function becomeHost() {
    setBusy(true);
    setError('');
    try {
      const { holderSecret, apiToken } = await api.post('/api/hosting/enroll', {});
      const result = await Promise.race([
        window.electronAPI.hosting.configureAgent({ primaryUrl: getApiBase(), apiToken, holderSecret }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000))
      ]);
      if (!result.ok) throw new Error(result.error);
      setDone(true);
    } catch (e) {
      const msg = e.message === 'timeout'
        ? 'приложение не ответило за 20 секунд — попробуй перезапустить Nova Panel и нажать ещё раз'
        : e.message || 'неизвестная ошибка';
      setError('Не удалось настроить этот компьютер как резервный хост: ' + msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Стать резервным хостом</h3>
      <div className="hint" style={{ marginBottom: 12 }}>
        Нажми на компьютере, который должен подхватывать сервер, когда основной выключен —
        владелец должен сначала дать этому аккаунту раздел «Резервный хостинг». Больше ничего
        делать не нужно: ни файлы находить, ни папки выбирать — всё настроится само.
      </div>
      {!isElectron && (
        <div className="error-banner">Это работает только в приложении Nova Panel (не в браузере).</div>
      )}
      {error && <div className="error-banner">{error}</div>}
      {done && <div className="pill"><span className="dot ok" />Готово — этот компьютер настроен как резервный хост</div>}
      {!done && (
        <button className="btn primary small" disabled={busy || !isElectron} onClick={becomeHost}>
          {busy ? 'Настраиваю…' : 'Стать резервным хостом'}
        </button>
      )}
    </div>
  );
}

function KeysCard() {
  const [keys, setKeys] = useState(null);

  function load() {
    api.get('/api/hosting/keys').then(setKeys).catch(() => setKeys([]));
  }

  useEffect(load, []);

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Кто может быть резервным хостом</h3>
      {!keys && <div className="empty-state">Загрузка...</div>}
      {keys && keys.length === 0 && <div className="empty-state">Пока никто не подключился</div>}
      {keys && keys.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Аккаунт</th>
              <th>Метка</th>
              <th>Подключён</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <td>{k.username}</td>
                <td>{k.label}</td>
                <td className="hint">{formatWhen(k.created_at * 1000)}</td>
                <td>
                  <button
                    className="btn small danger"
                    onClick={() => {
                      if (confirm(`Забрать доступ у ${k.username}?`)) api.del(`/api/hosting/keys/${k.id}`).then(load);
                    }}
                  >
                    Отозвать
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AgentCard() {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function load() {
    api.get('/api/hosting/agent-status').then(setStatus).catch(() => {});
  }

  useEffect(() => {
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);

  async function activate() {
    if (!confirm('Запустить сервер у себя из последней резервной копии? Делай это только если основной компьютер точно выключен.')) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/hosting/agent-activate', {});
      load();
    } catch (e) {
      setError(e.data?.error || 'Не удалось запустить резервную копию.');
    } finally {
      setBusy(false);
    }
  }

  if (!status?.configured) {
    return (
      <div className="card">
        <h3>Режим резервного хоста (на этой машине)</h3>
        <div className="empty-state">Ещё не настроено — нажми «Стать резервным хостом» выше.</div>
      </div>
    );
  }

  const canActivate = status.primaryReachable === false && status.cachedReady;

  return (
    <div className="card">
      <h3>Режим резервного хоста (на этой машине)</h3>
      <div className="hint" style={{ marginBottom: 12 }}>
        Если основной сервер недоступен и у тебя открыт лаунчер Minecraft, копия поднимется здесь
        автоматически, как только запустится сама игра — приложение для этого само включается при
        входе в Windows и продолжает следить за этим даже если окно панели закрыто (выйти можно
        через иконку в трее). Кнопка ниже — на случай, если хочешь запустить вручную, не дожидаясь этого.
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="row wrap" style={{ marginBottom: 10 }}>
        <span className="pill">
          <span className={`dot ${status.primaryReachable ? 'ok' : status.primaryReachable === false ? 'bad' : ''}`} />
          Основной сервер: {status.primaryReachable === null ? 'проверяю…' : status.primaryReachable ? 'на связи' : 'недоступен'}
        </span>
        <span className="pill">Копия готова: {status.cachedReady ? 'да' : 'нет'}</span>
        <span className="pill">Последний снимок: {formatWhen(status.lastSnapshotAt)}</span>
      </div>
      {status.primaryReachable === false && (
        <div className="error-banner" style={{ marginBottom: 12 }}>
          Основной компьютер не отвечает. Если ты уверен, что он выключен (а не просто временные
          проблемы сети), можно запустить сервер здесь из последней сохранённой копии.
        </div>
      )}
      <button className="btn primary" disabled={busy || !canActivate} onClick={activate}>
        Запустить у себя из резервной копии
      </button>
    </div>
  );
}
