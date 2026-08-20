import { useState } from 'react';
import { api } from './api.js';

export default function ServerControlCard({ status, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function act(path) {
    setBusy(true);
    setError('');
    try {
      await api.post(path);
      setTimeout(onChanged, 1000);
    } catch (e) {
      setError(e.data?.error === 'not-configured' ? 'Путь к серверу не настроен (MC_SERVER_DIR в .env бэкенда).' : 'Действие не удалось.');
    } finally {
      setBusy(false);
    }
  }

  const online = status?.online;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>Управление сервером</h3>
        <span className="pill">
          <span className={`dot ${online ? 'ok' : 'bad'}`} />
          {online ? 'онлайн' : status?.booting ? 'запускается…' : 'офлайн'}
        </span>
      </div>
      {error && <div className="error-banner" style={{ marginTop: 10 }}>{error}</div>}
      <div className="row wrap" style={{ marginTop: 14 }}>
        <button className="btn primary small" disabled={busy || online} onClick={() => act('/api/server/start')}>
          Запустить
        </button>
        <button className="btn small danger" disabled={busy || !online} onClick={() => act('/api/server/stop')}>
          Остановить
        </button>
        <button className="btn small" disabled={busy || !online} onClick={() => act('/api/server/restart')}>
          Перезапустить
        </button>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>
        Перед остановкой/перезапуском в игровой чат придёт предупреждение за 10 секунд.
      </div>
    </div>
  );
}
