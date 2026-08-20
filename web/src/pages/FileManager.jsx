import { useEffect, useRef, useState } from 'react';
import { api, getApiBase, getToken } from '../api.js';

function formatSize(n) {
  if (n < 1024) return n + ' Б';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' КБ';
  return (n / 1024 / 1024).toFixed(1) + ' МБ';
}

export default function FileManager() {
  const [cwd, setCwd] = useState('');
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [editContent, setEditContent] = useState('');
  const fileInputRef = useRef(null);

  function load(p) {
    api
      .get(`/api/files/list?path=${encodeURIComponent(p)}`)
      .then((res) => {
        setEntries(res.entries);
        setCwd(res.path);
      })
      .catch((e) => setError(e.data?.error === 'MC_SERVER_DIR-not-configured' ? 'MC_SERVER_DIR не настроен в .env бэкенда' : 'Не удалось открыть папку'));
  }

  useEffect(() => load(''), []);

  function go(entry) {
    if (entry.isDir) load(cwd ? `${cwd}/${entry.name}` : entry.name);
    else openEditor(entry);
  }

  function up() {
    const parts = cwd.split('/').filter(Boolean);
    parts.pop();
    load(parts.join('/'));
  }

  async function openEditor(entry) {
    setError('');
    const p = cwd ? `${cwd}/${entry.name}` : entry.name;
    try {
      const res = await api.get(`/api/files/read?path=${encodeURIComponent(p)}`);
      setEditing(p);
      setEditContent(res.content);
    } catch (e) {
      setError(e.data?.error === 'file-too-large-to-edit' ? 'Файл слишком большой для редактирования в браузере' : 'Не удалось открыть файл');
    }
  }

  async function save() {
    await api.post('/api/files/write', { path: editing, content: editContent });
    setEditing(null);
    load(cwd);
  }

  async function del(entry) {
    if (!confirm(`Удалить ${entry.name}?`)) return;
    const p = cwd ? `${cwd}/${entry.name}` : entry.name;
    await api.del(`/api/files?path=${encodeURIComponent(p)}`);
    load(cwd);
  }

  function download(entry) {
    const p = cwd ? `${cwd}/${entry.name}` : entry.name;
    const url = `${getApiBase()}/api/files/download?path=${encodeURIComponent(p)}`;
    fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = entry.name;
        a.click();
      });
  }

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    const p = cwd ? `${cwd}/${file.name}` : file.name;
    try {
      await api.post('/api/files/upload', { path: p, contentBase64: base64 });
      load(cwd);
    } catch {
      setError('Не удалось загрузить файл (возможно, слишком большой)');
    }
    e.target.value = '';
  }

  async function newFolder() {
    const name = prompt('Имя папки');
    if (!name) return;
    await api.post('/api/files/mkdir', { path: cwd ? `${cwd}/${name}` : name });
    load(cwd);
  }

  return (
    <div>
      <div className="topbar">
        <h1>Файлы</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="hint" style={{ marginBottom: 12 }}>
        Прямой FTP/SFTP-сервер сознательно не поднимаю — это новый открытый порт и отдельная система
        авторизации на уже доступной из интернета машине. Этот файловый менеджер даёт то же самое (просмотр,
        редактирование, загрузка/выгрузка) через уже защищённое API панели.
      </div>

      <div className="row" style={{ marginBottom: 12, alignItems: 'center' }}>
        <button className="btn small" onClick={up} disabled={!cwd}>
          ⬆ Вверх
        </button>
        <span className="hint">/{cwd}</span>
        <div style={{ flex: 1 }} />
        <button className="btn small" onClick={newFolder}>
          + Папка
        </button>
        <button className="btn small primary" onClick={() => fileInputRef.current?.click()}>
          Загрузить файл
        </button>
        <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={upload} />
      </div>

      <div className="card">
        {!entries && <div className="empty-state">Загрузка...</div>}
        {entries && (
          <table>
            <thead>
              <tr>
                <th>Имя</th>
                <th>Размер</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.name}>
                  <td style={{ cursor: 'pointer' }} onClick={() => go(e)}>
                    {e.isDir ? '📁' : '📄'} {e.name}
                  </td>
                  <td className="hint">{e.isDir ? '' : formatSize(e.size)}</td>
                  <td>
                    {!e.isDir && (
                      <button className="btn small" onClick={() => download(e)}>
                        Скачать
                      </button>
                    )}
                    <button className="btn small danger" onClick={() => del(e)}>
                      Удалить
                    </button>
                  </td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={3} className="empty-state">
                    Пусто
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <div className="drawer-backdrop" onClick={() => setEditing(null)}>
          <div className="drawer" style={{ width: 700 }} onClick={(e) => e.stopPropagation()}>
            <button className="btn small drawer-close" onClick={() => setEditing(null)}>
              Закрыть
            </button>
            <h3>{editing}</h3>
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              style={{ width: '100%', height: 400, fontFamily: 'monospace', fontSize: 13 }}
            />
            <button className="btn primary" style={{ marginTop: 10 }} onClick={save}>
              Сохранить
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
