import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Coordinate-only live map: dots on a top-down plane per dimension, not real terrain tiles.
// Full chunk/terrain rendering (like Dynmap/BlueMap) is its own large rendering pipeline -
// this covers the actually-asked-for "see players, coords, dimensions" without pretending to
// be a tile-rendering server none of this session's time budget could responsibly cover.
const DIMENSIONS = [
  { key: 'world', label: 'Обычный мир' },
  { key: 'world_nether', label: 'Нижний мир' },
  { key: 'world_the_end', label: 'Край' }
];

const SCALE = 2; // px per block
const CANVAS_SIZE = 600;
const DOW_LABELS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']; // matches SQLite strftime('%w') = 0..6

// The map used to always center on world (0,0), but a base built far from spawn (e.g. ~10000,10000)
// meant every player was permanently off-screen - the map "worked" but looked completely empty.
// Centering follows wherever the players actually are instead of assuming spawn.
function worldToCanvas(x, z, center) {
  return { cx: CANVAS_SIZE / 2 + (x - center.x) * SCALE, cy: CANVAS_SIZE / 2 + (z - center.z) * SCALE };
}

function canvasToWorld(cx, cy, center) {
  return {
    x: Math.round((cx - CANVAS_SIZE / 2) / SCALE + center.x),
    z: Math.round((cy - CANVAS_SIZE / 2) / SCALE + center.z)
  };
}

function loadCenters() {
  try {
    return JSON.parse(localStorage.getItem('nova.mapCenters') || '{}');
  } catch {
    return {};
  }
}

function heatColor(intensity) {
  // 0 -> dim panel color, 1 -> bright warm peak color.
  const t = Math.max(0, Math.min(1, intensity));
  const r = Math.round(30 + t * 225);
  const g = Math.round(30 + t * 130 * (1 - t * 0.3));
  const b = Math.round(60 + (1 - t) * 40);
  return `rgb(${r},${g},${b})`;
}

