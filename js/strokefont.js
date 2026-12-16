/* Jednotahové písmo pro CNC: převádí text na lomené čáry (Hershey Sans 1-stroke, js/font.js).
 * Diakritika se skládá z rozkladu NFD (základní písmeno + čárka, háček, kroužek, přehláska…).
 * StrokeFont.layout(text, x, y, size, align, baseline) -> { lines: [[x0,y0,x1,y1,...], ...], width, height } */
(() => {
  'use strict';

  const F = window.HERSHEY_FONT;
  const CAP = F.capHeight; // 21 jednotek
  const UNITS_PER_SIZE = 30; // velikost písma 30 jednotek => výška verzálek 0,7 × size

  const circle = (cx, cy, r, n = 10) => {
    const p = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    return p;
  };

  // vlastní znaky, které v Hershey ASCII nejsou
  const EXTRA = {
    '°': [9, [circle(4.5, -18, 2.5)]],
    '·': [8, [circle(4, -8, 0.8, 6)]],
  };
  const ALIAS = {
    '′': "'", '″': '"', '−': '-', '–': '-', '—': '-', '‐': '-', '×': 'x', '’': "'", '‘': "'", '„': '"', '“': '"', '”': '"',
    ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ',
  };

  // diakritická znaménka; yb = spodní okraj znaménka, cx = střed znaku
  const MARKS = {
    '́': (cx, yb) => [[cx - 1, yb, cx + 2, yb - 4]], // čárka
    '̀': (cx, yb) => [[cx + 1, yb, cx - 2, yb - 4]],
    '̌': (cx, yb) => [[cx - 3, yb - 4, cx, yb, cx + 3, yb - 4]], // háček
    '̂': (cx, yb) => [[cx - 3, yb, cx, yb - 4, cx + 3, yb]],
    '̊': (cx, yb) => [circle(cx, yb - 2, 2)], // kroužek
    '̈': (cx, yb) => [circle(cx - 2.5, yb - 1.5, 0.7, 6), circle(cx + 2.5, yb - 1.5, 0.7, 6)],
    '̃': (cx, yb) => [[cx - 3.5, yb - 1.5, cx - 2, yb - 3.5, cx + 2, yb - 1, cx + 3.5, yb - 3]],
    '̧': (cx) => [[cx, 0, cx + 1.5, 2, cx - 1, 4]], // cedila
  };

  function baseGlyph(ch) {
    if (EXTRA[ch]) return EXTRA[ch];
    const c = ALIAS[ch] ?? ch;
    return F.glyphs[c.charCodeAt(0)] || F.glyphs[63]; // '?'
  }

  /** Vrátí [advance, lines] pro jeden (i složený) znak v jednotkách písma. */
  function glyph(cluster) {
    const parts = cluster.normalize('NFD');
    const base = parts[0];
    const marks = [...parts.slice(1)];
    let [adv, lines] = baseGlyph(base);
    if (!marks.length) return [adv, lines];
    lines = lines.slice();
    const lower = base !== base.toUpperCase();
    const tall = !lower || 'bdfhklt'.includes(base);
    if (base === 'i' || base === 'j') lines = lines.filter((l) => l.some((v, k) => k % 2 === 1 && v > -16)); // bez tečky
    let maxX = 0;
    for (const l of lines) for (let k = 0; k < l.length; k += 2) maxX = Math.max(maxX, l[k]);
    for (const m of marks) {
      if (m === '̌' && (base === 'd' || base === 't')) { // ď, ť: apostrof vpravo
        lines.push([maxX + 2.5, -21, maxX + 1.5, -17.5]);
        adv += 3;
        continue;
      }
      const fn = MARKS[m];
      if (fn) lines.push(...fn(adv / 2, tall ? -23.5 : -16.5));
    }
    return [adv, lines];
  }

  const cache = new Map();
  function cached(cluster) {
    if (!cache.has(cluster)) cache.set(cluster, glyph(cluster));
    return cache.get(cluster);
  }

  function clusters(text) {
    // znak + následující kombinující znaménka
    return String(text).normalize('NFC').match(/.[̀-ͯ]*/gsu) || [];
  }

  function measure(text, size) {
    const k = size / UNITS_PER_SIZE;
    let w = 0;
    for (const c of clusters(text)) w += cached(c)[0];
    return { width: w * k, height: CAP * k };
  }

  function layout(text, x, y, size, align = 'left', baseline = 'alphabetic') {
    const k = size / UNITS_PER_SIZE;
    const { width } = measure(text, size);
    let ox = x;
    if (align === 'center') ox -= width / 2;
    else if (align === 'right' || align === 'end') ox -= width;
    let by = y; // účaří
    if (baseline === 'middle') by = y + (CAP * k) / 2;
    else if (baseline === 'top' || baseline === 'hanging') by = y + CAP * k;
    const out = [];
    for (const c of clusters(text)) {
      const [adv, lines] = cached(c);
      for (const l of lines) {
        const p = new Array(l.length);
        for (let i = 0; i < l.length; i += 2) { p[i] = ox + l[i] * k; p[i + 1] = by + l[i + 1] * k; }
        out.push(p);
      }
      ox += adv * k;
    }
    return { lines: out, width, height: CAP * k };
  }

  window.StrokeFont = { layout, measure };
})();
