import { useState } from 'react';
import { useAuth } from '../AuthContext.jsx';

export default function Setup() {
  const { setup } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (username.trim().length < 3) return setError('Логин должен быть не короче 3 символов');
    if (password.length < 8) return setError('Пароль должен быть не короче 8 символов');
    if (password !== password2) return setError('Пароли не совпадают');

    setLoading(true);
    try {
      await setup(username.trim(), password);
    } catch (err) {
      setError(err.data?.error === 'already-set-up' ? 'Администратор уже создан - обнови страницу' : 'Не удалось создать администратора');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-mark" />
        <h2>Nova Panel</h2>
        <div className="hint">Первый запуск - создай администратора панели</div>
        {error && <div className="error-banner">{error}</div>}
        <div className="field">
          <label>Логин</label>
          <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Пароль</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="field">
          <label>Пароль ещё раз</label>
          <input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
        </div>
        <button className="btn primary" type="submit" disabled={loading} style={{ width: '100%' }}>
          {loading ? 'Создаём...' : 'Создать администратора'}
        </button>
      </form>
    </div>
  );
}