function OnlineHeatmapCard() {
  const [grid, setGrid] = useState(null);

  useEffect(() => {
    api.get('/api/players/online-heatmap').then(setGrid).catch(() => {});
  }, []);

  if (!grid) return null;

  const max = Math.max(0.001, ...grid.flat().map((c) => c.avg));
  const totalSamples = grid.flat().reduce((sum, c) => sum + c.samples, 0);

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Пики онлайна по дням/часам</h3>
      <div className="hint" style={{ marginBottom: 10 }}>
        Средний онлайн за последние 30 дней (снимок раз в 5 минут). Чем ярче — тем больше народу
        обычно в это время. Полезно для планирования ивентов.
      </div>
      {totalSamples < 10 ? (
        <div className="empty-state">Пока мало данных — накопится за первые дни работы панели</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '32px repeat(24, 1fr)', gap: 2, minWidth: 640 }}>
            <div />
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="hint" style={{ fontSize: 10, textAlign: 'center' }}>
                {h % 3 === 0 ? h : ''}
              </div>
            ))}
            {DOW_LABELS.map((label, dow) => (
              <Fragment key={dow}>
                <div className="hint" style={{ fontSize: 11, display: 'flex', alignItems: 'center' }}>
                  {label}
                </div>
                {grid[dow].map((cell, hour) => (
                  <div
                    key={`${dow}-${hour}`}
                    title={`${label} ${hour}:00 — в среднем ${cell.avg.toFixed(1)} игрок(ов), ${cell.samples} замеров`}
                    style={{
                      height: 18,
                      borderRadius: 3,
                      background: cell.samples ? heatColor(cell.avg / max) : 'rgba(255,255,255,0.04)'
                    }}
                  />
                ))}
              </Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LiveMap() {
  const [players, setPlayers] = useState([]);
  const [dimension, setDimension] = useState('world');
  const [error, setError] = useState('');
  const [tpError, setTpError] = useState('');
  const [myNick, setMyNick] = useState(() => localStorage.getItem('nova.myNick') || '');
  const [tpBusy, setTpBusy] = useState('');
  const [centers, setCenters] = useState(loadCenters);
  const center = centers[dimension] || { x: 0, z: 0 };

  function recenterOnPlayers(dim, list) {
    const here = list.filter((p) => p.world === dim);
    if (here.length === 0) return;
    const avgX = Math.round(here.reduce((s, p) => s + p.x, 0) / here.length);
    const avgZ = Math.round(here.reduce((s, p) => s + p.z, 0) / here.length);
    setCenters((prev) => {
      const next = { ...prev, [dim]: { x: avgX, z: avgZ } };
      localStorage.setItem('nova.mapCenters', JSON.stringify(next));
      return next;
    });
  }
  const [heatType, setHeatType] = useState('off');
  const [heatCells, setHeatCells] = useState([]);
  const [editMode, setEditMode] = useState(false);
  const [selection, setSelection] = useState(null); // {x1,z1,x2,z2}
  const [dragStart, setDragStart] = useState(null);
  const [yRange, setYRange] = useState({ yMin: -64, yMax: 100 });
  const [clearBusy, setClearBusy] = useState(false);
  const [clearResult, setClearResult] = useState(null);
  const canvasRef = useRef(null);

  function onCanvasMouseDown(e) {
    if (!editMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const world = canvasToWorld(e.clientX - rect.left, e.clientY - rect.top, center);
    setDragStart(world);
    setSelection({ x1: world.x, z1: world.z, x2: world.x, z2: world.z });
    setClearResult(null);
  }

  function onCanvasMouseMove(e) {
    if (!editMode || !dragStart) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const world = canvasToWorld(e.clientX - rect.left, e.clientY - rect.top, center);
    setSelection({ x1: dragStart.x, z1: dragStart.z, x2: world.x, z2: world.z });
  }

  function onCanvasMouseUp() {
    setDragStart(null);
  }

  function selectionVolume() {
    if (!selection) return 0;
    const dx = Math.abs(selection.x2 - selection.x1) + 1;
    const dz = Math.abs(selection.z2 - selection.z1) + 1;
    const dy = Math.abs(yRange.yMax - yRange.yMin) + 1;
    return dx * dz * dy;
  }

  async function clearRegion() {
    if (!selection) return;
    const volume = selectionVolume();
    if (!confirm(`Очистить область ~${volume.toLocaleString('ru-RU')} блоков в измерении "${dimension}"? Это необратимо (кроме восстановления из бэкапа).`)) {
      return;
    }
    setClearBusy(true);
    setClearResult(null);
    try {
      const res = await api.post(`/api/world/${dimension}/clear-region`, {
        x1: selection.x1, z1: selection.z1, x2: selection.x2, z2: selection.z2,
        y1: yRange.yMin, y2: yRange.yMax
      });
      if (res.ok) {
        setClearResult({ ok: true, volume: res.volume });
        setSelection(null);
      } else {
        setClearResult({ ok: false, error: res.error, volume: res.volume, max: res.max });
      }
    } catch {
      setClearResult({ ok: false, error: 'request-failed' });
    } finally {
      setClearBusy(false);
    }
  }

  function saveNick(v) {
    setMyNick(v);
    setTpError('');
    localStorage.setItem('nova.myNick', v);
  }

  async function teleportTo(playerName) {
    if (!myNick.trim()) {
      setTpError('Сначала укажи свой ник, чтобы знать, кого телепортировать');
      return;
    }
    setTpBusy(playerName);
    setTpError('');
    try {
      await api.post('/api/monitoring/console/dispatch', { command: `tp ${myNick.trim()} ${playerName}` });
    } catch {
      setTpError('Не удалось телепортировать (нужны права администратора и точный ник)');
    } finally {
      setTpBusy('');
    }
  }

  useEffect(() => {
    let stop = false;
    let autoCentered = { world: false, world_nether: false, world_the_end: false };
    function load() {
      api
        .get('/api/players/positions')
        .then((res) => {
          if (stop) return;
          setPlayers(res);
          setError('');
          for (const dim of Object.keys(autoCentered)) {
            if (!autoCentered[dim] && !loadCenters()[dim] && res.some((p) => p.world === dim)) {
              autoCentered[dim] = true;
              recenterOnPlayers(dim, res);
            }
          }
        })
        .catch(() => !stop && setError('Не удалось получить позиции игроков'));
    }
    load();
    const id = setInterval(load, 2000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (heatType === 'off') {
      setHeatCells([]);
      return;
    }
    let stop = false;
    api
      .get(`/api/players/activity-heatmap?type=${heatType}&dimension=${dimension}`)
      .then((res) => !stop && setHeatCells(res))
      .catch(() => !stop && setHeatCells([]));
    return () => {
      stop = true;
    };
  }, [heatType, dimension]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // The canvas had no background of its own, so it sat on top of the app's near-black card/body
    // colors with only faint 0.06-alpha gridlines on top - technically drawing correctly, but
    // reading as "just a black square" to anyone looking at it. Give it its own visible panel
    // fill and much stronger lines so it actually reads as a map.
    ctx.fillStyle = '#0d1024';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= CANVAS_SIZE; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, CANVAS_SIZE);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(CANVAS_SIZE, i);
      ctx.stroke();
    }
    // Origin marker
    ctx.strokeStyle = 'rgba(124,139,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(CANVAS_SIZE / 2, 0);
    ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE);
    ctx.moveTo(0, CANVAS_SIZE / 2);
    ctx.lineTo(CANVAS_SIZE, CANVAS_SIZE / 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(124,139,255,0.6)';
    ctx.font = '10px sans-serif';
    ctx.fillText(`${center.x},${center.z}`, CANVAS_SIZE / 2 + 4, CANVAS_SIZE / 2 - 4);

    if (heatCells.length > 0) {
      const maxCount = Math.max(...heatCells.map((c) => c.count));
      const cellPx = 16 * SCALE;
      const color = heatType === 'death' ? [255, 93, 122] : heatType === 'tnt' ? [255, 176, 60] : [110, 220, 130];
      for (const cell of heatCells) {
        const { cx, cy } = worldToCanvas(cell.x, cell.z, center);
        if (cx < -cellPx || cx > CANVAS_SIZE + cellPx || cy < -cellPx || cy > CANVAS_SIZE + cellPx) continue;
        const intensity = Math.max(0.15, cell.count / maxCount);
        ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${intensity * 0.55})`;
        ctx.fillRect(cx - cellPx / 2, cy - cellPx / 2, cellPx, cellPx);
      }
    }

    const here = players.filter((p) => p.world === dimension);
    for (const p of here) {
      const { cx, cy } = worldToCanvas(p.x, p.z, center);
      if (cx < 0 || cx > CANVAS_SIZE || cy < 0 || cy > CANVAS_SIZE) continue;

      const dotColor = p.health <= 6 ? '#ff5d7a' : '#5ed8ff';
      ctx.shadowColor = dotColor;
      ctx.shadowBlur = 10;
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      const rad = (p.yaw * Math.PI) / 180;
      ctx.strokeStyle = '#aab4ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.sin(rad) * 14, cy - Math.cos(rad) * 14);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(p.name, cx + 9, cy - 9);
    }

    if (editMode && selection) {
      const a = worldToCanvas(selection.x1, selection.z1, center);
      const b = worldToCanvas(selection.x2, selection.z2, center);
      const x = Math.min(a.cx, b.cx);
      const y = Math.min(a.cy, b.cy);
      const w = Math.abs(b.cx - a.cx);
      const h = Math.abs(b.cy - a.cy);
      ctx.fillStyle = 'rgba(255,93,122,0.18)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,93,122,0.9)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }
  }, [players, dimension, heatCells, heatType, editMode, selection, center]);

  return (
    <div>
      <div className="topbar">
        <h1>Живая карта</h1>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="hint" style={{ marginBottom: 12 }}>
        Показывает координаты игроков в реальном времени (обновление раз в 2 сек). Это не рендер рельефа
        (как Dynmap) — просто позиции на плоскости по X/Z.
      </div>

      <div className="row" style={{ marginBottom: 12, gap: 8, alignItems: 'center' }}>
        {DIMENSIONS.map((d) => (
          <button
            key={d.key}
            className={`btn small ${dimension === d.key ? 'primary' : ''}`}
            onClick={() => setDimension(d.key)}
          >
            {d.label} ({players.filter((p) => p.world === d.key).length})
          </button>
        ))}
        <span className="hint">Центр карты: {center.x}, {center.z}</span>
        <button className="btn small" onClick={() => recenterOnPlayers(dimension, players)} disabled={players.filter((p) => p.world === dimension).length === 0}>
          🎯 Центр на игроков
        </button>
      </div>

      <div className="row" style={{ marginBottom: 12, gap: 8, alignItems: 'center' }}>
        <span className="hint">Тепловая карта:</span>
        {[
          { key: 'off', label: 'Выкл' },
          { key: 'death', label: 'Смерти' },
          { key: 'build', label: 'Постройки' },
          { key: 'tnt', label: 'Тротил' }
        ].map((o) => (
          <button
            key={o.key}
            className={`btn small ${heatType === o.key ? 'primary' : ''}`}
            onClick={() => setHeatType(o.key)}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className="row" style={{ marginBottom: 12, gap: 8, alignItems: 'center' }}>
        <button className={`btn small ${editMode ? 'primary' : ''}`} onClick={() => { setEditMode((v) => !v); setSelection(null); }}>
          {editMode ? 'Режим редактирования: вкл' : 'Редактор региона (//set 0)'}
        </button>
        {editMode && <span className="hint">Зажми и потяни на карте, чтобы выделить область для очистки</span>}
      </div>

      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div className="card" style={{ padding: 8 }}>
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            style={{ borderRadius: 8, cursor: editMode ? 'crosshair' : 'default' }}
            onMouseDown={onCanvasMouseDown}
            onMouseMove={onCanvasMouseMove}
            onMouseUp={onCanvasMouseUp}
            onMouseLeave={onCanvasMouseUp}
          />
          {editMode && selection && (
            <div style={{ marginTop: 10 }}>
              <div className="hint" style={{ marginBottom: 6 }}>
                X: {Math.min(selection.x1, selection.x2)}..{Math.max(selection.x1, selection.x2)}, Z:{' '}
                {Math.min(selection.z1, selection.z2)}..{Math.max(selection.z1, selection.z2)}
              </div>
              <div className="row" style={{ gap: 10, marginBottom: 8 }}>
                <div className="field">
                  <label>Y мин</label>
                  <input
                    type="number"
                    value={yRange.yMin}
                    onChange={(e) => setYRange({ ...yRange, yMin: Number(e.target.value) })}
                    style={{ width: 80 }}
                  />
                </div>
                <div className="field">
                  <label>Y макс</label>
                  <input
                    type="number"
                    value={yRange.yMax}
                    onChange={(e) => setYRange({ ...yRange, yMax: Number(e.target.value) })}
                    style={{ width: 80 }}
                  />
                </div>
              </div>
              <div className="hint" style={{ marginBottom: 8 }}>
                Объём: ~{selectionVolume().toLocaleString('ru-RU')} блоков
              </div>
              <button className="btn small danger" disabled={clearBusy} onClick={clearRegion}>
                {clearBusy ? 'Очищаю…' : 'Очистить область (поставить воздух)'}
              </button>
              {clearResult && (
                <div className={clearResult.ok ? 'hint' : 'error-banner'} style={{ marginTop: 8 }}>
                  {clearResult.ok
                    ? `Готово: очищено ${clearResult.volume.toLocaleString('ru-RU')} блоков`
                    : clearResult.error === 'volume-too-large'
                      ? `Слишком большая область (${clearResult.volume.toLocaleString('ru-RU')} блоков, лимит ${clearResult.max.toLocaleString('ru-RU')}) — выдели меньше`
                      : 'Не удалось очистить область'}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="card" style={{ minWidth: 260 }}>
          <h3 style={{ marginTop: 0 }}>Игроки здесь</h3>
          <div className="field" style={{ marginBottom: 10 }}>
            <label className="hint">Твой ник (для телепортации к игроку)</label>
            <input
              type="text"
              value={myNick}
              onChange={(e) => saveNick(e.target.value)}
              placeholder="Например, jrGmirakov"
            />
            {tpError && <div className="hint" style={{ color: 'var(--red)', marginTop: 4 }}>{tpError}</div>}
          </div>
          {players
            .filter((p) => p.world === dimension)
            .map((p) => (
              <div key={p.name} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', gap: 8 }}>
                <div>
                  <div>{p.name}</div>
                  <span className="hint">
                    {Math.round(p.x)}, {Math.round(p.y)}, {Math.round(p.z)}
                  </span>
                </div>
                <button
                  className="btn small"
                  disabled={tpBusy === p.name}
                  onClick={() => teleportTo(p.name)}
                  title="Телепортироваться к игроку (нужны права администратора)"
                >
                  {tpBusy === p.name ? '…' : '⇒ Тепнуться'}
                </button>
              </div>
            ))}
          {players.filter((p) => p.world === dimension).length === 0 && (
            <div className="empty-state">Никого нет в этом измерении</div>
          )}
        </div>
      </div>

      <OnlineHeatmapCard />
    </div>
  );
}
