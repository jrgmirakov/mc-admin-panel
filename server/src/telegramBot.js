import { getSetting, setSetting, logAction } from './db.js';
import { plugin, PluginError } from './pluginClient.js';
import * as proc from './serverProcess.js';

// Full remote control of the panel from Telegram, on top of the plugin's own alert-only
// integration. Deliberately its own settings key ('telegram_control') rather than reusing the
// plugin's alert config - this lives in Node (which is the thing that actually owns process
// start/stop/restart), and only ever acts on messages from one pre-approved chat id. Anyone else
// messaging the bot is silently ignored - a wrong reply would leak that the bot does something.
//
// Inline keyboard buttons (not a Telegram Mini App): a real embedded Mini App loads the panel's
// own web UI inside Telegram's webview, which Telegram only allows over valid HTTPS - this panel
// is normally reached over plain HTTP on a LAN/tunnel address, so that's a separate infrastructure
// project (real cert + reverse proxy). Buttons give the "tap, don't type" phone experience the
// owner asked for without needing any of that.
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function botUrl(cfg, method) {
  return `https://api.telegram.org/bot${cfg.botToken}/${method}`;
}

async function sendMessage(chatId, text, replyMarkup) {
  const cfg = getSetting('telegram_control', {});
  if (!cfg.botToken) return;
  try {
    await fetch(botUrl(cfg, 'sendMessage'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 3900),
        reply_markup: replyMarkup
      })
    });
  } catch {
    // best-effort
  }
}

async function editMessage(chatId, messageId, text, replyMarkup) {
  const cfg = getSetting('telegram_control', {});
  if (!cfg.botToken) return;
  try {
    await fetch(botUrl(cfg, 'editMessageText'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: text.slice(0, 3900),
        reply_markup: replyMarkup
      })
    });
  } catch {
    // the message may be too old to edit, or unchanged - not worth surfacing
  }
}

async function answerCallback(callbackQueryId, text) {
  const cfg = getSetting('telegram_control', {});
  if (!cfg.botToken) return;
  try {
    await fetch(botUrl(cfg, 'answerCallbackQuery'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text: text?.slice(0, 190) })
    });
  } catch {
    // best-effort
  }
}

async function menuKeyboard() {
  const maintenance = await plugin.get('/api/settings/maintenance').catch(() => ({ enabled: false }));
  return {
    inline_keyboard: [
      [
        { text: '▶️ Старт', callback_data: 'srv:start' },
        { text: '⏹ Стоп', callback_data: 'srv:stop' },
        { text: '🔄 Рестарт', callback_data: 'srv:restart' }
      ],
      [
        { text: '📊 Статус', callback_data: 'srv:status' },
        { text: '👥 Игроки', callback_data: 'players' }
      ],
      [
        { text: maintenance.enabled ? '🛠 Тех.работы: ВКЛ (выключить)' : '🛠 Тех.работы: выкл (включить)', callback_data: 'maintenance:toggle' }
      ],
      [{ text: '🔁 Обновить меню', callback_data: 'menu:refresh' }]
    ]
  };
}

const HELP = [
  'Команды Nova Panel:',
  '/menu - меню с кнопками (жми, не печатай)',
  '/server status|start|stop|restart - управление сервером',
  '/players - кто сейчас онлайн',
  '/say <текст> - сообщение в игровой чат',
  '/kick <ник> [причина]',
  '/ban <ник> [причина]',
  '/whitelist <ник>',
  '/maintenance on|off - технические работы',
  '/cmd <команда> - выполнить любую консольную команду как есть',
  '/help - это сообщение'
].join('\n');

async function isOnline() {
  try {
    await plugin.get('/api/health');
    return true;
  } catch {
    return false;
  }
}

