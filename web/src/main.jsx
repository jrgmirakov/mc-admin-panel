import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import TitleBar from './TitleBar.jsx';
import { AuthProvider } from './AuthContext.jsx';
import './styles.css';

// Only meaningful when opened in a real mobile/desktop browser (e.g. over the Playit.gg tunnel
// address) - the Electron shell has no use for a service worker, and registering one there could
// only add confusion, never benefit.
if ('serviceWorker' in navigator && !window.electronAPI?.isElectron) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <div className="app-root">
      <TitleBar />
      <div className="app-viewport">
        <HashRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </HashRouter>
      </div>
    </div>
  </React.StrictMode>
);
