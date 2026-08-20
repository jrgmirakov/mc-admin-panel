import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { useLiveSocket } from './useLiveSocket.js';

function UpdateBadge() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!window.electronAPI?.onUpdateStatus) return;
    return window.electronAPI.onUpdateStatus(setStatus);
  }, []);

  if (!status || status.state === 'checking' || status.state === 'up-to-date' || status.state === 'error') return null;

  if (status.state === 'downloading') {
    return <span className="pill">Скачиваю обновление… {status.percent}%</span>;
  }
  if (status.state === 'ready') {
    return (
      <button className="btn small primary" onClick={() => window.electronAPI.installUpdateNow()}>
        Обновление {status.version} готово — перезапустить
      </button>
    );
  }
  if (status.state === 'backend-down') {
    return (
      <span className="pill" style={{ background: 'var(--red, #ff5d7a)', color: '#1a0508' }}>
        Внутренний сервер панели не запускается — перезапусти приложение
      </span>
    );
  }
  return null;
}

const NAV_ITEMS = [
  { to: '/', label: 'Обзор', icon: '▣', section: null },
  { to: '/players', label: 'Игроки и модерация', icon: '⚔', section: 'players' },
  { to: '/world', label: 'Мир и геймплей', icon: '◉', section: 'world' },
  { to: '/map', label: 'Живая карта', icon: '⬢', capability: 'live-map' },
  { to: '/monitoring', label: 'Мониторинг и плагины', icon: '⚙', section: 'monitoring' },
  { to: '/console', label: 'Консоль', icon: '❯', section: 'monitoring' },
  { to: '/marketplace', label: 'Магазин плагинов', icon: '⛁', section: 'plugins' },
  { to: '/files', label: 'Файлы', icon: '▤', capability: 'file-manager' },
  { to: '/database', label: 'База данных', icon: '⛃', capability: 'database' },
  { to: '/extra', label: 'Доп', icon: '✦', capability: 'extra' },
  { to: '/settings', label: 'Настройки', icon: '☰', section: 'settings-or-server' },
  { to: '/hosting', label: 'Резервный хостинг', icon: '☁', section: 'hosting' },
  { to: '/users', label: 'Аккаунты панели', icon: '☺', section: 'admin' }
];

const EXTRA_CAPABILITIES = ['code-exec', 'ports', 'ddos-tools', 'scheduler'];

export default function Layout({ children }) {
  const { user, logout, hasSection, hasCapability } = useAuth();
  const { stats } = useLiveSocket(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  // Close the mobile drawer whenever the route changes (tapping a nav link should close it).
  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <div className="app-shell">
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <span className="spark" />
          Nova<span>Panel</span>
        </div>
        <nav>
          {NAV_ITEMS.filter((item) => {
            if (item.section === 'admin') return user.role === 'admin';
            if (item.section === 'settings-or-server') return hasSection('settings') || hasSection('server') || user.role === 'admin';
            if (item.capability === 'extra') return user.role === 'admin' || EXTRA_CAPABILITIES.some(hasCapability);
            if (item.capability) return hasCapability(item.capability);
            if (!item.section) return true;
            return hasSection(item.section);
          }).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
            >
              <span>{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div style={{ marginBottom: 8 }}>
            {user.username} <span style={{ opacity: 0.6 }}>({user.role === 'admin' ? 'админ' : 'модератор'})</span>
          </div>
          <button className="btn small" onClick={logout} style={{ width: '100%' }}>
            Выйти
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <button className="hamburger-btn" onClick={() => setMenuOpen(true)} aria-label="Меню">
            ☰
          </button>
          <div className="row">
            <UpdateBadge />
            {stats && (
              <>
                <span className="pill">
                  <span className={`dot ${stats.tps1m >= 18 ? 'ok' : stats.tps1m >= 14 ? '' : 'bad'}`} />
                  TPS {stats.tps1m}
                </span>
                <span className="pill">
                  {stats.online}/{stats.maxPlayers} онлайн
                </span>
                <span className="pill">
                  {stats.memUsedMb} / {stats.memMaxMb} MB
                </span>
              </>
            )}
            {!stats && (
              <span className="pill">
                <span className="dot bad" /> нет связи с сервером
              </span>
            )}
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
