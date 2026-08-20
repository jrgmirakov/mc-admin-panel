import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import { WebSocketServer, WebSocket } from 'ws';

import './db.js';
import { requireAuth } from './auth.js';
import { getSetting } from './db.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import playersRoutes from './routes/players.js';
import worldRoutes from './routes/world.js';
import monitoringRoutes from './routes/monitoring.js';
import pluginsRoutes from './routes/pluginsAdmin.js';
import marketplaceRoutes from './routes/marketplace.js';
import settingsRoutes from './routes/settings.js';
import serverRoutes from './routes/server.js';
import hostingRoutes from './routes/hosting.js';
import extraRoutes from './routes/extra.js';
import databaseRoutes from './routes/database.js';
import filesRoutes from './routes/files.js';
import apiTokenRoutes from './routes/apiTokens.js';
import * as proc from './serverProcess.js';
import { startRollingSnapshots } from './backupManager.js';
import { startAgent } from './hostAgent.js';
import { startSchedulerRunner } from './schedulerRunner.js';
import { startTelegramBot } from './telegramBot.js';

const app = express();
const allowedOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
app.use(
  cors({
    // No Origin header (curl, server-to-server) and Electron pages loaded via file:// (Origin: "null")
    // both need to go through - the packaged app IS the file:// page. Real auth is the JWT bearer
    // token on protected routes, not CORS, so this isn't loosening actual security.
    origin: (origin, callback) => {
      if (!origin || origin === 'null' || origin === allowedOrigin) return callback(null, true);
      callback(null, false);
    }
  })
);
app.use(express.json({ limit: '40mb' })); // file-manager uploads/reads are base64-in-JSON

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Feeds electron-updater on every Nova Panel install (own machine + friends' failover
// copies). No auth - electron-updater has no session yet when it checks. Serves whatever
// electron-builder last produced in UPDATE_RELEASE_DIR (defaults to the local repo's
// web/release, since a rebuild there is what "publishing" an update means for this setup).
const releaseDir = process.env.UPDATE_RELEASE_DIR || path.join(process.cwd(), '..', 'web', 'release');
if (fs.existsSync(releaseDir)) {
  app.use('/updates', express.static(releaseDir));
}

// Public, no auth - the Minecraft client fetches this directly (no session, no bearer token).
const resourcePackDir = path.join(process.cwd(), 'resourcepack');
if (fs.existsSync(resourcePackDir)) {
  app.use('/resourcepack', express.static(resourcePackDir));
}
app.use('/api/auth', authRoutes);
app.use('/api/users', requireAuth, usersRoutes);
app.use('/api/players', requireAuth, playersRoutes);
app.use('/api/world', requireAuth, worldRoutes);
app.use('/api/monitoring', requireAuth, monitoringRoutes);
app.use('/api/plugins', requireAuth, pluginsRoutes);
app.use('/api/marketplace', requireAuth, marketplaceRoutes);
app.use('/api/settings', requireAuth, settingsRoutes);
app.use('/api/server', requireAuth, serverRoutes);
app.use('/api/hosting', requireAuth, hostingRoutes);
app.use('/api/extra', requireAuth, extraRoutes);
app.use('/api/database', requireAuth, databaseRoutes);
app.use('/api/files', requireAuth, filesRoutes);
app.use('/api/api-tokens', requireAuth, apiTokenRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'internal-error' });
});

const server = http.createServer(app);

// Relay so the browser never sees the plugin's bearer token: browser <-(JWT)-> node <-(plugin token)-> plugin.
const wss = new WebSocketServer({ server, path: '/ws/live' });

wss.on('connection', (browserSocket, req) => {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token');

  try {
    jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    browserSocket.close(4001, 'unauthorized');
    return;
  }

  const pluginWsUrl = `${process.env.PLUGIN_WS_URL}?token=${encodeURIComponent(process.env.PLUGIN_API_TOKEN)}`;
  const pluginSocket = new WebSocket(pluginWsUrl);

  // While the JVM is booting (started from cold via the panel) the plugin's own websocket isn't
  // reachable yet, so fall back to streaming the raw java process stdout until it comes online -
  // once it does, we close this socket so the client's normal reconnect logic picks up the real feed.
  let bootLineHandler = null;
  let bootReadyHandler = null;
  const startBootRelay = () => {
    if (bootLineHandler || !proc.isManaged()) return;
    bootLineHandler = (line) => {
      if (browserSocket.readyState === browserSocket.OPEN) {
        browserSocket.send(JSON.stringify({ type: 'console', line }));
      }
    };
    bootReadyHandler = () => browserSocket.close();
    proc.events.on('line', bootLineHandler);
    proc.events.once('ready', bootReadyHandler);
  };
  const stopBootRelay = () => {
    if (bootLineHandler) proc.events.off('line', bootLineHandler);
    if (bootReadyHandler) proc.events.off('ready', bootReadyHandler);
    bootLineHandler = null;
    bootReadyHandler = null;
  };

  pluginSocket.on('message', (data) => {
    if (browserSocket.readyState === browserSocket.OPEN) browserSocket.send(data.toString());
  });
  pluginSocket.on('close', () => {
    if (proc.isManaged()) startBootRelay();
    else browserSocket.close();
  });
  pluginSocket.on('error', () => {
    if (proc.isManaged()) startBootRelay();
    else browserSocket.close();
  });

  browserSocket.on('close', () => {
    pluginSocket.close();
    stopBootRelay();
  });
  browserSocket.on('error', () => {
    pluginSocket.close();
    stopBootRelay();
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`[server] Admin panel API listening on http://localhost:${PORT}`);
  startRollingSnapshots();
  startAgent();
  startSchedulerRunner();
  startTelegramBot().catch((e) => console.error('[telegram-bot] fatal error', e));

  // So the Minecraft server itself comes back after the whole PC reboots, not just this panel -
  // the panel auto-starting alone still leaves the game dark until someone clicks "Start".
  // Opt-out via Settings, defaults on since that's what "auto-start" means to most people.
  if (getSetting('auto_start_mc_server', true) && proc.isConfigured() && !proc.isManaged()) {
    console.log('[server] auto-starting the Minecraft server...');
    const result = proc.start();
    if (!result.ok) console.error('[server] auto-start failed:', result.error);
  }
});