async function handleServer(sub) {
  if (sub === 'status') {
    const online = await isOnline();
    if (!online) return `Сервер offline. Управляемый панелью: ${proc.isManaged() ? 'да' : 'нет'}.`;
    const stats = await plugin.get('/api/stats');
    return `Онлайн: ${stats.online}/${stats.maxPlayers}\nTPS: ${stats.tps1m}\nПамять: ${stats.memUsedMb}/${stats.memMaxMb} МБ`;
  }
  if (sub === 'start') {
    if (await isOnline()) return 'Сервер уже запущен.';
    const res = proc.start();
    return res.ok ? 'Запускаю сервер...' : `Не удалось: ${res.error}`;
  }
  if (sub === 'stop') {
    if (!(await isOnline())) return 'Сервер уже выключен.';
    try {
      await plugin.post('/api/server/stop');
      return 'Останавливаю сервер...';
    } catch {
      if (proc.isManaged()) {
        proc.writeStdin('stop');
        return 'Останавливаю сервер (принудительно)...';
      }
      return 'Не удалось остановить сервер.';
    }
  }
  if (sub === 'restart') {
    if (!(await isOnline())) return 'Сервер offline, нечего перезапускать - используй /server start.';
    try {
      await plugin.post('/api/server/stop');
    } catch {
      // fall through - still relaunch once it goes offline
    }
    (async () => {
      for (let i = 0; i < 60; i++) {
        await sleep(2000);
        if (!(await isOnline())) {
          await sleep(2000);
          proc.start();
          return;
        }
      }
    })();
    return 'Перезапускаю сервер...';
  }
  return 'Используй: /server status|start|stop|restart';
}

async function playersReply() {
  const positions = await plugin.get('/api/players/positions');
  return positions.length
    ? positions.map((p) => `${p.name} (${p.world}) ${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`).join('\n')
    : 'Никого нет онлайн.';
}

async function toggleMaintenance() {
  const current = await plugin.get('/api/settings/maintenance').catch(() => ({ enabled: false }));
  const next = !current.enabled;
  await plugin.post('/api/settings/maintenance', { enabled: next });
  return `Тех.работы: ${next ? 'включены' : 'выключены'}.`;
}

async function handleMessage(message, ownerChatId) {
  const chatId = message.chat?.id;
  if (String(chatId) !== String(ownerChatId)) return; // not the owner - stay silent

  const text = (message.text || '').trim();
  if (!text) return;
  const [cmdRaw, ...restParts] = text.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const rest = restParts.join(' ');

  let reply;
  let keyboard;
  try {
    switch (cmd) {
      case '/start': // Telegram's own auto-sent greeting - don't treat it as "start the server"
        reply = 'Привет! Открой меню с кнопками:';
        keyboard = await menuKeyboard();
        break;
      case '/help':
        reply = HELP;
        break;
      case '/menu':
        reply = 'Nova Panel — меню управления:';
        keyboard = await menuKeyboard();
        break;
      case '/server':
        reply = await handleServer(rest.trim().toLowerCase());
        break;
      case '/players':
        reply = await playersReply();
        break;
      case '/say':
        if (!rest) { reply = 'Используй: /say <текст>'; break; }
        await plugin.post('/api/console/dispatch', { command: `say ${rest}` });
        reply = 'Отправлено.';
        break;
      case '/kick': {
        const [name, ...reasonParts] = restParts;
        if (!name) { reply = 'Используй: /kick <ник> [причина]'; break; }
        await plugin.post(`/api/players/${encodeURIComponent(name)}/kick`, { reason: reasonParts.join(' ') || 'Kicked via Telegram' });
        reply = `${name} кикнут.`;
        break;
      }
      case '/ban': {
        const [name, ...reasonParts] = restParts;
        if (!name) { reply = 'Используй: /ban <ник> [причина]'; break; }
        await plugin.post(`/api/players/${encodeURIComponent(name)}/ban`, { reason: reasonParts.join(' ') || 'Banned via Telegram' });
        reply = `${name} забанен.`;
        break;
      }
      case '/whitelist': {
        const name = restParts[0];
        if (!name) { reply = 'Используй: /whitelist <ник>'; break; }
        await plugin.post(`/api/players/${encodeURIComponent(name)}/whitelist`, { add: true });
        reply = `${name} добавлен в вайтлист.`;
        break;
      }
      case '/maintenance': {
        const on = restParts[0]?.toLowerCase() === 'on';
        const off = restParts[0]?.toLowerCase() === 'off';
        if (!on && !off) { reply = 'Используй: /maintenance on|off'; break; }
        await plugin.post('/api/settings/maintenance', { enabled: on });
        reply = `Тех.работы: ${on ? 'включены' : 'выключены'}.`;
        break;
      }
      case '/cmd':
        if (!rest) { reply = 'Используй: /cmd <консольная команда>'; break; }
        await plugin.post('/api/console/dispatch', { command: rest });
        reply = `Выполнено: ${rest}`;
        break;
      default:
        reply = `Неизвестная команда. ${HELP}`;
    }
  } catch (e) {
    reply = `Ошибка: ${e instanceof PluginError ? e.message : 'сервер недоступен'}`;
  }

  logAction('telegram', `telegram:${cmd}`, { text });
  if (reply) await sendMessage(chatId, reply, keyboard);
}

