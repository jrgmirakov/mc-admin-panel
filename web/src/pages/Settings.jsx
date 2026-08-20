import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import ServerControlCard from '../ServerControlCard.jsx';

const PROPERTY_GROUPS = [
  {
    title: 'Геймплей',
    keys: [
      'gamemode', 'force-gamemode', 'difficulty', 'hardcore', 'pvp', 'allow-flight',
      'spawn-monsters', 'spawn-animals', 'spawn-npcs', 'generate-structures',
      'spawn-protection', 'allow-nether', 'view-distance', 'simulation-distance'
    ]
  },
  {
    title: 'Сеть и доступ',
    keys: [
      'server-port', 'online-mode', 'max-players', 'motd', 'server-ip',
      'network-compression-threshold', 'enable-status', 'prevent-proxy-connections', 'rate-limit'
    ]
  },
  {
    title: 'Мир',
    keys: ['level-name', 'level-seed', 'level-type', 'max-world-size', 'resource-pack', 'require-resource-pack']
  },
  {
    title: 'Безопасность и права',
    keys: [
      'white-list', 'enforce-whitelist', 'enforce-secure-profile', 'enable-command-block',
      'op-permission-level', 'function-permission-level'
    ]
  },
  {
    title: 'Производительность',
    keys: ['max-tick-time', 'entity-broadcast-range-percentage', 'sync-chunk-writes', 'use-native-transport']
  }
];

const BOOL_VALUES = new Set(['true', 'false']);

