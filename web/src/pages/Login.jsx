import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { getApiBase, setApiBase } from '../api.js';

export default function Login() {
  const { user, login, ready, needsSetup } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAddress, setShowAddress] = useState(false);
  const [address, setAddress] = useState(getApiBase());

  if (!ready) return null;
  if (user) return <Navigate to="/" replace />;
  if (needsSetup) return <Navigate to="/setup" replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
    } catch (err) {
      if (err.status === 401) {
        setError('Неверный логин или пароль');
      } else if (err.status === 429) {
        const secs = err.data?.retryAfterSeconds || 60;
        setError(`Слишком много неудачных попыток. Попробуй снова через ${Math.ceil(secs / 60)} мин.`);
      } else {
        setError(
          `Не удалось связаться с панелью по адресу ${getApiBase()}. Если это не твой сервер - открой "Адрес панели" ниже и впиши правильный.`
        );
      }
    } finally {
      setLoading(false);
    }
  }

  function saveAddress(e) {
    e.preventDefault();
    if (!address.trim()) return;
    setApiBase(address);
    window.location.reload();
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-mark" />
        <h2>Nova Panel</h2>
        <div className="hint">Админ-панель Minecraft-сервера</div>
        {error && <div className="error-banner">{error}</div>}
        <div className="field">
          <label>Логин</label>
          <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Пароль</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn primary" type="submit" disabled={loading} style={{ width: '100%' }}>
          {loading ? 'Входим...' : 'Войти'}
        </button>

        <button
          type="button"
          className="btn small"
          style={{ width: '100%', marginTop: 12, background: 'transparent' }}
          onClick={() => setShowAddress((v) => !v)}
        >
          {showAddress ? 'Скрыть адрес панели' : 'Адрес панели'}
        </button>

        {showAddress && (
          <div style={{ marginTop: 10 }}>
            <div className="hint" style={{ marginBottom: 8 }}>
              Сейчас: <code>{getApiBase()}</code>. Если входишь на чужой сервер (не свой), впиши сюда его
              адрес (например, playit.gg-туннель владельца) и сохрани.
            </div>
            <div className="field">
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="http://example.playit.gg:12345"
              />
            </div>
            <button className="btn small primary" style={{ width: '100%' }} onClick={saveAddress}>
              Сохранить и перезайти
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
