import { useEffect, useState } from 'react';
import { api } from '../api.js';

const DIFFICULTIES = ['PEACEFUL', 'EASY', 'NORMAL', 'HARD'];

export default function World() {
  const [worlds, setWorlds] = useState(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);

  function load() {
    api
      .get('/api/world')
      .then(setWorlds)
      .catch(() => setError('Не удалось получить список миров.'));
  }

  useEffect(load, []);

  return (
    <div>
      <div className="topbar">
        <h1>Мир и геймплей</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      {!worlds && !error && <div className="empty-state">Загрузка...</div>}

      <div className="grid grid-2">
        {worlds?.map((w) => (
          <WorldCard
            key={w.name}
            world={w}
            expanded={expanded === w.name}
            onToggle={() => setExpanded(expanded === w.name ? null : w.name)}
            onChanged={load}
          />
        ))}
      </div>
    </div>
  );
}

function WorldCard({ world, expanded, onToggle, onChanged }) {
  const [busy, setBusy] = useState(false);

  async function act(fn) {
    setBusy(true);
    try {
      await fn();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>
          {world.name} <span className="hint">({world.environment})</span>
        </h3>
        <button className="btn small" onClick={onToggle}>
          {expanded ? 'Свернуть' : 'Настройки'}
        </button>
      </div>
      <div className="row wrap" style={{ margin: '12px 0' }}>
        <span className="pill">{world.players} игроков</span>
        <span className="pill">{world.difficulty}</span>
        <span className="pill">{world.pvp ? 'PVP вкл' : 'PVP выкл'}</span>
        <span className="pill">{world.storm ? 'дождь' : 'ясно'}</span>
      </div>

      {expanded && (
        <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <div className="field">
            <label>Сложность</label>
            <select
              value={world.difficulty}
              disabled={busy}
              onChange={(e) => act(() => api.post(`/api/world/${world.name}/difficulty`, { value: e.target.value }))}
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>PVP</label>
            <button
              className="btn"
              disabled={busy}
              onClick={() => act(() => api.post(`/api/world/${world.name}/pvp`, { enabled: !world.pvp }))}
            >
              {world.pvp ? 'Выключить PVP' : 'Включить PVP'}
            </button>
          </div>

          <div className="field">
            <label>Погода</label>
            <div className="row wrap">
              <button className="btn small" disabled={busy} onClick={() => act(() => api.post(`/api/world/${world.name}/weather`, { storm: false, thunder: false }))}>
                Ясно
              </button>
              <button className="btn small" disabled={busy} onClick={() => act(() => api.post(`/api/world/${world.name}/weather`, { storm: true, thunder: false }))}>
                Дождь
              </button>
              <button className="btn small" disabled={busy} onClick={() => act(() => api.post(`/api/world/${world.name}/weather`, { storm: true, thunder: true }))}>
                Гроза
              </button>
            </div>
          </div>

          <div className="field">
            <label>Время</label>
            <div className="row wrap">
              {['day', 'noon', 'night', 'midnight'].map((p) => (
                <button key={p} className="btn small" disabled={busy} onClick={() => act(() => api.post(`/api/world/${world.name}/time`, { preset: p }))}>
                  {p}
                </button>
              ))}
            </div>
          </div>

          <GameRules worldName={world.name} busy={busy} act={act} />
        </div>
      )}
    </div>
  );
}

function GameRules({ worldName, busy, act }) {
  const [rules, setRules] = useState(null);
  const [error, setError] = useState('');

  function load() {
    api
      .get(`/api/world/${worldName}/gamerules`)
      .then(setRules)
      .catch(() => setError('Не удалось получить геймрулы'));
  }

  useEffect(load, [worldName]);

  if (error) return <div className="error-banner">{error}</div>;
  if (!rules) return null;

  const entries = Object.entries(rules).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="field">
      <label>Gamerules</label>
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        <table>
          <tbody>
            {entries.map(([rule, value]) => (
              <tr key={rule}>
                <td style={{ width: '55%' }}>{rule}</td>
                <td>
                  {typeof value === 'boolean' ? (
                    <button
                      className="btn small"
                      disabled={busy}
                      onClick={() =>
                        act(() => api.post(`/api/world/${worldName}/gamerule`, { rule, value: String(!value) })).then(load)
                      }
                    >
                      {String(value)}
                    </button>
                  ) : (
                    <NumericRule worldName={worldName} rule={rule} value={value} busy={busy} act={act} onSaved={load} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NumericRule({ worldName, rule, value, busy, act, onSaved }) {
  const [v, setV] = useState(value);
  return (
    <div className="row">
      <input type="text" style={{ width: 90 }} value={v} onChange={(e) => setV(e.target.value)} />
      <button
        className="btn small"
        disabled={busy}
        onClick={() => act(() => api.post(`/api/world/${worldName}/gamerule`, { rule, value: String(v) })).then(onSaved)}
      >
        OK
      </button>
    </div>
  );
}
