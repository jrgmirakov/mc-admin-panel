import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Database() {
  const [tables, setTables] = useState(null);
  const [active, setActive] = useState(null);
  const [data, setData] = useState(null);
  const [sql, setSql] = useState('');
  const [queryResult, setQueryResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/database/tables').then(setTables).catch(() => setError('Не удалось получить список таблиц'));
  }, []);

  function openTable(name) {
    setActive(name);
    setQueryResult(null);
    api
      .get(`/api/database/table/${name}`)
      .then(setData)
      .catch(() => setError(`Не удалось открыть таблицу ${name}`));
  }

  async function runQuery(e) {
    e.preventDefault();
    setError('');
    setActive(null);
    try {
      const res = await api.post('/api/database/query', { sql });
      setQueryResult(res.rows);
    } catch (e) {
      setError(e.data?.error === 'select-only' ? 'Только SELECT-запросы' : 'Ошибка запроса: ' + (e.data?.detail || ''));
    }
  }

  const shownRows = queryResult || data?.rows;
  const shownColumns = queryResult ? (queryResult[0] ? Object.keys(queryResult[0]) : []) : data?.columns;

  return (
    <div>
      <div className="topbar">
        <h1>База данных панели</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="hint" style={{ marginBottom: 16 }}>
        Это база самой панели (аккаунты, журнал действий, настройки) — не данные игрового мира. Запросы —
        только SELECT.
      </div>

      <form onSubmit={runQuery} className="row" style={{ marginBottom: 16 }}>
        <input
          type="text"
          placeholder="SELECT * FROM audit_log ORDER BY id DESC LIMIT 20"
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          style={{ flex: 1, fontFamily: 'monospace' }}
        />
        <button className="btn primary" type="submit">
          Выполнить
        </button>
      </form>

      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div className="card" style={{ minWidth: 200 }}>
          <h3 style={{ marginTop: 0 }}>Таблицы</h3>
          {!tables && <div className="empty-state">Загрузка...</div>}
          {tables?.map((t) => (
            <div
              key={t.name}
              className="row"
              style={{ justifyContent: 'space-between', padding: '6px 0', cursor: 'pointer' }}
              onClick={() => openTable(t.name)}
            >
              <span style={{ fontWeight: active === t.name ? 700 : 400 }}>{t.name}</span>
              <span className="hint">{t.rows}</span>
            </div>
          ))}
        </div>

        <div className="card" style={{ flex: 1, overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>{queryResult ? 'Результат запроса' : active || 'Выбери таблицу'}</h3>
          {shownRows && shownColumns && (
            <table>
              <thead>
                <tr>
                  {shownColumns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row, i) => (
                  <tr key={i}>
                    {shownColumns.map((c) => (
                      <td key={c} style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {String(row[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!shownRows && <div className="empty-state">Нет данных для показа</div>}
        </div>
      </div>
    </div>
  );
}
