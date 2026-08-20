import { useEffect, useState } from 'react';
import { api } from '../api.js';
import PlayerDrawer from './PlayerDrawer.jsx';

export default function Players() {
  const [online, setOnline] = useState([]);
  const [lists, setLists] = useState(null);
  const [listTab, setListTab] = useState('banned');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  function load() {
    api
      .get('/api/players/online')
      .then(setOnline)
      .catch(() => setError('Не удалось получить список игроков.'));
  }

  function loadLists() {
    api.get('/api/players/lists').then(setLists).catch(() => {});
  }

  useEffect(() => {
    load();
    loadLists();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, []);

  async function quickUnban(name) {
    await api.post(`/api/players/${name}/unban`);
    loadLists();
  }
  async function quickUnwhitelist(name) {
    await api.post(`/api/players/${name}/whitelist`, { add: false });
    loadLists();
  }
  async function quickDeop(name) {
    await api.post(`/api/players/${name}/op`, { op: false });
    loadLists();
  }

  return (
    <div>
      <div className="topbar">
        <h1>Игроки и модерация</h1>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <h3>Поиск игрока (онлайн или офлайн)</h3>
        <div className="row">
          <input
            type="text"
            placeholder="Ник игрока"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && search.trim()) setSelected(search.trim());
            }}
          />
          <button className="btn primary" disabled={!search.trim()} onClick={() => setSelected(search.trim())}>
            Открыть
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3>Сейчас онлайн ({online.length})</h3>
        {online.length === 0 && <div className="empty-state">Никого нет онлайн</div>}
        {online.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Ник</th>
                <th>Мир</th>
                <th>HP</th>
                <th>Режим</th>
                <th>Пинг</th>
              </tr>
            </thead>
            <tbody>
              {online.map((p) => (
                <tr key={p.uuid} className="clickable" onClick={() => setSelected(p.name)}>
                  <td>
                    {p.name} {p.op && <span className="badge op">OP</span>}
                  </td>
                  <td>{p.world}</td>
                  <td>{Math.round(p.health)}</td>
                  <td>{p.gameMode}</td>
                  <td>{p.ping} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>Списки сервера</h3>
        <div className="tabs">
          <div className={`tab ${listTab === 'banned' ? 'active' : ''}`} onClick={() => setListTab('banned')}>
            Забанены {lists ? `(${lists.banned.length})` : ''}
          </div>
          <div className={`tab ${listTab === 'whitelisted' ? 'active' : ''}`} onClick={() => setListTab('whitelisted')}>
            Вайтлист {lists ? `(${lists.whitelisted.length})` : ''}
          </div>
          <div className={`tab ${listTab === 'ops' ? 'active' : ''}`} onClick={() => setListTab('ops')}>
            OP {lists ? `(${lists.ops.length})` : ''}
          </div>
        </div>

        {!lists && <div className="empty-state">Загрузка...</div>}

        {lists && listTab === 'banned' && (
          lists.banned.length === 0 ? (
            <div className="empty-state">Никто не забанен</div>
          ) : (
            <table>
              <thead>
                <tr><th>Ник</th><th>Причина</th><th>Истекает</th><th></th></tr>
              </thead>
              <tbody>
                {lists.banned.map((b) => (
                  <tr key={b.name}>
                    <td className="clickable" onClick={() => setSelected(b.name)}>{b.name}</td>
                    <td>{b.reason}</td>
                    <td>{b.expires ? new Date(b.expires).toLocaleString('ru-RU') : 'навсегда'}</td>
                    <td><button className="btn small" onClick={() => quickUnban(b.name)}>Разбанить</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {lists && listTab === 'whitelisted' && (
          lists.whitelisted.length === 0 ? (
            <div className="empty-state">Вайтлист пуст</div>
          ) : (
            <table>
              <thead><tr><th>Ник</th><th></th></tr></thead>
              <tbody>
                {lists.whitelisted.map((name) => (
                  <tr key={name}>
                    <td className="clickable" onClick={() => setSelected(name)}>{name}</td>
                    <td><button className="btn small" onClick={() => quickUnwhitelist(name)}>Убрать</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {lists && listTab === 'ops' && (
          lists.ops.length === 0 ? (
            <div className="empty-state">Нет операторов</div>
          ) : (
            <table>
              <thead><tr><th>Ник</th><th></th></tr></thead>
              <tbody>
                {lists.ops.map((name) => (
                  <tr key={name}>
                    <td className="clickable" onClick={() => setSelected(name)}>{name}</td>
                    <td><button className="btn small" onClick={() => quickDeop(name)}>Забрать OP</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>

      {selected && (
        <PlayerDrawer
          name={selected}
          onClose={() => {
            setSelected(null);
            loadLists();
          }}
        />
      )}
    </div>
  );
}
