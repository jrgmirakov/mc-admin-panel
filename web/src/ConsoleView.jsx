import { parseConsoleLine } from './consoleFormat.js';

export default function ConsoleView({ lines, emptyText }) {
  if (!lines || lines.length === 0) {
    return <div style={{ color: 'var(--text-dim)' }}>{emptyText}</div>;
  }
  return (
    <>
      {lines.map((line, i) => (
        <div className="console-line" key={i}>
          {parseConsoleLine(line).map((seg, j) => (
            <span key={j} className={seg.classes.join(' ')} style={seg.style}>
              {seg.text}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}
