import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useLiveSocket } from '../useLiveSocket.js';
import ConsoleView from '../ConsoleView.jsx';
import ServerControlCard from '../ServerControlCard.jsx';

function fmtUptime(ms) {
  if (!ms) return '-';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${h}ч ${m}м`;
}

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function ActivityFeed({ playerEvents, alerts, auditLog }) {
  const items = [
    ...playerEvents.map((e) => ({
      at: e.at,
      kind: e.event === 'join' ? 'join' : 'quit',
      text: `${e.player} ${e.event === 'join' ? 'зашёл на сервер' : 'вышел с сервера'}`
    })),
    ...alerts.map((a) => ({
      at: a.at,
      kind: 'alert',
      text: `Античит: ${a.player} - ${a.check} (${a.detail})`
    })),
    ...auditLog.map((l) => ({
      at: l.created_at * 1000,
      kind: 'audit',
      text: `${l.username}: ${l.action}${l.detail && l.detail !== '{}' ? ' - ' + l.detail : ''}`
    }))
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);

  const dotClass = { join: 'ok', quit: '', alert: 'bad', audit: '' };

  return (
    <div className="card">
      <h3>Лента событий</h3>
      {items.length === 0 && <div className="empty-state">Пока тихо</div>}
      {items.map((it, i) => (
        <div key={i} className="row" style={{ gap: 8, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
          <span className={`dot ${dotClass[it.kind]}`} />
          <span className="hint" style={{ minWidth: 42 }}>
            {fmtTime(it.at)}
          </span>
          <span style={{ flex: 1, color: it.kind === 'alert' ? 'var(--red)' : undefined }}>{it.text}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { hasSection, user } = useAuth();
  const canMonitor = hasSection('monitoring');
  const canControlServer = hasSection('server');
  const { stats: liveStats, consoleLines, lastPlayerEvent, alerts } = useLiveSocket(canMonitor);
  const [initialStats, setInitialStats] = useState(null);
  const [error, setError] = useState('');
  const [playerEvents, setPlayerEvents] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [serverStatus, setServerStatus] = useState(null);

  function loadServerStatus() {
    if (canControlServer) {
      api.get('/api/server/status').then(setServerStatus).catch(() => {});
    }
  }

  useEffect(() => {
    if (!canMonitor) return;
    api
      .get('/api/monitoring/stats')
      .then(setInitialStats)
      .catch(() => setError('Не удалось получить данные сервера. Убедись, что Paper-плагин запущен и токен в .env совпадает.'));
  }, [canMonitor]);

  useEffect(() => {
    loadServerStatus();
    const id = setInterval(loadServerStatus, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canControlServer]);

  useEffect(() => {
    if (user?.role === 'admin') {
      api
        .get('/api/monitoring/audit-log?limit=15')
        .then(setAuditLog)
        .catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    if (!lastPlayerEvent) return;
    setPlayerEvents((prev) => [...prev.slice(-19), { ...lastPlayerEvent, at: Date.now() }]);
  }, [lastPlayerEvent]);

  const stats = liveStats || initialStats;

  return (
    <div>
      <div className="topbar">
        <h1>Обзор сервера</h1>
      </div>

      {canControlServer && <ServerControlCard status={serverStatus} onChanged={loadServerStatus} />}

      {!canMonitor && <div className="empty-state">У тебя нет доступа к разделу мониторинга.</div>}
      {canMonitor && error && !stats && <div className="error-banner">{error}</div>}

      {canMonitor && stats && (
        <div className="grid grid-4" style={{ marginBottom: 20 }}>
          <div className="card">
            <h3>TPS (1м / 5м / 15м)</h3>
            <div className="stat-value">{stats.tps1m}</div>
            <div className="stat-sub">
              5м: {stats.tps5m} · 15м: {stats.tps15m}
            </div>
          </div>
          <div className="card">
            <h3>Онлайн</h3>
            <div className="stat-value">
              {stats.online}/{stats.maxPlayers}
            </div>
            <div className="stat-sub">игроков на сервере</div>
          </div>
          <div className="card">
            <h3>Память</h3>
            <div className="stat-value">{stats.memUsedMb} MB</div>
            <div className="stat-sub">из {stats.memMaxMb} MB</div>
          </div>
          <div className="card">
            <h3>Аптайм</h3>
            <div className="stat-value">{fmtUptime(stats.uptimeMs)}</div>
            <div className="stat-sub">{stats.bukkitVersion || ''}</div>
          </div>
        </div>
      )}

      {canMonitor && (
        <div className="grid grid-2" style={{ alignItems: 'start', gap: 20 }}>
          <div className="card">
            <h3>Консоль (последние строки)</h3>
            <div className="console">
              <ConsoleView lines={consoleLines.slice(-40)} emptyText="Ждём вывод сервера..." />
            </div>
          </div>
          <ActivityFeed playerEvents={playerEvents} alerts={alerts} auditLog={auditLog} />
        </div>
      )}
    </div>
  );
}
