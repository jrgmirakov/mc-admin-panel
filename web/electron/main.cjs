const { app, BrowserWindow, ipcMain, Notification, Tray, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { fork } = require('child_process');
const { autoUpdater } = require('electron-updater');
const { getUpdateFeedUrl } = require('./updateConfig.cjs');

let mainWindow;
let backendProcess;
let tray;
let isQuitting = false;

// True only for a friend's failover copy that's been pointed at someone else's primary panel -
// the owner's own primary install never has these set. Read straight from the .env file rather
// than asking the backend, since this gates Electron-level behavior (login item, tray) that has
// to be decided before/independently of the backend being reachable.
function readHostingConfigured(envPath) {
  if (!fs.existsSync(envPath)) return false;
  const text = fs.readFileSync(envPath, 'utf8');
  const has = (key) => new RegExp(`^${key}=.+$`, 'm').test(text);
  return has('HOSTING_PRIMARY_URL') && has('HOSTING_API_TOKEN') && has('HOSTING_HOLDER_SECRET');
}

// Called by the "Стать резервным хостом" button - the ONLY thing the friend does by hand is
// click it (and log into the owner's panel first, which they already had to do). Everything
// that used to require opening a .env file gets written here instead: the primary panel's own
// address, the standing API token + holder secret the enroll call just minted, and a sane
// default folder for the failover server's files (created if missing). The bundled backend is
// then restarted so hostAgent.js picks the new env up immediately instead of waiting for the
// next app launch.
function setHostingConfig(envPath, { primaryUrl, apiToken, holderSecret }) {
  const serverDir = path.join(app.getPath('userData'), 'failover-server');
  fs.mkdirSync(serverDir, { recursive: true });

  const lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split('\n') : [];
  const set = (key, value) => {
    const line = `${key}=${value}`;
    const idx = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (idx >= 0) lines[idx] = line;
    else lines.push(line);
  };
  set('HOSTING_PRIMARY_URL', primaryUrl);
  set('HOSTING_API_TOKEN', apiToken);
  set('HOSTING_HOLDER_SECRET', holderSecret);
  // Only default MC_SERVER_DIR if this machine doesn't already point somewhere on purpose
  // (e.g. re-enrolling shouldn't silently move an already-working failover install).
  if (!/^MC_SERVER_DIR=.+$/m.test(lines.join('\n'))) set('MC_SERVER_DIR', serverDir);

  fs.writeFileSync(envPath, lines.join('\n'), { mode: 0o600 });
}

async function restartBundledBackend() {
  if (!backendProcess) {
    startBundledBackend();
    return;
  }
  const dying = backendProcess;
  intentionalBackendShutdown = true;
  dying.kill();
  // Whatever the reason a child fails to report its own exit (already dead reference from a
  // prior crash, a signal quirk, anything) - waiting forever here means the whole "Стать
  // резервным хостом" button hangs on "Настраиваю…" forever. Cap the wait so this always
  // completes one way or another.
  await Promise.race([
    new Promise((resolve) => dying.once('exit', resolve)),
    new Promise((resolve) => setTimeout(resolve, 8000))
  ]);
  intentionalBackendShutdown = false;
  startBundledBackend();
}

// First-ever launch on a machine: there's no .env yet (it's never shipped - it holds secrets),
// so generate one with a random JWT signing key. No admin account is created here and no
// password is ever generated or shown by us - the app's own first-run screen lets whoever
// is sitting at the keyboard set their own admin username/password once, like any normal
// self-hosted app. We only ever handle the internal JWT signing key, never a login credential.
function ensureLocalEnv() {
  const envPath = path.join(app.getPath('userData'), 'panel.env');
  if (fs.existsSync(envPath)) return envPath;

  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const contents = [
    'PORT=4000',
    `JWT_SECRET=${jwtSecret}`,
    'CORS_ORIGIN=http://localhost:5173',
    'PLUGIN_API_TOKEN=',
    'PLUGIN_API_URL=http://127.0.0.1:8081',
    'PLUGIN_WS_URL=ws://127.0.0.1:8081/ws/live',
    'MC_SERVER_DIR=',
    'MC_JAVA_PATH=java',
    'MC_JAVA_ARGS=-Xms2G -Xmx4G',
    'MC_SERVER_JAR=paper.jar',
    'BACKUP_INTERVAL_MINUTES=1',
    ''
  ].join('\n');
  fs.writeFileSync(envPath, contents, { mode: 0o600 });
  return envPath;
}

function sendUpdateStatus(status) {
  mainWindow?.webContents.send('update:status', status);
}

function setupAutoUpdate() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({ provider: 'generic', url: getUpdateFeedUrl() });

  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => sendUpdateStatus({ state: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdateStatus({ state: 'up-to-date' }));
  autoUpdater.on('download-progress', (p) => sendUpdateStatus({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => sendUpdateStatus({ state: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => sendUpdateStatus({ state: 'error', message: String(err?.message || err) }));

  autoUpdater.checkForUpdates().catch(() => {});
  // Re-check periodically so the app catches an update even if it's left running for days.
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 30 * 60 * 1000);
}

// isSilent=true, isForceRunAfter=true: without these, quitAndInstall() defaults to popping the
// full NSIS wizard window (since oneClick is false for the initial installer's design) - the
// user wants the button to just restart the app with the update already applied, not open an
// installer dialog on top of it.
ipcMain.on('update:install-now', () => autoUpdater.quitAndInstall(true, true));

let backendRestartCount = 0;
let backendStableTimer = null;
let intentionalBackendShutdown = false;

// The backend previously had no supervision at all: if it ever died (uncaught exception, the
// Minecraft process taking a signal with it, anything), the panel just stayed unreachable until
// the user manually relaunched the whole app. This restarts it automatically with a backoff, and
// gives up after enough rapid failures in a row so a genuinely broken backend (e.g. the port
// already held by something else) doesn't spin retries forever.
function startBundledBackend() {
  if (!app.isPackaged) return;
  const envPath = ensureLocalEnv();
  const serverEntry = path.join(process.resourcesPath, 'server', 'src', 'index.js');
  backendProcess = fork(serverEntry, [], {
    cwd: path.join(process.resourcesPath, 'server'),
    env: {
      ...process.env,
      PORT: '4000',
      DOTENV_CONFIG_PATH: envPath
    },
    silent: true
  });
  backendProcess.stdout?.on('data', (d) => console.log('[backend]', d.toString().trim()));
  backendProcess.stderr?.on('data', (d) => console.error('[backend]', d.toString().trim()));
  backendProcess.on('message', (msg) => {
    if (msg?.channel === 'hosting-notice' && msg.text) showHostingNotice(msg.text);
  });

  clearTimeout(backendStableTimer);
  backendStableTimer = setTimeout(() => { backendRestartCount = 0; }, 60000);

  backendProcess.on('exit', (code, signal) => {
    clearTimeout(backendStableTimer);
    if (intentionalBackendShutdown) return;
    console.error(`[backend] exited unexpectedly (code=${code}, signal=${signal})`);
    backendRestartCount += 1;
    if (backendRestartCount > 10) {
      console.error('[backend] too many crashes in a row, giving up on auto-restart');
      sendUpdateStatus({ state: 'backend-down' });
      return;
    }
    setTimeout(startBundledBackend, Math.min(30000, 1000 * backendRestartCount));
  });
}

let hostingConfigured = false;

function showHostingNotice(text) {
  if (!Notification.isSupported()) return;
  new Notification({ title: 'Nova Panel — резервный хостинг', body: text }).show();
}

// Only created for a friend's failover copy: the hosting agent has to keep polling and
// watching for Minecraft activity even while the window is closed, so closing it must not
// quit the app the way it normally does. The tray icon is how they can still fully exit.
function createTray() {
  // Best-effort: a missing/unreadable icon must not block the actual hosting setup (writing
  // the env + restarting the backend) - losing the tray just means closing the window quits
  // the app like normal, which is a degraded experience, not a broken one.
  try {
    tray = new Tray(path.join(__dirname, '..', 'build', 'icon.png'));
  } catch (e) {
    console.error('[tray] failed to create, continuing without it:', e.message);
    return;
  }
  tray.setToolTip('Nova Panel — резервный хостинг активен');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Открыть панель', click: () => { mainWindow?.show(); } },
      { type: 'separator' },
      { label: 'Выход', click: () => { isQuitting = true; app.quit(); } }
    ])
  );
  tray.on('click', () => mainWindow?.show());
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 660,
    frame: false,
    backgroundColor: '#0a0b16',
    show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const startUrl = process.env.ELECTRON_START_URL || `file://${path.join(__dirname, '..', 'dist', 'index.html')}`;
  mainWindow.loadURL(startUrl);
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('maximize', () => mainWindow.webContents.send('window:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:state', { maximized: false }));

  mainWindow.on('close', (e) => {
    // Hiding instead of quitting only makes sense if there's a tray icon to bring it back from -
    // without one this would just trap the app invisibly running with no way back in.
    if (hostingConfigured && tray && !isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

app.whenReady().then(() => {
  const envPath = ensureLocalEnv();
  hostingConfigured = readHostingConfigured(envPath);
  if (hostingConfigured) createTray();

  startBundledBackend();
  createWindow();
  setupAutoUpdate();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  intentionalBackendShutdown = true;
  backendProcess?.kill();
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize-toggle', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());
ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false);

ipcMain.handle('hosting:configure-agent', async (event, { primaryUrl, apiToken, holderSecret }) => {
  try {
    const envPath = ensureLocalEnv();
    setHostingConfig(envPath, { primaryUrl, apiToken, holderSecret });
    hostingConfigured = true;
    if (!tray) createTray();
    await restartBundledBackend();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
});
