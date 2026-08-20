import { useEffect, useRef, useState } from 'react';
import { wsUrl } from './api.js';

const MAX_CONSOLE_LINES = 400;

export function useLiveSocket(enabled) {
  const [stats, setStats] = useState(null);
  const [consoleLines, setConsoleLines] = useState([]);
  const [lastPlayerEvent, setLastPlayerEvent] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const socketRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;

    let closedByUs = false;
    let socket;

    function connect() {
      socket = new WebSocket(wsUrl());
      socketRef.current = socket;

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'stats') {
          setStats(msg);
        } else if (msg.type === 'console') {
          setConsoleLines((prev) => {
            const next = [...prev, msg.line];
            return next.length > MAX_CONSOLE_LINES ? next.slice(next.length - MAX_CONSOLE_LINES) : next;
          });
        } else if (msg.type === 'player-event') {
          setLastPlayerEvent(msg);
        } else if (msg.type === 'alert') {
          setAlerts((prev) => [...prev.slice(-49), msg]);
        }
      };

      socket.onclose = () => {
        if (!closedByUs) {
          setTimeout(connect, 3000);
        }
      };
    }

    connect();

    return () => {
      closedByUs = true;
      socketRef.current?.close();
    };
  }, [enabled]);

  return { stats, consoleLines, lastPlayerEvent, alerts };
}
