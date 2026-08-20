const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

function waitForServer(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error('Timed out waiting for ' + url));
        else setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

const webDir = path.join(__dirname, '..');
const backendDir = path.join(__dirname, '..', '..', 'server');

console.log('[dev] Starting backend API server...');
const backend = spawn('npm', ['start'], { cwd: backendDir, shell: true, stdio: 'inherit' });

console.log('[dev] Starting Vite dev server...');
const vite = spawn('npm', ['run', 'dev'], { cwd: webDir, shell: true, stdio: 'inherit' });

let electronProc;

function shutdown() {
  electronProc?.kill();
  backend.kill();
  vite.kill();
  process.exit();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

Promise.all([
  waitForServer('http://localhost:4000/api/health', 30000),
  waitForServer('http://localhost:5173', 30000)
])
  .then(() => {
    console.log('[dev] Both servers ready, launching Electron window...');
    const electronBin = require('electron');
    electronProc = spawn(electronBin, [webDir], {
      stdio: 'inherit',
      env: { ...process.env, ELECTRON_START_URL: 'http://localhost:5173' }
    });
    electronProc.on('close', shutdown);
  })
  .catch((err) => {
    console.error('[dev] Failed to start:', err.message);
    shutdown();
  });
