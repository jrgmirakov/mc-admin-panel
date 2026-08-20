const fs = require('fs');
const path = require('path');
const { app } = require('electron');

// User-editable override, so a friend's copy (or a machine behind a different
// Playit.gg address) can point at whichever primary panel should feed updates,
// without rebuilding the app. Created on first run with the bundled default.
function configPath() {
  return path.join(app.getPath('userData'), 'update-config.json');
}

function getUpdateFeedUrl() {
  const defaultsPath = path.join(process.resourcesPath || path.join(__dirname, '..'), 'update-defaults.json');
  let fallback = 'http://localhost:4000/updates';
  try {
    fallback = JSON.parse(fs.readFileSync(defaultsPath, 'utf8')).feedUrl || fallback;
  } catch {
    // no bundled default (dev mode) - keep fallback
  }

  const p = configPath();
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (data.feedUrl) return data.feedUrl;
  } catch {
    // no override yet - write the default so it's easy to find and edit
    try {
      fs.writeFileSync(p, JSON.stringify({ feedUrl: fallback }, null, 2));
    } catch {
      // best-effort
    }
  }
  return fallback;
}

module.exports = { getUpdateFeedUrl, configPath };