async function handleCallback(callbackQuery, ownerChatId) {
  const chatId = callbackQuery.message?.chat?.id;
  const messageId = callbackQuery.message?.message_id;
  if (String(chatId) !== String(ownerChatId)) {
    await answerCallback(callbackQuery.id, '');
    return;
  }

  const data = callbackQuery.data || '';
  let toast;
  try {
    if (data === 'srv:status') toast = await handleServer('status');
    else if (data === 'srv:start') toast = await handleServer('start');
    else if (data === 'srv:stop') toast = await handleServer('stop');
    else if (data === 'srv:restart') toast = await handleServer('restart');
    else if (data === 'players') toast = await playersReply();
    else if (data === 'maintenance:toggle') toast = await toggleMaintenance();
    else if (data === 'menu:refresh') toast = 'Обновлено.';
    else toast = 'Неизвестное действие';
  } catch (e) {
    toast = `Ошибка: ${e instanceof PluginError ? e.message : 'сервер недоступен'}`;
  }

  logAction('telegram', `telegram-button:${data}`, {});
  await answerCallback(callbackQuery.id, toast?.slice(0, 190));
  if (chatId && messageId) {
    const keyboard = await menuKeyboard();
    await editMessage(chatId, messageId, `Nova Panel — меню управления:\n\n${toast || ''}`, keyboard);
  }
}

let running = false;

export async function startTelegramBot() {
  if (running) return;
  running = true;

  let offset = 0;
  // Skip any backlog from before this process started, so a restart doesn't replay old commands.
  try {
    const cfg = getSetting('telegram_control', {});
    if (cfg.botToken) {
      const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/getUpdates?offset=-1`);
      const data = await res.json();
      if (data.ok && data.result.length > 0) offset = data.result[data.result.length - 1].update_id + 1;
    }
  } catch {
    // best-effort
  }

  while (true) {
    const cfg = getSetting('telegram_control', { enabled: false });
    if (!cfg.enabled || !cfg.botToken || !cfg.ownerChatId) {
      await sleep(15000);
      continue;
    }
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${cfg.botToken}/getUpdates?offset=${offset}&timeout=25`,
        { signal: AbortSignal.timeout(35000) }
      );
      const data = await res.json();
      if (data.ok) {
        for (const update of data.result) {
          offset = update.update_id + 1;
          if (update.message) await handleMessage(update.message, cfg.ownerChatId).catch(() => {});
          if (update.callback_query) await handleCallback(update.callback_query, cfg.ownerChatId).catch(() => {});
        }
      }
    } catch {
      await sleep(5000);
    }
  }
}
