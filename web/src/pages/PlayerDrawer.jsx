import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function PlayerDrawer({ name, onClose }) {
  const { hasSection } = useAuth();
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('mod');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function reload() {
    api
      .get(`/api/players/${encodeURIComponent(name)}`)
      .then(setDetail)
      .catch(() => setError('Не удалось загрузить данные игрока'));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  async function act(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      reload();
    } catch (e) {
      setError(e.data?.error || 'Ошибка операции');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <button className="btn small drawer-close" onClick={onClose}>
          ✕
        </button>
        <h2 style={{ marginTop: 0 }}>{name}</h2>
        {error && <div className="error-banner">{error}</div>}
        {detail && (
          <div className="row wrap" style={{ marginBottom: 16 }}>
            <span className={`badge ${detail.online ? 'online' : 'offline'}`}>{detail.online ? 'онлайн' : 'офлайн'}</span>
            {detail.op && <span className="badge op">OP</span>}
            {detail.banned && <span className="badge banned">бан</span>}
            {detail.whitelisted && <span className="badge online">вайтлист</span>}
            {detail.muted && <span className="badge banned">мут</span>}
          </div>
        )}

        <div className="tabs">
          <div className={`tab ${tab === 'mod' ? 'active' : ''}`} onClick={() => setTab('mod')}>
            Модерация
          </div>
          <div className={`tab ${tab === 'inv' ? 'active' : ''}`} onClick={() => setTab('inv')}>
            Инвентарь
          </div>
          {hasSection('economy') && (
            <div className={`tab ${tab === 'eco' ? 'active' : ''}`} onClick={() => setTab('eco')}>
              Экономика
            </div>
          )}
          {hasSection('permissions') && (
            <div className={`tab ${tab === 'perm' ? 'active' : ''}`} onClick={() => setTab('perm')}>
              Права
            </div>
          )}
        </div>

        {tab === 'mod' && (
          <ModerationTab detail={detail} busy={busy} act={act} name={name} />
        )}
        {tab === 'inv' && <InventoryTab busy={busy} act={act} name={name} online={detail?.online} />}
        {tab === 'eco' && hasSection('economy') && <EconomyTab detail={detail} busy={busy} act={act} name={name} />}
        {tab === 'perm' && hasSection('permissions') && <PermissionsTab name={name} busy={busy} act={act} />}
      </div>
    </div>
  );
}

function ModerationTab({ detail, busy, act, name }) {
  const [reason, setReason] = useState('Нарушение правил');
  const [minutes, setMinutes] = useState('');
  const [teleportTo, setTeleportTo] = useState('');

  return (
    <div>
      <div className="field">
        <label>Причина</label>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button
          className="btn"
          disabled={busy || !detail?.online}
          onClick={() => act(() => api.post(`/api/players/${name}/kick`, { reason }))}
        >
          Кикнуть
        </button>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="number"
            placeholder="минут (пусто = навсегда)"
            style={{ width: 170 }}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
          <button
            className="btn danger"
            disabled={busy}
            onClick={() =>
              act(() =>
                api.post(`/api/players/${name}/ban`, {
                  reason,
                  minutes: minutes ? Number(minutes) : undefined
                })
              )
            }
          >
            Забанить
          </button>
        </div>
        <button className="btn" disabled={busy} onClick={() => act(() => api.post(`/api/players/${name}/unban`))}>
          Разбанить
        </button>
      </div>

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button
          className="btn"
          disabled={busy}
          onClick={() => act(() => api.post(`/api/players/${name}/whitelist`, { add: !detail?.whitelisted }))}
        >
          {detail?.whitelisted ? 'Убрать из вайтлиста' : 'Добавить в вайтлист'}
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => act(() => api.post(`/api/players/${name}/op`, { op: !detail?.op }))}
        >
          {detail?.op ? 'Забрать OP' : 'Выдать OP'}
        </button>
      </div>

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button className="btn small" disabled={busy || !detail?.online} onClick={() => act(() => api.post(`/api/players/${name}/heal`))}>
          Вылечить + накормить
        </button>
        <button
          className="btn small"
          disabled={busy}
          onClick={() => act(() => api.post(`/api/players/${name}/mute`, { muted: !detail?.muted }))}
        >
          {detail?.muted ? 'Снять мут' : 'Замутить'}
        </button>
      </div>

      <div className="field">
        <label>Режим игры</label>
        <div className="row wrap">
          {['SURVIVAL', 'CREATIVE', 'ADVENTURE', 'SPECTATOR'].map((mode) => (
            <button
              key={mode}
              className="btn small"
              disabled={busy || !detail?.online}
              onClick={() => act(() => api.post(`/api/players/${name}/gamemode`, { mode }))}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Телепортировать к игроку</label>
        <div className="row">
          <input type="text" placeholder="ник цели" value={teleportTo} onChange={(e) => setTeleportTo(e.target.value)} />
          <button
            className="btn"
            disabled={busy || !detail?.online || !teleportTo}
            onClick={() => act(() => api.post(`/api/players/${name}/teleport`, { toPlayer: teleportTo }))}
          >
            ТП
          </button>
        </div>
        {!detail?.online && <div className="hint">Игрок офлайн - телепорт недоступен.</div>}
      </div>
    </div>
  );
}

function InventoryTab({ busy, act, name, online }) {
  const [items, setItems] = useState(null);
  const [material, setMaterial] = useState('DIAMOND');
  const [amount, setAmount] = useState(1);
  const [error, setError] = useState('');

  function load() {
    api
      .get(`/api/players/${name}/inventory`)
      .then((res) => setItems(res.items || []))
      .catch(() => setError('Не удалось получить инвентарь (игрок офлайн?)'));
  }

  useEffect(() => {
    if (online) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, online]);

  if (!online) return <div className="empty-state">Инвентарь доступен только для игроков онлайн.</div>;

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      <div className="field">
        <label>Выдать предмет (материал ванильный, напр. DIAMOND, IRON_INGOT)</label>
        <div className="row">
          <input type="text" value={material} onChange={(e) => setMaterial(e.target.value.toUpperCase())} />
          <input type="number" style={{ width: 80 }} value={amount} min={1} onChange={(e) => setAmount(e.target.value)} />
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => act(() => api.post(`/api/players/${name}/inventory/give`, { material, amount: Number(amount) })).then(load)}
          >
            Выдать
          </button>
        </div>
      </div>
      <button
        className="btn danger small"
        disabled={busy}
        onClick={() => act(() => api.post(`/api/players/${name}/inventory/clear`)).then(load)}
      >
        Очистить инвентарь
      </button>

      <h3 style={{ marginTop: 18 }}>Предметы</h3>
      {(!items || items.length === 0) && <div className="empty-state">Пусто</div>}
      {items && items.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Слот</th>
              <th>Материал</th>
              <th>Кол-во</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.slot}>
                <td>{it.slot}</td>
                <td>{it.material}</td>
                <td>{it.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function EconomyTab({ detail, busy, act, name }) {
  const [amount, setAmount] = useState(detail?.balance ?? 0);

  useEffect(() => {
    setAmount(detail?.balance ?? 0);
  }, [detail?.balance]);

  return (
    <div>
      <div className="stat-value">{detail?.balance ?? '-'}</div>
      <div className="stat-sub" style={{ marginBottom: 16 }}>
        текущий баланс
      </div>
      <div className="field">
        <label>Установить баланс</label>
        <div className="row">
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => act(() => api.post(`/api/players/${name}/balance`, { amount: Number(amount) }))}
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );
}

function PermissionsTab({ name, busy, act }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');

  function load() {
    api
      .get(`/api/players/${name}/groups`)
      .then(setData)
      .catch(() => setError('LuckPerms недоступен или игрок не найден'));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  if (error) return <div className="error-banner">{error}</div>;
  if (!data) return null;

  return (
    <div>
      <h3>Текущие группы</h3>
      <div className="row wrap" style={{ marginBottom: 16 }}>
        {(data.groups || []).length === 0 && <span className="hint">нет групп</span>}
        {(data.groups || []).map((g) => (
          <span key={g} className="badge online" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {g}
            <button
              className="btn small"
              style={{ padding: '1px 6px' }}
              disabled={busy}
              onClick={() => act(() => api.post(`/api/players/${name}/groups`, { group: g, action: 'remove' })).then(load)}
            >
              ✕
            </button>
          </span>
        ))}
      </div>

      <div className="field">
        <label>Добавить группу</label>
        <div className="row">
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">— выбери —</option>
            {(data.allGroups || []).map((g) => (
              <option key={g.name} value={g.name}>
                {g.displayName}
              </option>
            ))}
          </select>
          <button
            className="btn primary"
            disabled={busy || !selected}
            onClick={() => act(() => api.post(`/api/players/${name}/groups`, { group: selected, action: 'add' })).then(load)}
          >
            Добавить
          </button>
        </div>
      </div>
    </div>
  );
}
