// Parses Minecraft section-sign formatting codes and ANSI SGR escape sequences into styled
// segments for rendering. Some plugins print raw ANSI codes without a real escape byte when
// they can't detect a color-capable terminal, so the escape byte is treated as optional.

const MC_COLORS = {
  '0': 'c-black', '1': 'c-dark-blue', '2': 'c-dark-green', '3': 'c-dark-aqua',
  '4': 'c-dark-red', '5': 'c-dark-purple', '6': 'c-gold', '7': 'c-gray',
  '8': 'c-dark-gray', '9': 'c-blue', a: 'c-green', b: 'c-aqua',
  c: 'c-red', d: 'c-light-purple', e: 'c-yellow', f: 'c-white'
};

const ANSI_16 = {
  30: 'c-black', 31: 'c-dark-red', 32: 'c-dark-green', 33: 'c-gold',
  34: 'c-dark-blue', 35: 'c-dark-purple', 36: 'c-dark-aqua', 37: 'c-gray',
  90: 'c-dark-gray', 91: 'c-red', 92: 'c-green', 93: 'c-yellow',
  94: 'c-blue', 95: 'c-light-purple', 96: 'c-aqua', 97: 'c-white'
};

// Minimal xterm 256-color palette approximation for the 16 base + 216 cube + 24 grayscale.
function ansi256ToHex(n) {
  if (n < 16) {
    const basic = ['#4b4f6b', '#d65f6f', '#37c48c', '#ffb454', '#5f6fd6', '#b06fd6', '#37b8c4', '#9aa0c2',
      '#6b7099', '#ff6b7a', '#5ee6a0', '#ffe86b', '#7dd8ff', '#d68fff', '#5ee6e6', '#eef0ff'];
    return basic[n];
  }
  if (n >= 232) {
    const gray = Math.round(((n - 232) / 23) * 255);
    return rgbToHex(gray, gray, gray);
  }
  const i = n - 16;
  const r = Math.floor(i / 36);
  const g = Math.floor((i % 36) / 6);
  const b = i % 6;
  const level = (v) => (v === 0 ? 0 : 55 + v * 40);
  return rgbToHex(level(r), level(g), level(b));
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

const ESC = String.fromCharCode(27);
const CODE_PATTERN = new RegExp('(' + ESC + '?\\[[0-9;]*m)|(§[0-9a-fk-or])', 'gi');
const STRIP_PATTERN = new RegExp(ESC + '?\\[|m', 'g');

export function parseConsoleLine(raw) {
  if (!raw) return [{ text: '', classes: [], style: {} }];

  const text = raw;
  const segments = [];
  let classes = [];
  let color = null;
  let bold = false, italic = false, underline = false, strike = false, obfuscated = false;

  function flags() {
    const c = [...classes];
    if (bold) c.push('console-bold');
    if (italic) c.push('console-italic');
    if (underline) c.push('console-underline');
    if (strike) c.push('console-strike');
    if (obfuscated) c.push('console-obfuscated');
    return c;
  }

  function pushText(t) {
    if (!t) return;
    segments.push({ text: t, classes: flags(), style: color ? { color } : {} });
  }

  let lastIndex = 0;
  let match;
  while ((match = CODE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) pushText(text.slice(lastIndex, match.index));
    lastIndex = CODE_PATTERN.lastIndex;

    if (match[1]) {
      const codes = match[1].replace(STRIP_PATTERN, '').split(';').filter(Boolean).map(Number);
      if (codes.length === 0) codes.push(0);
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        if (code === 0) {
          classes = []; color = null; bold = italic = underline = strike = obfuscated = false;
        } else if (code === 1) bold = true;
        else if (code === 3) italic = true;
        else if (code === 4) underline = true;
        else if (code === 9) strike = true;
        else if (code === 22) bold = false;
        else if (code === 23) italic = false;
        else if (code === 24) underline = false;
        else if (code === 29) strike = false;
        else if (code === 39) color = null;
        else if (ANSI_16[code]) { classes = [ANSI_16[code]]; color = null; }
        else if (code === 38 && codes[i + 1] === 5) { color = ansi256ToHex(codes[i + 2]); classes = []; i += 2; }
        else if (code === 38 && codes[i + 1] === 2) { color = rgbToHex(codes[i + 2], codes[i + 3], codes[i + 4]); classes = []; i += 4; }
      }
    } else if (match[2]) {
      const code = match[2].slice(1).toLowerCase();
      if (code === 'r') {
        classes = []; color = null; bold = italic = underline = strike = obfuscated = false;
      } else if (code === 'l') bold = true;
      else if (code === 'm') strike = true;
      else if (code === 'n') underline = true;
      else if (code === 'o') italic = true;
      else if (code === 'k') obfuscated = true;
      else if (MC_COLORS[code]) { classes = [MC_COLORS[code]]; color = null; bold = italic = underline = strike = obfuscated = false; }
    }
  }
  pushText(text.slice(lastIndex));

  return segments.length ? segments : [{ text: '', classes: [], style: {} }];
}
