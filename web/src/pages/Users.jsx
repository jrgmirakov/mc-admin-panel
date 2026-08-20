import { useEffect, useState } from 'react';
import { api } from '../api.js';

const SECTIONS = [
  { key: 'players', label: 'Игроки' },
  { key: 'world', label: 'Мир' },
  { key: 'economy', label: 'Экономика' },
  { key: 'permissions', label: 'Права' },
  { key: 'monitoring', label: 'Мониторинг' },
  { key: 'plugins', label: 'Плагины' },
  { key: 'server', label: 'Запуск/остановка сервера' },
  { key: 'settings', label: 'Настройки (server.properties)' },
  { key: 'hosting', label: 'Резервный хостинг' }
];

// Finer than sections - each of these is individually powerful enough that "has server access"
// shouldn't automatically imply it. Kept separate so an owner can e.g. give someone file-manager
// access without also handing them arbitrary code execution.
const CAPABILITIES = [
  { key: 'code-exec', label: 'Выполнение кода (Python/JS/Java)' },
  { key: 'file-manager', label: 'Файловый менеджер' },
  { key: 'ftp-sftp', label: 'FTP/SFTP доступ' },
  { key: 'database', label: 'База данных панели' },
  { key: 'api-tokens', label: 'API-токены' },
  { key: 'ddos-tools', label: 'Защита от DDoS' },
  { key: 'ports', label: 'Управление портами' },
  { key: 'scheduler', label: 'Планировщик задач' },
  { key: 'ai-moderation', label: 'ИИ-модерация чата' },
  { key: 'live-map', label: 'Живая карта' }
];

export default function Users() {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  function load() {
    api
      .get('/api/users')
      .then(setUsers)
      .catch(() => setError('Не удалось получить список аккаунтов'));
  }

  useEffect(load, []);

  return (
    <div>
      <div className="topbar">
        <h1>Аккаунты панели</h1>
        <button className="btn primary" onClick={() => setCreating(true)}>
          + Новый аккаунт
        </button>
      </div>
      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        {!users && <div className="empty-state">Загрузка...</div>}
        {users && (
          <table>
            <thead>
              <tr>
                <th>Логин</th>
                <th>Роль</th>
                <th>Разделы</th>
                <th>Ник в игре</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <UserRow key={u.id} user={u} onChanged={load} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && <CreateUserModal onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
}

function UserRow({ user, onChanged }) {
  const [editingSections, setEditingSections] = useState(false);
  const [sections, setSections] = useState(user.sections);
  const [capabilities, setCapabilities] = useState(user.capabilities || []);
  const [linkName, setLinkName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function saveSections() {
    setBusy(true);
    try {
      await api.patch(`/api/users/${user.id}`, { sections, capabilities });
      setEditingSections(false);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function link() {
    if (!linkName.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/users/${user.id}/link`, { mcName: linkName.trim() });
      setLinkName('');
      onChanged();
    } catch {
      setError('Игрок не найден (заходил ли он на сервер хотя бы раз?)');
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr>
      <td>{user.username}</td>
      <td>{user.role === 'admin' ? 'админ' : 'модератор'}</td>
      <td>
        {user.role === 'admin' ? (
          <span className="hint">все</span>
        ) : editingSections ? (
          <div>
            <div className="hint" style={{ marginBottom: 4 }}>Разделы</div>
            <div className="row wrap" style={{ marginBottom: 8 }}>
              {SECTIONS.map((s) => (
                <label key={s.key} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={sections.includes(s.key)}
                    onChange={(e) =>
                      setSections((prev) => (e.target.checked ? [...prev, s.key] : prev.filter((x) => x !== s.key)))
                    }
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <div className="hint" style={{ marginBottom: 4 }}>Отдельные возможности</div>
            <div className="row wrap" style={{ marginBottom: 6 }}>
              {CAPABILITIES.map((c) => (
                <label key={c.key} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={capabilities.includes(c.key)}
                    onChange={(e) =>
                      setCapabilities((prev) => (e.target.checked ? [...prev, c.key] : prev.filter((x) => x !== c.key)))
                    }
                  />
                  {c.label}
                </label>
              ))}
            </div>
            <button className="btn small primary" disabled={busy} onClick={saveSections}>
              Сохранить
            </button>
          </div>
        ) : (
          <span onClick={() => setEditingSections(true)} style={{ cursor: 'pointer' }} className="hint">
            {user.sections.join(', ') || 'нет доступа'}
            {user.capabilities?.length ? ` + ${user.capabilities.length} доп.` : ''} ✎
          </span>
        )}
      </td>
      <td>
        {user.linkedMcName ? (
          <span className="badge online">{user.linkedMcName}</span>
        ) : (
          <div className="row">
            <input
              type="text"
              placeholder="ник"
              style={{ width: 100 }}
              value={linkName}
              onChange={(e) => setLinkName(e.target.value)}
            />
            <button className="btn small" disabled={busy} onClick={link}>
              Привязать
            </button>
          </div>
        )}
        {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
      </td>
      <td>
        <button
          className="btn small danger"
          onClick={() => {
            if (confirm(`Удалить аккаунт ${user.username}?`)) api.del(`/api/users/${user.id}`).then(onChanged);
          }}
        >
          Удалить
        </button>
      </td>
    </tr>
  );
}

function CreateUserModal({ onClose, onCreated }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('moderator');
  const [sections, setSections] = useState([]);
  const [capabilities, setCapabilities] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/users', { username, password, role, sections, capabilities });
      onCreated();
      onClose();
    } catch (err) {
      setError(err.data?.error === 'username-taken' ? 'Такой логин уже занят' : 'Не удалось создать аккаунт');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()} style={{ width: 380 }}>
        <button className="btn small drawer-close" onClick={onClose}>
          ✕
        </button>
        <h2 style={{ marginTop: 0 }}>Новый аккаунт</h2>
        {error && <div className="error-banner">{error}</div>}
        <form onSubmit={submit}>
          <div className="field">
            <label>Логин</label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div className="field">
            <label>Пароль</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div className="field">
            <label>Роль</label>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="moderator">Модератор</option>
              <option value="admin">Администратор</option>
            </select>
          </div>
          {role === 'moderator' && (
            <>
              <div className="field">
                <label>Доступные разделы</label>
                <div className="row wrap">
                  {SECTIONS.map((s) => (
                    <label key={s.key} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={sections.includes(s.key)}
                        onChange={(e) =>
                          setSections((prev) => (e.target.checked ? [...prev, s.key] : prev.filter((x) => x !== s.key)))
                        }
                      />
                      {s.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Отдельные возможности</label>
                <div className="row wrap">
                  {CAPABILITIES.map((c) => (
                    <label key={c.key} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={capabilities.includes(c.key)}
                        onChange={(e) =>
                          setCapabilities((prev) => (e.target.checked ? [...prev, c.key] : prev.filter((x) => x !== c.key)))
                        }
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
          <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            Создать
          </button>
        </form>
      </div>
    </div>
  );
}
