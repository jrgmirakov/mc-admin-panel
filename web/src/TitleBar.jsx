import { useEffect, useState } from 'react';

export default function TitleBar() {
  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!api) return undefined;
    api.isMaximized().then(setMaximized);
    return api.onWindowState((state) => setMaximized(state.maximized));
  }, [api]);

  if (!api) return null;

  return (
    <div className="titlebar">
      <div className="titlebar-brand">
        <img src="/icon-256.png" alt="" />
        Nova<b>Panel</b>
      </div>
      <div className="titlebar-controls">
        <button className="titlebar-btn" onClick={() => api.minimize()} title="Свернуть">
          &#x2013;
        </button>
        <button className="titlebar-btn" onClick={() => api.maximizeToggle()} title="Развернуть">
          {maximized ? '❐' : '☐'}
        </button>
        <button className="titlebar-btn close" onClick={() => api.close()} title="Закрыть">
          &#x2715;
        </button>
      </div>
    </div>
  );
}
