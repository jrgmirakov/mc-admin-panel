import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function CodeExecTab() {
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const res = await api.post('/api/extra/exec', { language, code });
      setResult(res);
    } catch (e) {
      setResult({ ok: false, stderr: e.data?.detail || 'Ошибка выполнения' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="hint" style={{ marginBottom: 12 }}>
        Код выполняется прямо на этой машине (не в игре) с таймаутом 15 сек. Для Java класс должен
        называться <code>Main</code>.
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <select value={language} onChange={(e) => setLanguage(e.target.value)}>
          <option value="python">Python</option>
          <option value="javascript">JavaScript (Node)</option>
          <option value="java">Java</option>
        </select>
        <button className="btn primary" disabled={busy} onClick={run}>
          {busy ? 'Выполняю...' : 'Выполнить'}
        </button>
      </div>
      <textarea
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder={language === 'java' ? 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}' : 'print("hi")'}
        style={{ width: '100%', height: 220, fontFamily: 'monospace', fontSize: 13, marginBottom: 12 }}
      />
      {result && (
        <div className="card">
          <div className={`badge ${result.ok ? 'online' : 'offline'}`}>{result.ok ? 'Успех' : 'Ошибка'}</div>
          {result.timedOut && <div className="hint" style={{ color: 'var(--red)' }}>Превышен таймаут (15 сек)</div>}
          <pre style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{result.stdout}</pre>
          {result.stderr && <pre style={{ whiteSpace: 'pre-wrap', color: 'var(--red)' }}>{result.stderr}</pre>}
        </div>
      )}
    </div>
  );
}

function PortsTab() {
  const [ports, setPorts] = useState(null);
  useEffect(() => {
    api.get('/api/extra/ports').then((res) => setPorts(res.ports)).catch(() => {});
  }, []);
  return (
    <div>
      <div className="hint" style={{ marginBottom: 12 }}>
        Порты, которые эта установка обычно использует. Открывать их наружу (проброс/Playit) — отдельный шаг вне панели.
      </div>
      <table>
        <thead>
          <tr>
            <th>Порт</th>
            <th>Назначение</th>
          </tr>
        </thead>
        <tbody>
          {ports?.map((p) => (
            <tr key={p.port}>
              <td>{p.port}</td>
              <td>{p.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DdosTab() {
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/api/extra/ddos-config').then(setCfg).catch(() => {});
  }, []);

  async function save() {
    const res = await api.post('/api/extra/ddos-config', cfg);
    setCfg(res);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return <div className="empty-state">Загрузка...</div>;

  return (
    <div>
      <div className="hint" style={{ marginBottom: 12 }}>
        Базовая защита на уровне плагина: ограничивает частоту подключений с одного IP. Это не заменяет
        защиту на уровне сети/провайдера от объёмных DDoS-атак — тут можно закрыть только простой спам
        подключениями.
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить
      </label>
      <div className="field">
        <label>Макс. попыток входа с одного IP в минуту</label>
        <input
          type="number"
          value={cfg.maxJoinsPerIpPerMinute}
          onChange={(e) => setCfg({ ...cfg, maxJoinsPerIpPerMinute: Number(e.target.value) })}
        />
      </div>
      <button className="btn primary" onClick={save}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function SchedulerTab() {
  const [tasks, setTasks] = useState(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('broadcast');
  const [message, setMessage] = useState('');
  const [interval, setIntervalMin] = useState(60);

  function load() {
    api.get('/api/extra/scheduler').then(setTasks).catch(() => {});
  }
  useEffect(load, []);

  async function create(e) {
    e.preventDefault();
    const payload = kind === 'run-command' ? { command: message } : { message };
    await api.post('/api/extra/scheduler', { name, kind, payload, intervalMinutes: interval });
    setName('');
    setMessage('');
    load();
  }

  return (
    <div>
      <form onSubmit={create} className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Новая задача</h3>
        <div className="field">
          <label>Название</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="field">
          <label>Тип</label>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="broadcast">Сообщение в чат</option>
            <option value="run-command">Команда в консоль</option>
            <option value="restart-server">Перезапуск сервера</option>
          </select>
        </div>
        {kind !== 'restart-server' && (
          <div className="field">
            <label>{kind === 'run-command' ? 'Команда' : 'Текст'}</label>
            <input value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
        )}
        <div className="field">
          <label>Каждые (минут)</label>
          <input type="number" value={interval} onChange={(e) => setIntervalMin(Number(e.target.value))} />
        </div>
        <button className="btn primary" type="submit">
          Добавить
        </button>
      </form>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Задачи</h3>
        {tasks?.map((t) => (
          <div key={t.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
            <span>
              {t.name} <span className="hint">({t.kind}, каждые {t.interval_minutes} мин)</span>
            </span>
            <div className="row">
              <button
                className="btn small"
                onClick={() => api.patch(`/api/extra/scheduler/${t.id}`, { enabled: !t.enabled }).then(load)}
              >
                {t.enabled ? 'Выключить' : 'Включить'}
              </button>
              <button className="btn small danger" onClick={() => api.del(`/api/extra/scheduler/${t.id}`).then(load)}>
                Удалить
              </button>
            </div>
          </div>
        ))}
        {tasks?.length === 0 && <div className="empty-state">Нет задач</div>}
      </div>
    </div>
  );
}

function NotificationsTab() {
  const [notif, setNotif] = useState(null);
  const [autoRestart, setAutoRestart] = useState(null);

  useEffect(() => {
    api.get('/api/extra/notifications').then(setNotif).catch(() => {});
    api.get('/api/extra/auto-restart').then(setAutoRestart).catch(() => {});
  }, []);

  if (!notif || !autoRestart) return <div className="empty-state">Загрузка...</div>;

  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Оповещения (Discord)</h3>
        <label className="row" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={notif.enabled} onChange={(e) => setNotif({ ...notif, enabled: e.target.checked })} />
          Включить (по умолчанию выключено)
        </label>
        <div className="field">
          <label>Discord webhook URL</label>
          <input value={notif.discordWebhookUrl} onChange={(e) => setNotif({ ...notif, discordWebhookUrl: e.target.value })} />
        </div>
        <label className="row" style={{ marginBottom: 6 }}>
          <input type="checkbox" checked={notif.onCrash} onChange={(e) => setNotif({ ...notif, onCrash: e.target.checked })} />
          При падении сервера
        </label>
        <label className="row" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={notif.onDangerousAction}
            onChange={(e) => setNotif({ ...notif, onDangerousAction: e.target.checked })}
          />
          При опасных действиях
        </label>
        <button className="btn primary" onClick={() => api.post('/api/extra/notifications', notif).then(setNotif)}>
          Сохранить
        </button>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Автоперезапуск</h3>
        <label className="row" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={autoRestart.enabled}
            onChange={(e) => setAutoRestart({ ...autoRestart, enabled: e.target.checked })}
          />
          Перезапускать сервер каждые
          <input
            type="number"
            style={{ width: 60 }}
            value={autoRestart.everyHours}
            onChange={(e) => setAutoRestart({ ...autoRestart, everyHours: Number(e.target.value) })}
          />
          часов (за минуту предупреждение в чат)
        </label>
        <button className="btn primary" onClick={() => api.post('/api/extra/auto-restart', autoRestart).then(setAutoRestart)}>
          Сохранить
        </button>
      </div>
    </div>
  );
}

const TABS = [
  { key: 'code', label: 'Код', capability: 'code-exec', Component: CodeExecTab },
  { key: 'ports', label: 'Порты', capability: 'ports', Component: PortsTab },
  { key: 'ddos', label: 'Защита от DDoS', capability: 'ddos-tools', Component: DdosTab },
  { key: 'scheduler', label: 'Планировщик', capability: 'scheduler', Component: SchedulerTab },
  { key: 'notify', label: 'Оповещения', capability: 'scheduler', Component: NotificationsTab }
];

export default function Extra() {
  const { hasCapability } = useAuth();
  const visible = TABS.filter((t) => hasCapability(t.capability));
  const [active, setActive] = useState(visible[0]?.key);
  const Active = visible.find((t) => t.key === active)?.Component;

  return (
    <div>
      <div className="topbar">
        <h1>Доп</h1>
      </div>
      <div className="tabs">
        {visible.map((t) => (
          <div key={t.key} className={`tab ${active === t.key ? 'active' : ''}`} onClick={() => setActive(t.key)}>
            {t.label}
          </div>
        ))}
      </div>
      {Active ? <Active /> : <div className="empty-state">Нет доступных разделов</div>}
    </div>
  );
}
