import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useLiveSocket } from '../useLiveSocket.js';
import ConsoleView from '../ConsoleView.jsx';

function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('ru-RU');
}

export default function Console() {
  const { user } = useAuth();
  const { consoleLines, alerts } = useLiveSocket(true);
  const anticheatAlerts = alerts.filter((a) => a.source === 'anticheat');
  const xrayAlerts = alerts.filter((a) => a.source === 'xray');
  const dupeAlerts = alerts.filter((a) => a.source === 'dupe');
  const [history, setHistory] = useState([]);
  const [crashDiagnosis, setCrashDiagnosis] = useState(null);
  const [command, setCommand] = useState('');
  const [error, setError] = useState('');
  const [cmdHistory, setCmdHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api.get('/api/monitoring/console/history').then((res) => setHistory(res.lines || [])).catch(() => {});
    api.get('/api/settings/last-crash-diagnosis').then(setCrashDiagnosis).catch(() => {});
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [consoleLines, history]);

  async function sendCommand(e) {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd) return;
    try {
      await api.post('/api/monitoring/console/dispatch', { command: cmd });
      setCmdHistory((h) => [...h, cmd]);
      setHistoryIdx(-1);
      setCommand('');
    } catch {
      setError('Не удалось выполнить команду');
    }
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!cmdHistory.length) return;
      const nextIdx = historyIdx < 0 ? cmdHistory.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(nextIdx);
      setCommand(cmdHistory[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx < 0) return;
      const nextIdx = historyIdx + 1;
      if (nextIdx >= cmdHistory.length) {
        setHistoryIdx(-1);
        setCommand('');
      } else {
        setHistoryIdx(nextIdx);
        setCommand(cmdHistory[nextIdx]);
      }
    }
  }

  const allLines = [...history, ...consoleLines];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 100px)' }}>
      <div className="topbar">
        <h1>Консоль</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}

      {crashDiagnosis && (
        <div className="card" style={{ marginBottom: 12, borderColor: 'var(--orange, #ffb03c)' }}>
          <h3 style={{ marginTop: 0 }}>🩺 ИИ-диагностика последнего краша</h3>
          <div className="hint" style={{ marginBottom: 4 }}>{formatTime(crashDiagnosis.at)}, код выхода {crashDiagnosis.exitCode}</div>
          <div>{crashDiagnosis.summary}</div>
        </div>
      )}

      {xrayAlerts.length > 0 && (
        <div className="card" style={{ marginBottom: 12, maxHeight: 140, overflowY: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>X-Ray - подозрительная добыча алмазов</h3>
          {xrayAlerts
            .slice()
            .reverse()
            .map((a, i) => (
              <div key={i} className="hint" style={{ color: 'var(--red)', marginBottom: 4 }}>
                [{formatTime(a.at)}] <b>{a.player}</b> - {a.detail}
              </div>
            ))}
        </div>
      )}

      {dupeAlerts.length > 0 && (
        <div className="card" style={{ marginBottom: 12, maxHeight: 140, overflowY: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Возможный дюп/баг экономики</h3>
          {dupeAlerts
            .slice()
            .reverse()
            .map((a, i) => (
              <div key={i} className="hint" style={{ color: 'var(--red)', marginBottom: 4 }}>
                [{formatTime(a.at)}] <b>{a.player}</b> ({a.category}) - {a.detail}
              </div>
            ))}
        </div>
      )}

      {anticheatAlerts.length > 0 && (
        <div className="card" style={{ marginBottom: 12, maxHeight: 140, overflowY: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Античит - последние срабатывания</h3>
          {anticheatAlerts
            .slice()
            .reverse()
            .map((a, i) => (
              <div key={i} className="hint" style={{ color: 'var(--red)', marginBottom: 4 }}>
                [{formatTime(a.at)}] <b>{a.player}</b> - {a.check}: {a.detail} (балл {a.score})
              </div>
            ))}
        </div>
      )}

      <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="console" ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <ConsoleView lines={allLines.slice(-2000)} emptyText="Ждём вывод сервера..." />
        </div>
        {user.role === 'admin' ? (
          <form onSubmit={sendCommand} style={{ marginTop: 12 }}>
            <div className="row">
              <input
                ref={inputRef}
                type="text"
                placeholder="команда для консоли, без /  (↑/↓ — история)"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={onKeyDown}
                style={{ flex: 1, fontFamily: 'monospace' }}
              />
              <button className="btn primary" type="submit">
                Выполнить
              </button>
            </div>
          </form>
        ) : (
          <div className="hint" style={{ marginTop: 10 }}>
            Отправка команд в консоль доступна только администратору.
          </div>
        )}
      </div>
    </div>
  );
}