export default function Settings() {
  const { user, hasSection, hasCapability } = useAuth();
  const [settings, setSettings] = useState(null);
  const [serverStatus, setServerStatus] = useState(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  function loadSettings() {
    api.get('/api/settings').then(setSettings).catch(() => setError('Не удалось загрузить настройки.'));
  }

  function loadStatus() {
    if (hasSection('server')) {
      api.get('/api/server/status').then(setServerStatus).catch(() => {});
    }
  }

  useEffect(() => {
    loadSettings();
    loadStatus();
    const id = setInterval(loadStatus, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setField(key, value) {
    setDirty((prev) => ({ ...prev, [key]: value }));
  }

  async function saveProperties() {
    if (Object.keys(dirty).length === 0) return;
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await api.post('/api/settings/server-properties', dirty);
      setDirty({});
      loadSettings();
      setSavedMsg(res.requiresRestart ? `Сохранено (${res.changed}). Изменения применятся после перезапуска сервера.` : 'Сохранено.');
    } catch {
      setError('Не удалось сохранить server.properties.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleHealthDisplay() {
    const next = !settings.healthDisplay;
    setSettings((prev) => ({ ...prev, healthDisplay: next }));
    await api.post('/api/settings/health-display', { enabled: next }).catch(() => loadSettings());
  }

  return (
    <div>
      <div className="topbar">
        <h1>Настройки</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      {!settings && !error && <div className="empty-state">Загрузка...</div>}

      {hasSection('server') && <ServerControlCard status={serverStatus} onChanged={loadStatus} />}

      {settings && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3>Функции панели</h3>
          <div className="field">
            <label>Здоровье над головой игроков (HP)</label>
            <button className="btn small" onClick={toggleHealthDisplay}>
              {settings.healthDisplay ? 'Включено — выключить' : 'Выключено — включить'}
            </button>
            <div className="hint" style={{ marginTop: 4 }}>
              Показывает текущее HP всех игроков под ником, видно всем на сервере.
            </div>
          </div>
        </div>
      )}

      {hasSection('players') && <BroadcastCard />}

      {settings && hasSection('settings') && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>server.properties</h3>
            <div className="row" style={{ alignItems: 'center', gap: 10 }}>
              {savedMsg && <span className="hint">{savedMsg}</span>}
              <button className="btn primary small" disabled={saving || Object.keys(dirty).length === 0} onClick={saveProperties}>
                Сохранить изменения {Object.keys(dirty).length > 0 ? `(${Object.keys(dirty).length})` : ''}
              </button>
            </div>
          </div>
          <div className="hint" style={{ margin: '6px 0 16px' }}>
            Большинство изменений применяются только после перезапуска сервера.
          </div>

          {PROPERTY_GROUPS.map((group) => (
            <PropertyGroup
              key={group.title}
              group={group}
              values={settings.serverProperties}
              dirty={dirty}
              setField={setField}
            />
          ))}

          <OtherProperties groups={PROPERTY_GROUPS} values={settings.serverProperties} dirty={dirty} setField={setField} />
        </div>
      )}

      {hasCapability('ai-moderation') && <AiModerationCard />}
      {hasCapability('api-tokens') && <ApiTokensCard />}
      {user.role === 'admin' && <MaintenanceModeCard />}
      {user.role === 'admin' && <XRayWatchCard />}
      {user.role === 'admin' && <TelegramCard />}
      {user.role === 'admin' && <TelegramControlCard />}
      {user.role === 'admin' && <DupeWatchCard />}
      {user.role === 'admin' && <AiLogAnalysisCard />}
      {user.role === 'admin' && <ServerMemoryCard />}
      {user.role === 'admin' && <PanelAddressCard />}
      {user.role === 'admin' && <AuditLogCard />}
    </div>
  );
}

function PropertyGroup({ group, values, dirty, setField }) {
  const present = group.keys.filter((k) => Object.prototype.hasOwnProperty.call(values, k));
  if (present.length === 0) return null;
  return (
    <div style={{ marginBottom: 18 }}>
      <div className="hint" style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
        {group.title}
      </div>
      <div className="grid grid-2">
        {present.map((key) => (
          <PropertyField key={key} propKey={key} value={dirty[key] ?? values[key]} setField={setField} />
        ))}
      </div>
    </div>
  );
}

const HIDDEN_KEYS = new Set(['rcon.password', 'management-server-secret']);

function OtherProperties({ groups, values, dirty, setField }) {
  const known = new Set(groups.flatMap((g) => g.keys));
  const rest = Object.keys(values).filter((k) => !known.has(k) && !HIDDEN_KEYS.has(k));
  if (rest.length === 0) return null;
  return (
    <div>
      <div className="hint" style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
        Остальные параметры
      </div>
      <div className="grid grid-2">
        {rest.map((key) => (
          <PropertyField key={key} propKey={key} value={dirty[key] ?? values[key]} setField={setField} />
        ))}
      </div>
    </div>
  );
}

function PropertyField({ propKey, value, setField }) {
  const isBool = BOOL_VALUES.has(String(value).toLowerCase());
  return (
    <div className="field">
      <label>{propKey}</label>
      {isBool ? (
        <select value={String(value)} onChange={(e) => setField(propKey, e.target.value)}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        <input type="text" value={value} onChange={(e) => setField(propKey, e.target.value)} />
      )}
    </div>
  );
}

function BroadcastCard() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!message.trim()) return;
    setBusy(true);
    setSent(false);
    try {
      await api.post('/api/settings/broadcast', { message: message.trim() });
      setMessage('');
      setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Оповещение всем игрокам</h3>
      <div className="row">
        <input
          type="text"
          placeholder="Текст сообщения"
          style={{ flex: 1 }}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button className="btn primary small" disabled={busy || !message.trim()} onClick={send}>
          Отправить
        </button>
      </div>
      {sent && <div className="hint" style={{ marginTop: 6 }}>Отправлено.</div>}
    </div>
  );
}

function AiModerationCard() {
  const [cfg, setCfg] = useState(null);
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/api/settings/ai-moderation').then(setCfg).catch(() => {});
  }, []);

  async function save() {
    const body = { enabled: cfg.enabled, action: cfg.action };
    if (apiKey.trim()) body.groqApiKey = apiKey.trim();
    await api.post('/api/settings/ai-moderation', body);
    setApiKey('');
    api.get('/api/settings/ai-moderation').then(setCfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>ИИ-модерация чата (Groq)</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Каждое сообщение в чате проверяется через ИИ на токсичность/нарушение правил. Ложные срабатывания
        возможны — по умолчанию выключено, а мягче всего начать с действия «мут».
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить
      </label>
      <div className="field">
        <label>Действие при нарушении</label>
        <select value={cfg.action} onChange={(e) => setCfg({ ...cfg, action: e.target.value })}>
          <option value="mute">Мут</option>
          <option value="kick">Кик</option>
          <option value="ban">Бан</option>
        </select>
      </div>
      <div className="field">
        <label>Groq API-ключ {cfg.hasApiKey && <span className="hint">(уже задан)</span>}</label>
        <input type="password" placeholder="gsk_..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      </div>
      <button className="btn primary small" onClick={save}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function MaintenanceModeCard() {
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);

  function load() {
    api.get('/api/settings/maintenance').then(setCfg).catch(() => {});
  }
  useEffect(load, []);

  async function toggle() {
    setBusy(true);
    try {
      await api.post('/api/settings/maintenance', { enabled: !cfg.enabled });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleVoice() {
    setBusy(true);
    try {
      await api.post('/api/settings/maintenance', { enabled: cfg.enabled, voiceEnabled: !cfg.voiceEnabled });
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Технические работы</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Пока включено: не-админов не пускает в основной мир, а телепортирует в отдельную комнату
        ожидания (мир <code>maintenance_room</code> через Multiverse-Core — большая комната со
        стеклянными стенами в космос, камином и посиделками) вместо кика в пустоту. В списке
        серверов друга MOTD становится красным «Сервер на тех обслуживании». Управляется и
        командой <code>/техобслуживание</code> в игре (только у админов/опов).
      </div>
      {!cfg.roomReady && (
        <div className="hint" style={{ marginBottom: 10, color: 'var(--yellow)' }}>
          ⚠ Мир maintenance_room ещё не создан (Multiverse-Core) — пока просто кикает, как раньше.
        </div>
      )}
      <div className="row" style={{ gap: 10 }}>
        <button className={`btn small ${cfg.enabled ? 'danger' : 'primary'}`} disabled={busy} onClick={toggle}>
          {cfg.enabled ? 'Выключить тех.работы' : 'Включить тех.работы'}
        </button>
        <button className="btn small" disabled={busy} onClick={toggleVoice}>
          {cfg.voiceEnabled ? '🔊 Войс в комнате: вкл' : '🔇 Войс в комнате: выкл'}
        </button>
      </div>
      {cfg.enabled && <span className="hint" style={{ marginTop: 8, display: 'block', color: 'var(--red, #ff5d7a)' }}>Сейчас включено</span>}
    </div>
  );
}

function XRayWatchCard() {
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/api/settings/xray-watch').then(setCfg).catch(() => {});
  }, []);

  async function save() {
    await api.post('/api/settings/xray-watch', cfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Детектор X-Ray (алмазы)</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Если игрок ломает подозрительно много алмазной руды за короткое время — приходит
        предупреждение в живой ленте панели и в консоль. Никого не наказывает автоматически,
        просто говорит: «иди проверь». Естественные жилы и стройки в креативе не считаются.
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить
      </label>
      <div className="row" style={{ gap: 16 }}>
        <div className="field">
          <label>Окно (минут)</label>
          <input
            type="number"
            min="1"
            value={cfg.windowMinutes}
            onChange={(e) => setCfg({ ...cfg, windowMinutes: Number(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <div className="field">
          <label>Порог (блоков)</label>
          <input
            type="number"
            min="1"
            value={cfg.threshold}
            onChange={(e) => setCfg({ ...cfg, threshold: Number(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
      </div>
      <button className="btn primary small" onClick={save}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function TelegramCard() {
  const [cfg, setCfg] = useState(null);
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [saved, setSaved] = useState(false);

  function load() {
    api.get('/api/settings/telegram').then((res) => {
      setCfg(res);
      setChatId(res.chatId || '');
    }).catch(() => {});
  }
  useEffect(load, []);

  async function save(test) {
    const body = { chatId, test: !!test };
    if (botToken.trim()) body.botToken = botToken.trim();
    await api.post('/api/settings/telegram', body);
    setBotToken('');
    load();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Telegram-уведомления</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Используется для алертов о подозрении на дюп/баг экономики. Токен бота получи у{' '}
        <code>@BotFather</code>, chat_id — id чата/канала, куда бот должен писать (напиши боту и узнай
        id через <code>@userinfobot</code>, либо через <code>getUpdates</code>).
      </div>
      <div className="field">
        <label>Токен бота {cfg.hasBotToken && <span className="hint">(уже задан)</span>}</label>
        <input type="password" placeholder="123456:AA..." value={botToken} onChange={(e) => setBotToken(e.target.value)} />
      </div>
      <div className="field">
        <label>Chat ID</label>
        <input type="text" placeholder="-100123456789" value={chatId} onChange={(e) => setChatId(e.target.value)} />
      </div>
      <div className="row" style={{ gap: 10 }}>
        <button className="btn primary small" onClick={() => save(false)}>
          Сохранить
        </button>
        <button className="btn small" onClick={() => save(true)}>
          Сохранить и отправить тест
        </button>
      </div>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function TelegramControlCard() {
  const [cfg, setCfg] = useState(null);
  const [botToken, setBotToken] = useState('');
  const [ownerChatId, setOwnerChatId] = useState('');
  const [saved, setSaved] = useState(false);

  function load() {
    api.get('/api/settings/telegram-control').then((res) => {
      setCfg(res);
      setOwnerChatId(res.ownerChatId || '');
    }).catch(() => {});
  }
  useEffect(load, []);

  async function save(enabled) {
    const body = { enabled: enabled ?? cfg.enabled, ownerChatId };
    if (botToken.trim()) body.botToken = botToken.trim();
    await api.post('/api/settings/telegram-control', body);
    setBotToken('');
    load();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Управление сервером из Telegram</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Тот же бот, но в другую сторону: пиши ему команды, он их выполняет. Отвечает и слушает
        <b> только</b> указанный ниже chat_id — все остальные сообщения боту молча игнорируются.
        Команда <code>/help</code> в чате с ботом покажет полный список.
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить управление
      </label>
      <div className="field">
        <label>Токен бота {cfg.hasBotToken && <span className="hint">(уже задан)</span>}</label>
        <input type="password" placeholder="123456:AA..." value={botToken} onChange={(e) => setBotToken(e.target.value)} />
      </div>
      <div className="field">
        <label>Твой chat_id (только с него команды будут выполняться)</label>
        <input type="text" placeholder="напр. 1457134810" value={ownerChatId} onChange={(e) => setOwnerChatId(e.target.value)} />
      </div>
      <button className="btn primary small" onClick={() => save()}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function DupeWatchCard() {
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState(false);

  function load() {
    api.get('/api/settings/dupe-watch').then(setCfg).catch(() => {});
  }
  useEffect(load, []);

  async function save() {
    await api.post('/api/settings/dupe-watch', cfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function unfreeze(name) {
    await api.post('/api/settings/dupe-watch/unfreeze', { player: name });
    load();
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Поиск дюпов (экономика)</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Следит за резким ростом баланса и количества алмазных блоков у игрока. При срабатывании:
        откатывает лишнее, временно ограничивает игроку взаимодействия (не банит) и шлёт алерт в
        Telegram, Discord и в панель.
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить
      </label>
      <div className="row" style={{ gap: 16, marginBottom: 10 }}>
        <div className="field">
          <label>Окно (минут)</label>
          <input
            type="number"
            min="1"
            value={cfg.windowMinutes}
            onChange={(e) => setCfg({ ...cfg, windowMinutes: Number(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <div className="field">
          <label>Множитель баланса</label>
          <input
            type="number"
            min="2"
            value={cfg.balanceMultiplier}
            onChange={(e) => setCfg({ ...cfg, balanceMultiplier: Number(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <div className="field">
          <label>Скачок алмазных блоков</label>
          <input
            type="number"
            min="1"
            value={cfg.diamondBlockJump}
            onChange={(e) => setCfg({ ...cfg, diamondBlockJump: Number(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
      </div>
      <button className="btn primary small" onClick={save}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}

      {cfg.frozenPlayers?.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h4 style={{ marginBottom: 8 }}>Заморожены сейчас</h4>
          {cfg.frozenPlayers.map((name) => (
            <div key={name} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
              <span>{name}</span>
              <button className="btn small" onClick={() => unfreeze(name)}>
                Разморозить
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AiLogAnalysisCard() {
  const [cfg, setCfg] = useState(null);
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  function load() {
    api.get('/api/settings/ai-log-analysis').then(setCfg).catch(() => {});
  }
  useEffect(load, []);

  async function save() {
    const body = { enabled: cfg.enabled };
    if (apiKey.trim()) body.groqApiKey = apiKey.trim();
    await api.post('/api/settings/ai-log-analysis', body);
    setApiKey('');
    load();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>ИИ-диагностика краша</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Когда сервер падает неожиданно, последние строки консоли уходят в Groq за понятной
        расшифровкой («упал из-за конфликта плагина X с версией ядра, обнови плагин») вместо
        ручного чтения тысяч строк лога. Отдельный ключ Groq от ИИ-модерации чата — та живёт в
        плагине, а плагин как раз недоступен в момент краша.
      </div>
      <label className="row" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        Включить
      </label>
      <div className="field">
        <label>Groq API-ключ {cfg.hasApiKey && <span className="hint">(уже задан)</span>}</label>
        <input type="password" placeholder="gsk_..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      </div>
      <button className="btn primary small" onClick={save}>
        Сохранить
      </button>
      {saved && <span className="hint" style={{ marginLeft: 10, color: 'var(--green)' }}>Сохранено</span>}
    </div>
  );
}

function ApiTokensCard() {
  const [tokens, setTokens] = useState(null);
  const [label, setLabel] = useState('');
  const [newToken, setNewToken] = useState(null);

  function load() {
    api.get('/api/api-tokens').then(setTokens).catch(() => {});
  }
  useEffect(load, []);

  async function create() {
    const res = await api.post('/api/api-tokens', { label: label || 'CLI' });
    setNewToken(res.token);
    setLabel('');
    load();
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>API-токены (для CMD/скриптов)</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Используй как обычный <code>Authorization: Bearer &lt;токен&gt;</code> с любым эндпоинтом панели —
        работает как сессия, но не истекает через 12 часов.
      </div>
      {newToken && (
        <div className="error-banner" style={{ marginBottom: 10 }}>
          Токен показывается один раз: <code style={{ wordBreak: 'break-all' }}>{newToken}</code>
        </div>
      )}
      <div className="row" style={{ marginBottom: 10 }}>
        <input type="text" placeholder="метка (например: мой-скрипт)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn small primary" onClick={create}>
          Создать токен
        </button>
      </div>
      {tokens?.map((t) => (
        <div key={t.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
          <span>{t.label}</span>
          <button
            className="btn small danger"
            onClick={() => {
              if (confirm(`Отозвать токен "${t.label}"?`)) api.del(`/api/api-tokens/${t.id}`).then(load);
            }}
          >
            Отозвать
          </button>
        </div>
      ))}
    </div>
  );
}

function ServerMemoryCard() {
  const [minGb, setMinGb] = useState(2);
  const [maxGb, setMaxGb] = useState(4);
  const [appliesOnNextStart, setAppliesOnNextStart] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/api/settings/server-memory')
      .then((res) => {
        setMinGb(res.minGb);
        setMaxGb(res.maxGb);
        setAppliesOnNextStart(res.appliesOnNextStart);
      })
      .catch(() => {});
  }, []);

  async function save() {
    setError('');
    try {
      const res = await api.post('/api/settings/server-memory', { minGb, maxGb });
      setAppliesOnNextStart(res.appliesOnNextStart);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e.message || 'Не получилось сохранить');
    }
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Память сервера (RAM)</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Сколько оперативной памяти выделять java-процессу Minecraft (-Xms/-Xmx). Больше — меньше лагов при
        большом количестве игроков/плагинов, но больше нагрузка на компьютер. Изменения применятся при
        следующем запуске сервера, на уже работающий процесс не влияют.
      </div>
      <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          Минимум (ГБ)
          <input
            type="number"
            min={1}
            max={64}
            value={minGb}
            onChange={(e) => setMinGb(Number(e.target.value))}
            style={{ width: 100 }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          Максимум (ГБ)
          <input
            type="number"
            min={1}
            max={64}
            value={maxGb}
            onChange={(e) => setMaxGb(Number(e.target.value))}
            style={{ width: 100 }}
          />
        </label>
        <button className="btn primary small" style={{ alignSelf: 'flex-end' }} onClick={save}>
          Сохранить
        </button>
      </div>
      {appliesOnNextStart && (
        <div className="hint" style={{ marginTop: 8, color: 'var(--yellow)' }}>
          Сервер сейчас работает на старых значениях — перезапусти его, чтобы применить новые.
        </div>
      )}
      {error && <div className="hint" style={{ marginTop: 6, color: 'var(--red)' }}>{error}</div>}
      {saved && <div className="hint" style={{ marginTop: 6, color: 'var(--green)' }}>Сохранено</div>}
    </div>
  );
}

function PanelAddressCard() {
  const [url, setUrl] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/api/settings/panel-address').then((res) => setUrl(res.url)).catch(() => {});
  }, []);

  async function save() {
    await api.post('/api/settings/panel-address', { url });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3>Публичный адрес панели</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Адрес, который видно друзьям на странице «Резервный хостинг» — например, твой Playit.gg-туннель
        или собственный домен/IP, если он у тебя есть.
      </div>
      <div className="row">
        <input type="text" placeholder="http://example.playit.gg:12345" value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 1 }} />
        <button className="btn primary small" onClick={save}>
          Сохранить
        </button>
      </div>
      {saved && <div className="hint" style={{ marginTop: 6, color: 'var(--green)' }}>Сохранено</div>}
    </div>
  );
}

function AuditLogCard() {
  const [log, setLog] = useState(null);

  useEffect(() => {
    api.get('/api/monitoring/audit-log?limit=100').then(setLog).catch(() => setLog([]));
  }, []);

  if (!log) return null;

  return (
    <div className="card">
      <h3>Журнал действий</h3>
      {log.length === 0 && <div className="empty-state">Пока пусто</div>}
      {log.length > 0 && (
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Когда</th>
                <th>Кто</th>
                <th>Действие</th>
                <th>Детали</th>
              </tr>
            </thead>
            <tbody>
              {log.map((entry) => (
                <tr key={entry.id}>
                  <td className="hint">{new Date(entry.created_at * 1000).toLocaleString('ru-RU')}</td>
                  <td>{entry.username}</td>
                  <td>{entry.action}</td>
                  <td className="hint" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {entry.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
