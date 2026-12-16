/* SvgContext – podmnožina API CanvasRenderingContext2D, která místo kreslení sestaví SVG.
 * Navíc umí layer(id, label): následující prvky se vkládají do pojmenované vrstvy
 * (<g inkscape:groupmode="layer">), kterou Inkscape i Illustrator zobrazí jako samostatnou vrstvu.
 * Podporuje jen to, co používá app.js: cesty (moveTo/lineTo/arc/ellipse/closePath), fill/stroke,
 * fillRect, fillText, radiální gradient, clip, save/restore, translate/rotate, setLineDash, measureText. */
(() => {
  'use strict';

  const TAU = 2 * Math.PI;
  const num = (v) => String(+v.toFixed(2));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function parseColor(c) {
    const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(c);
    if (m) return [`rgb(${m[1]},${m[2]},${m[3]})`, +m[4]];
    return [c, 1];
  }

  function parseFont(f) {
    const m = /^(?:(\d{3}|bold|normal)\s+)?([\d.]+)px\s+(.+)$/.exec(String(f).trim());
    if (!m) return { weight: null, size: 10, family: 'sans-serif' };
    return { weight: m[1] && m[1] !== '400' && m[1] !== 'normal' ? m[1] : null, size: +m[2], family: m[3] };
  }

  class SvgContext {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.defs = [];
      this.layers = [];
      this.layerMap = new Map();
      this.current = null;
      this.idSeq = 0;
      this.fillStyle = '#000';
      this.strokeStyle = '#000';
      this.lineWidth = 1;
      this.font = '10px sans-serif';
      this.textAlign = 'start';
      this.textBaseline = 'alphabetic';
      this.lineCap = 'butt';
      this.lineJoin = 'miter';
      this._dash = [];
      this._m = [1, 0, 0, 1, 0, 0];
      this._clip = null;
      this._stack = [];
      this._measure = document.createElement('canvas').getContext('2d');
      this.beginPath();
      this.layer('ostatni', 'Ostatní');
    }

    // --- vrstvy ---
    layer(id, label) {
      if (!this.layerMap.has(id)) {
        const l = { id, label: label || id, items: [] };
        this.layerMap.set(id, l);
        this.layers.push(l);
      }
      this.current = this.layerMap.get(id);
    }

    // --- stav ---
    save() {
      this._stack.push({
        fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, font: this.font,
        textAlign: this.textAlign, textBaseline: this.textBaseline, lineCap: this.lineCap, lineJoin: this.lineJoin, dash: this._dash, m: this._m.slice(), clip: this._clip,
      });
    }
    restore() {
      const s = this._stack.pop();
      if (!s) return;
      Object.assign(this, { fillStyle: s.fillStyle, strokeStyle: s.strokeStyle, lineWidth: s.lineWidth, font: s.font, textAlign: s.textAlign, textBaseline: s.textBaseline, lineCap: s.lineCap, lineJoin: s.lineJoin });
      this._dash = s.dash; this._m = s.m; this._clip = s.clip;
    }
    setLineDash(a) { this._dash = a.slice(); }
    setTransform(a, b, c, d, e, f) { this._m = [a, b, c, d, e, f]; }
    translate(x, y) { const m = this._m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
    rotate(t) {
      const [a, b, c, d] = this._m, co = Math.cos(t), si = Math.sin(t);
      this._m[0] = a * co + c * si; this._m[1] = b * co + d * si;
      this._m[2] = -a * si + c * co; this._m[3] = -b * si + d * co;
    }

    // --- cesty ---
    beginPath() { this._d = []; this._has = false; this._circle = null; }
    moveTo(x, y) { this._d.push(`M${num(x)} ${num(y)}`); this._has = true; this._circle = null; }
    lineTo(x, y) {
      if (!this._has) return this.moveTo(x, y);
      this._d.push(`L${num(x)} ${num(y)}`); this._circle = null;
    }
    closePath() { this._d.push('Z'); }
    arc(x, y, r, a0, a1, ccw) { this.ellipse(x, y, r, r, 0, a0, a1, ccw); }
    ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
      const span = ccw ? a0 - a1 : a1 - a0;
      const full = span >= TAU - 1e-9;
      const delta = full ? TAU : ((span % TAU) + TAU) % TAU;
      const co = Math.cos(rot), si = Math.sin(rot);
      const pt = (a) => {
        const px = rx * Math.cos(a), py = ry * Math.sin(a);
        return [x + px * co - py * si, y + px * si + py * co];
      };
      const wasEmpty = this._d.length === 0;
      const [sx, sy] = pt(a0);
      if (this._has) this._d.push(`L${num(sx)} ${num(sy)}`); else this._d.push(`M${num(sx)} ${num(sy)}`);
      this._has = true;
      const sweep = ccw ? 0 : 1, dir = ccw ? -1 : 1;
      const rotDeg = num((rot * 180) / Math.PI);
      const arcTo = (a, large) => { const [ex, ey] = pt(a); this._d.push(`A${num(rx)} ${num(ry)} ${rotDeg} ${large} ${sweep} ${num(ex)} ${num(ey)}`); };
      if (full) { arcTo(a0 + dir * Math.PI, 0); arcTo(a0, 0); }
      else arcTo(a0 + dir * delta, delta > Math.PI ? 1 : 0);
      this._circle = wasEmpty && full && rx === ry ? { x, y, r: rx } : null;
    }

    // --- styl a výstup prvků ---
    _transformAttr() {
      const m = this._m;
      if (m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0) return '';
      return ` transform="matrix(${m.map(num).join(' ')})"`;
    }
    _paint(style, kind) {
      if (style && typeof style === 'object' && style.svgId) {
        if (!style.emitted) { this.defs.push(style.toSvg()); style.emitted = true; }
        return ` ${kind}="url(#${style.svgId})"`;
      }
      const [c, a] = parseColor(style);
      return ` ${kind}="${esc(c)}"${a < 1 ? ` ${kind}-opacity="${num(a)}"` : ''}`;
    }
    _shape() {
      if (this._circle) return `<circle cx="${num(this._circle.x)}" cy="${num(this._circle.y)}" r="${num(this._circle.r)}"`;
      return `<path d="${this._d.join('')}"`;
    }
    _emit(el) {
      // clip-path se vyhodnocuje v souřadnicích prvku včetně jeho transformace,
      // proto se transformované prvky obalí skupinou, která ořez nese.
      if (this._clip) {
        el = this._transformAttr()
          ? `<g clip-path="url(#${this._clip})">${el}</g>`
          : el.replace(/^<(\w+)/, `<$1 clip-path="url(#${this._clip})"`);
      }
      this.current.items.push(el);
    }

    fill() {
      if (!this._d.length) return;
      this._emit(`${this._shape()}${this._paint(this.fillStyle, 'fill')}${this._transformAttr()}/>`);
    }
    stroke() {
      if (!this._d.length) return;
      const dash = this._dash.length ? ` stroke-dasharray="${this._dash.map(num).join(' ')}"` : '';
      this._emit(`${this._shape()} fill="none"${this._paint(this.strokeStyle, 'stroke')} stroke-width="${num(this.lineWidth)}"${dash}${this.lineCap !== 'butt' ? ` stroke-linecap="${this.lineCap}"` : ''}${this.lineJoin !== 'miter' ? ` stroke-linejoin="${this.lineJoin}"` : ''}${this._transformAttr()}/>`);
    }
    clip() {
      const id = 'clip' + ++this.idSeq;
      this.defs.push(`<clipPath id="${id}"><path d="${this._d.join('')}"${this._transformAttr()}/></clipPath>`);
      this._clip = id;
    }
    clearRect() {}
    fillRect(x, y, w, h) {
      this._emit(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"${this._paint(this.fillStyle, 'fill')}${this._transformAttr()}/>`);
    }
    fillText(text, x, y) {
      const f = parseFont(this.font);
      const anchor = { center: 'middle', right: 'end', end: 'end' }[this.textAlign] || 'start';
      const base = { middle: 'central', top: 'hanging', hanging: 'hanging', bottom: 'text-after-edge' }[this.textBaseline];
      this._emit(`<text x="${num(x)}" y="${num(y)}" font-family="${esc(f.family)}" font-size="${num(f.size)}"` +
        `${f.weight ? ` font-weight="${f.weight}"` : ''}${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}` +
        `${base ? ` dominant-baseline="${base}"` : ''}${this._paint(this.fillStyle, 'fill')}${this._transformAttr()}>${esc(text)}</text>`);
    }
    measureText(t) { this._measure.font = this.font; return this._measure.measureText(t); }
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      const id = 'grad' + ++this.idSeq;
      const stops = [];
      return {
        svgId: id,
        addColorStop(o, c) { stops.push([o, c]); },
        toSvg: () => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${num(x1)}" cy="${num(y1)}" r="${num(r1)}" fx="${num(x0)}" fy="${num(y0)}" fr="${num(r0)}">` +
          stops.map(([o, c]) => { const [col, a] = parseColor(c); return `<stop offset="${num(o)}" stop-color="${esc(col)}"${a < 1 ? ` stop-opacity="${num(a)}"` : ''}/>`; }).join('') +
          '</radialGradient>',
      };
    }

    toString(meta = {}) {
      const layers = this.layers.filter((l) => l.items.length).map((l) =>
        `  <g id="${esc(l.id)}" inkscape:groupmode="layer" inkscape:label="${esc(l.label)}">\n    ${l.items.join('\n    ')}\n  </g>`);
      return `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ` +
        `width="${meta.widthAttr || num(this.width)}" height="${meta.heightAttr || num(this.height)}" viewBox="0 0 ${num(this.width)} ${num(this.height)}">\n` +
        (meta.title ? `  <title>${esc(meta.title)}</title>\n` : '') +
        (meta.desc ? `  <desc>${esc(meta.desc)}</desc>\n` : '') +
        `  <defs>${this.defs.join('')}</defs>\n${layers.join('\n')}\n</svg>\n`;
    }
  }

  window.SvgContext = SvgContext;
})();
