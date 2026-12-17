/* Režim „pro budoucí civilizaci“: deska s údaji, ze kterých lze bez znalosti našich hodin, kalendáře
 * a zeměpisných konvencí zpětně určit okamžik a místo – stačí umět spočítat pohyby těles.
 *
 * - okamžik nesou polohy Slunce, Měsíce a planet (hlavně Měsíce: ~0,55″ za sekundu),
 * - místo nesou výšky a azimuty referenčních hvězd a volitelný profil obzoru,
 * - všechny úhly jsou geometrické (bez atmosférické refrakce), topocentrické, ve stupních,
 * - klíč na desce vysvětluje zápis čísel, úhlů, výšky, azimutu a číslování planet.
 *
 * Používá window.Astronomy, window.REF_STARS (js/refstars.js) a window.StrokeFont. */
(() => {
  'use strict';

  const RAD = Math.PI / 180;
  const MAS = RAD / 3600000;
  const C_AU_PER_DAY = 173.1446326846693;
  const AU_PER_PC = 206264.806247;
  const LETTERS = 'ABCDEFGHIJKL';
  const PLANET_ORDER = { Mercury: 1, Venus: 2, Mars: 4, Jupiter: 5, Saturn: 6, Uranus: 7, Neptune: 8 };

  // ---------- ΔT ----------
  // Astronomy Engine předpovídá ΔT polynomem, který je pro rok 2026 asi o 6 s větší než skutečnost
  // (Měsíc by se posunul o ~3″). Od roku 1972 platí TT = UTC + (TAI − UTC) + 32,184 s; UT1 − UTC (< 0,9 s)
  // zanedbáváme, tj. zadaný čas UTC se bere jako UT1.
  const LEAP = [
    [1972, 0, 10], [1972, 6, 11], [1973, 0, 12], [1974, 0, 13], [1975, 0, 14], [1976, 0, 15], [1977, 0, 16],
    [1978, 0, 17], [1979, 0, 18], [1980, 0, 19], [1981, 6, 20], [1982, 6, 21], [1983, 6, 22], [1985, 6, 23],
    [1988, 0, 24], [1990, 0, 25], [1991, 0, 26], [1992, 6, 27], [1993, 6, 28], [1994, 6, 29], [1996, 0, 30],
    [1997, 6, 31], [1999, 0, 32], [2006, 0, 33], [2009, 0, 34], [2012, 6, 35], [2015, 6, 36], [2017, 0, 37],
  ];
  function installDeltaT(A) {
    const base = A.DeltaT_EspenakMeeus;
    const J2000 = Date.UTC(2000, 0, 1, 12);
    const table = LEAP.map(([y, m, v]) => [(Date.UTC(y, m, 1) - J2000) / 864e5, v + 32.184]);
    const start = table[0][0];
    // po roce 2035 se vrací k modelu, posunutému tak, aby navazoval
    const end = (Date.UTC(2035, 0, 1) - J2000) / 864e5;
    const shift = base(end) - table[table.length - 1][1];
    A.SetDeltaTFunction((ut) => {
      if (ut < start) return base(ut);
      if (ut >= end) return base(ut) - shift;
      let v = table[0][1];
      for (const [d, x] of table) { if (ut >= d) v = x; else break; }
      return v;
    });
  }

  // ---------- Vektory ----------
  const unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n]; };
  function altAzVec(alt, az) {
    const ca = Math.cos(alt * RAD);
    return [ca * Math.cos(az * RAD), ca * Math.sin(az * RAD), Math.sin(alt * RAD)];
  }
  /** Úhlová vzdálenost dvou směrů daných výškou a azimutem (°), numericky stabilní i pro malé úhly. */
  function separation(a, b) {
    const u = altAzVec(a.alt, a.az), v = altAzVec(b.alt, b.az);
    const cx = u[1] * v[2] - u[2] * v[1], cy = u[2] * v[0] - u[0] * v[2], cz = u[0] * v[1] - u[1] * v[0];
    return Math.atan2(Math.hypot(cx, cy, cz), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / RAD;
  }

  /** Zdánlivý směr hvězdy (EQJ) pro pozorovatele: vlastní pohyb, roční paralaxa a aberace (roční i denní). */
  function starApparent(star, years, obsPos, obsVel) {
    const [, , raDeg, decDeg, pmRa, pmDec, distPc] = star;
    const ra = raDeg * RAD, dec = decDeg * RAD;
    const cr = Math.cos(ra), sr = Math.sin(ra), cd = Math.cos(dec), sd = Math.sin(dec);
    const u0 = [cd * cr, cd * sr, sd];
    const eRa = [-sr, cr, 0], eDec = [-sd * cr, -sd * sr, cd];
    const a = pmRa * MAS * years, d = pmDec * MAS * years;
    let p = unit([u0[0] + a * eRa[0] + d * eDec[0], u0[1] + a * eRa[1] + d * eDec[1], u0[2] + a * eRa[2] + d * eDec[2]]);
    if (distPc > 0) {
      const r = distPc * AU_PER_PC;
      p = unit([p[0] * r - obsPos[0], p[1] * r - obsPos[1], p[2] * r - obsPos[2]]);
    }
    return unit([p[0] + obsVel[0] / C_AU_PER_DAY, p[1] + obsVel[1] / C_AU_PER_DAY, p[2] + obsVel[2] / C_AU_PER_DAY]);
  }

  /** Spočítá údaje desky. sky = výsledek computeSky (tělesa už bez refrakce), refr = parametr refrakce mapy. */
  function compute(A, t, obs, sky, opts, refr) {
    const earth = A.BaryState(A.Body.Earth, t);
    const os = A.ObserverState(t, obs, false);
    const obsPos = [earth.x + os.x, earth.y + os.y, earth.z + os.z];
    const obsVel = [earth.vx + os.vx, earth.vy + os.vy, earth.vz + os.vz];
    const years = t.tt / 365.25;
    const rotJ = A.Rotation_EQJ_HOR(t, obs);
    const hor = (rot, v) => {
      const h = A.HorizonFromVector(A.RotateVector(rot, new A.Vector(v[0], v[1], v[2], t)), refr);
      return { alt: h.lat, az: h.lon };
    };

    const moon = sky.moon;
    const cands = (window.REF_STARS || [])
      .map((s) => ({ hip: s[0], name: s[1], mag: s[7], ...hor(rotJ, starApparent(s, years, obsPos, obsVel)) }))
      .filter((s) => s.alt >= opts.minAlt)
      .sort((a, b) => a.mag - b.mag);
    // nejjasnější, ale rozprostřené po obloze (lepší geometrie řešení i čitelnost mapy)
    const chosen = [];
    for (const minSep of [20, 10, 0]) {
      for (const c of cands) {
        if (chosen.length >= opts.nStars) break;
        if (!chosen.includes(c) && chosen.every((q) => separation(q, c) >= minSep)) chosen.push(c);
      }
    }
    const stars = chosen.sort((a, b) => a.mag - b.mag)
      .map((s, i) => ({ ...s, letter: LETTERS[i], dMoon: separation(s, moon) }));

    const bodies = sky.bodies.map((b) => ({
      id: b.id, alt: b.alt, az: b.az, fraction: b.fraction,
      index: PLANET_ORDER[b.id] || 0,
      dMoon: b.id === 'Moon' ? null : separation(b, moon),
    }));

    // viditelný nebeský pól data (na severní polokouli k němu míří azimut 0)
    const southern = obs.latitude < 0;
    const pole = hor(A.Rotation_EQD_HOR(t, obs), [0, 0, southern ? -1 : 1]);

    return { stars, bodies, pole, southern, horizon: opts.horizon || [], decimals: opts.decimals };
  }

  // ---------- Profil obzoru ----------
  /** "az výška" po řádcích nebo střednících; vrací seřazené [[az, výška], ...], [] pro prázdný vstup, null pro chybu. */
  function parseHorizon(text) {
    const out = [];
    for (const raw of String(text || '').split(/[;\n]+/)) {
      const s = raw.trim();
      if (!s) continue;
      let parts = s.split(/[\s:]+/);
      if (parts.length === 1) parts = s.split(',');
      else parts = parts.map((p) => p.replace(',', '.'));
      if (parts.length !== 2) return null;
      const az = parseFloat(parts[0]), alt = parseFloat(parts[1]);
      if (!Number.isFinite(az) || !Number.isFinite(alt) || alt < -10 || alt > 60) return null;
      out.push([((az % 360) + 360) % 360, alt]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  const horizonToString = (h) => h.map(([az, alt]) => `${+az.toFixed(2)}:${+alt.toFixed(2)}`).join(';');

  /** Výška obzoru v daném azimutu – lineární interpolace přes 360° → 0°. */
  function horizonAt(h, az) {
    if (!h.length) return 0;
    if (h.length === 1) return h[0][1];
    for (let i = 0; i < h.length; i++) {
      const [a0, h0] = h[i], [a1raw, h1] = h[(i + 1) % h.length];
      const a1 = i + 1 < h.length ? a1raw : a1raw + 360;
      let x = az;
      if (x < a0) x += 360;
      if (x >= a0 && x <= a1) return a1 === a0 ? h0 : h0 + ((h1 - h0) * (x - a0)) / (a1 - a0);
    }
    return h[0][1];
  }

  // ---------- Značky na mapě ----------
  /** Šipka – lomená čára hrotu v bodě (x, y) ve směru (dx, dy). */
  function arrowHead(x, y, dx, dy, len) {
    const n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
    return [x - len * ux - 0.6 * len * uy, y - len * uy + 0.6 * len * ux, x, y, x - len * ux + 0.6 * len * uy, y - len * uy - 0.6 * len * ux];
  }

  /** Nebeský pól: křížek a tři oblouky stop hvězd se šipkou ve směru otáčení oblohy
   *  (při pohledu vzhůru k severnímu pólu proti směru hodinových ručiček, k jižnímu po směru). */
  function poleSymbol(x, y, s, ccw = true, rings = [5, 8, 11]) {
    const out = [[x - 2 * s, y, x + 2 * s, y], [x, y - 2 * s, x, y + 2 * s]];
    const dir = ccw ? -1 : 1;
    rings.forEach((r, k) => {
      const p = [];
      const a0 = (150 + k * 40) * RAD, span = 220 * RAD;
      for (let i = 0; i <= 24; i++) { const a = a0 + (dir * span * i) / 24; p.push(x + r * s * Math.cos(a), y + r * s * Math.sin(a)); }
      out.push(p);
      if (k === rings.length - 1) {
        const a = a0 + dir * span;
        out.push(arrowHead(x + r * s * Math.cos(a), y + r * s * Math.sin(a), -dir * Math.sin(a), dir * Math.cos(a), 3.2 * s));
      }
    });
    return out;
  }

  /** Kreslí do mapy pól, profil obzoru a kroužky referenčních hvězd. g = {poly(list), circle(x, y, r)}. */
  function drawMapOverlay(g, proj, L, s, lat) {
    if (L.horizon.length) {
      const p = [];
      for (let az = 0; az <= 360; az += 1) p.push(...proj(Math.max(0, horizonAt(L.horizon, az % 360)), az));
      g.poly([p]);
    }
    if (L.pole.alt > 0) {
      const [x, y] = proj(L.pole.alt, L.pole.az);
      g.poly(poleSymbol(x, y, s, lat >= 0));
    }
    for (const st of L.stars) {
      const [x, y] = proj(st.alt, st.az);
      g.circle(x, y, 6 * s);
    }
  }

  const bodyLabel = (id) => (PLANET_ORDER[id] ? String(PLANET_ORDER[id]) : '');

  // ---------- Deska ----------
  /** Nástroj pro kreslení desky: canvas/SvgContext s výplněmi, nebo jen tahy (CNC). */
  function makeIO(ctx, cnc, lw) {
    ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (ctx.setLineDash) ctx.setLineDash([]);
    const io = {
      cnc,
      color(c) { if (!cnc) { ctx.strokeStyle = c; ctx.fillStyle = c; } },
      poly(list) {
        const l = list.filter((p) => p.length >= 4);
        if (!l.length) return;
        ctx.beginPath();
        for (const p of l) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
        ctx.stroke();
      },
      circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke(); },
      dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); if (cnc) ctx.stroke(); else ctx.fill(); },
      text(str, x, y, size, align = 'left', baseline = 'alphabetic') {
        if (cnc) { io.poly(window.StrokeFont.layout(str, x, y, size, align, baseline).lines); return; }
        ctx.font = `${size}px system-ui, sans-serif`;
        ctx.textAlign = align; ctx.textBaseline = baseline;
        ctx.fillText(str, x, y);
      },
    };
    return io;
  }
  const NULL_IO = { cnc: true, color() {}, poly() {}, circle() {}, dot() {}, text() {} };

  const COL = { ink: '#e6e9f2', muted: '#8f9ab5', accent: '#f2c66d' };

  function fmt(v, dec, signed) {
    const t = Math.abs(v).toFixed(dec);
    if (!signed) return t;
    return (v < 0 && +t !== 0 ? '-' : '+') + t;
  }

  const star = (x, y, a) => [90, 30, 150].map((ang) => {
    const dx = a * Math.cos(ang * RAD), dy = a * Math.sin(ang * RAD);
    return [x - dx, y - dy, x + dx, y + dy];
  });
  const arcPts = (x, y, r, a0, a1, n = 20) => {
    const p = [];
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; p.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
    return p;
  };
  function sunSymbol(io, x, y, r) {
    io.circle(x, y, r);
    io.poly(Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      return [x + 1.45 * r * Math.cos(a), y + 1.45 * r * Math.sin(a), x + 2 * r * Math.cos(a), y + 2 * r * Math.sin(a)];
    }));
  }
  function moonSymbol(io, x, y, r) {
    io.circle(x, y, r);
    io.poly([arcPts(x + 0.5 * r, y, r * 0.87, -2.1, 2.1)]); // srpek
  }
  /** Vycházející Slunce – určuje východ. */
  function risingSun(io, x, y, r) {
    io.poly([[x - 2 * r, y, x + 2 * r, y], arcPts(x, y, r, Math.PI, 2 * Math.PI, 12)]);
    io.poly([[x, y - 1.4 * r, x, y - 2.8 * r], arrowHead(x, y - 2.8 * r, 0, -1, 0.9 * r)]);
  }

  /** Nakreslí desku od y0 do šířky W; vrací její výšku. s = W / 800. */
  function drawPlate(io, W, y0, L, s) {
    const m = 24 * s, X0 = m, Wd = W - 2 * m;
    const dec = L.decimals;
    // Deska je záměrně beze slov: jazyk nepřežije, význam nesou klíč, ikony a čísla.
    let y = y0 + 6 * s;
    io.color(COL.ink);

    // ===== 1. Klíč =====
    const bw = Wd / 4;
    // 1a čísla: číslice s odpovídajícím počtem teček, desetinný zlomek
    {
      const bx = X0;
      for (let n = 0; n <= 9; n++) {
        const col = n % 5, row = Math.floor(n / 5);
        const x = bx + 14 * s + col * 34 * s, yb = y + 26 * s + row * 46 * s;
        io.text(String(n), x + 4 * s, yb, 13 * s, 'center', 'alphabetic');
        for (let k = 0; k < n; k++) io.dot(x + (k % 3) * 4.5 * s, yb + 7 * s + Math.floor(k / 3) * 4.5 * s, 1.25 * s);
      }
      const bx0 = bx + 14 * s, bx1 = bx + 164 * s, by = y + 112 * s, bh = 7 * s, seg = (bx1 - bx0) / 10;
      io.poly([[bx0, by, bx1, by, bx1, by + bh, bx0, by + bh, bx0, by]]);
      const ticks = [];
      for (let i = 1; i < 10; i++) ticks.push([bx0 + i * seg, by, bx0 + i * seg, by + bh]);
      io.poly(ticks);
      io.poly([0.2, 0.4, 0.6, 0.8].map((f) => [bx0 + f * seg, by, bx0 + f * seg, by + bh])); // vyšrafovaná desetina
      io.text('0', bx0, by + bh + 12 * s, 9 * s, 'center');
      io.text('0.1', bx0 + seg, by + bh + 12 * s, 9 * s, 'center');
      io.text('1', bx1, by + bh + 12 * s, 9 * s, 'center');
    }
    // 1b úhel: kruh = 360, čtvrtina = 90
    {
      const bx = X0 + bw, cx = bx + bw / 2, cy = y + 66 * s, r = 40 * s;
      io.circle(cx, cy, r);
      const ticks = [];
      for (let i = 0; i < 36; i++) {
        const a = i * 10 * RAD, l = i % 9 === 0 ? 6 : 3;
        ticks.push([cx + r * Math.cos(a), cy + r * Math.sin(a), cx + (r - l * s) * Math.cos(a), cy + (r - l * s) * Math.sin(a)]);
      }
      io.poly(ticks);
      io.poly([[cx + r, cy, cx, cy, cx, cy - r], arcPts(cx, cy, 15 * s, 0, -Math.PI / 2, 10)]);
      io.text('90', cx + 21 * s, cy - 12 * s, 10 * s, 'center', 'middle');
      io.text('360', cx, cy + r + 18 * s, 11 * s, 'center', 'alphabetic');
    }
    // 1c výška: obzor kolmý k olovnici, + nad / - pod obzorem
    {
      const bx = X0 + 2 * bw, ox = bx + 40 * s, oy = y + 82 * s, len = 104 * s;
      io.poly([[bx + 12 * s, oy, bx + bw - 12 * s, oy]]);
      // olovnice: závěs, provázek, závaží a dál čárkovaně až k pozorovateli
      const top = y + 16 * s, bob = y + 40 * s;
      io.poly([[ox - 5 * s, top, ox + 5 * s, top], [ox, top, ox, bob - 4 * s],
        [ox - 3.5 * s, bob - 4 * s, ox + 3.5 * s, bob - 4 * s, ox, bob + 3 * s, ox - 3.5 * s, bob - 4 * s]]);
      const dash = [];
      for (let yy = bob + 7 * s; yy < oy - 9 * s; yy += 6 * s) dash.push([ox, yy, ox, Math.min(yy + 3 * s, oy - 9 * s)]);
      io.poly(dash);
      io.poly([[ox, oy - 7 * s, ox + 7 * s, oy - 7 * s, ox + 7 * s, oy]]); // pravý úhel
      const ground = [];
      for (let x = bx + 18 * s; x < ox - 2 * s; x += 6 * s) ground.push([x, oy + 1 * s, x - 5 * s, oy + 6 * s]); // země
      io.poly(ground);
      for (const [deg, lbl] of [[30, '+30'], [-20, '-20']]) {
        const a = -deg * RAD;
        const sx = ox + len * Math.cos(a), sy = oy + len * Math.sin(a);
        io.poly([[ox, oy, sx - 6 * s * Math.cos(a), sy - 6 * s * Math.sin(a)], ...star(sx, sy, 4.5 * s)]);
        io.poly([arcPts(ox, oy, 44 * s, 0, a, 12)]);
        io.text(lbl, ox + 58 * s * Math.cos(a / 2), oy + 58 * s * Math.sin(a / 2), 10 * s, 'left', 'middle');
      }
    }
    // 1d azimut: pohled vzhůru, od pólu přes východ (kde tělesa vycházejí)
    {
      const bx = X0 + 3 * bw, cx = bx + bw / 2 + 8 * s, cy = y + 82 * s, r = 38 * s;
      io.circle(cx, cy, r);
      io.poly(poleSymbol(cx, cy - r - 12 * s, s, true, [5, 9]));
      risingSun(io, cx - r - 18 * s, cy, 4 * s);
      const az = 60 * RAD; // na mapě (pohled vzhůru) roste azimut proti směru hodinových ručiček
      const px = cx - 0.78 * r * Math.sin(az), py = cy - 0.78 * r * Math.cos(az);
      io.poly([[cx, cy - r, cx, cy, px, py], ...star(px, py, 4 * s)]);
      io.poly([arcPts(cx, cy, 16 * s, -Math.PI / 2, -Math.PI / 2 - az, 12)]);
      io.poly([arrowHead(cx + 16 * s * Math.cos(-Math.PI / 2 - az), cy + 16 * s * Math.sin(-Math.PI / 2 - az), -Math.sin(Math.PI / 2 + az), Math.cos(Math.PI / 2 + az), 3.5 * s)]);
      io.text('60', cx - 2 * s, cy - 24 * s, 10 * s, 'right', 'middle');
    }
    y += 150 * s;

    // ===== 2. Sluneční soustava: pořadí planet, Země označena =====
    {
      const cy = y + 24 * s;
      sunSymbol(io, X0 + 12 * s, cy, 7 * s);
      const sizes = [2, 3, 3.2, 2.5, 6.5, 6, 4.2, 4];
      for (let i = 0; i < 8; i++) {
        const x = X0 + 64 * s + i * 66 * s;
        io.dot(x, cy, sizes[i] * s);
        if (i === 5) io.poly([[x - 10 * s, cy + 2.5 * s, x + 10 * s, cy - 2.5 * s]]); // prstenec Saturnu
        io.text(String(i + 1), x, cy + 20 * s, 11 * s, 'center');
        if (i === 2) {
          io.circle(x, cy, 7 * s);
          io.dot(x + 11 * s, cy - 4 * s, 1.1 * s);
          io.poly([[x, cy - 26 * s, x, cy - 11 * s], arrowHead(x, cy - 11 * s, 0, 1, 3.5 * s)]);
        }
      }
    }
    y += 66 * s;

    // ===== 3. Tabulky =====
    const rowH = 16 * s, fs = 11 * s;
    const cols = { alt: 132 * s, az: 216 * s, moon: 306 * s }; // pravé okraje sloupců
    const iconCenter = (right) => right - 30 * s;
    const altIcon = (cx, cy) => {
      io.poly([[cx - 13 * s, cy + 6 * s, cx + 13 * s, cy + 6 * s], [cx - 9 * s, cy + 6 * s, cx - 9 * s, cy - 10 * s],
        [cx - 9 * s, cy + 6 * s, cx + 9 * s, cy - 4 * s], arcPts(cx - 9 * s, cy + 6 * s, 10 * s, 0, -0.5, 6)]);
      io.poly(star(cx + 11 * s, cy - 5 * s, 2.5 * s));
    };
    const azIcon = (cx, cy) => {
      io.circle(cx, cy, 9 * s);
      io.poly(poleSymbol(cx, cy - 13 * s, s * 0.8, true, [4]));
      io.poly([[cx, cy - 9 * s, cx, cy, cx - 6 * s, cy - 3.5 * s], arcPts(cx, cy, 4.5 * s, -Math.PI / 2, -Math.PI / 2 - 1.05, 6)]);
    };
    const moonIcon = (cx, cy) => {
      moonSymbol(io, cx - 10 * s, cy, 4 * s);
      io.poly(star(cx + 11 * s, cy, 3 * s));
      io.poly([arcPts(cx, cy + 16 * s, 17 * s, -2.3, -0.84, 10)]);
    };
    const header = (x, yy) => {
      for (const [k, icon] of [['alt', altIcon], ['az', azIcon], ['moon', moonIcon]]) icon(x + iconCenter(cols[k]), yy + 14 * s);
    };
    const row = (x, yy, drawId, alt, az, dMoon) => {
      drawId(x + 8 * s, yy - 4 * s);
      io.text(fmt(alt, dec, true), x + cols.alt, yy, fs, 'right');
      io.text(fmt(az, dec, false), x + cols.az, yy, fs, 'right');
      if (dMoon != null) io.text(fmt(dMoon, dec, false), x + cols.moon, yy, fs, 'right');
    };
    {
      const xl = X0, xr = X0 + Wd / 2 + 10 * s;
      header(xl, y + 4 * s);
      header(xr, y + 4 * s);
      let yy = y + 46 * s;
      const order = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
      for (const id of order) {
        const b = L.bodies.find((q) => q.id === id);
        if (!b) continue;
        row(xl, yy, (x, cy) => {
          if (id === 'Sun') sunSymbol(io, x, cy, 3 * s);
          else if (id === 'Moon') moonSymbol(io, x, cy, 4.5 * s);
          else { io.dot(x - 2 * s, cy, 2 * s); io.text(String(b.index), x + 6 * s, cy + 4 * s, fs, 'left'); }
        }, b.alt, b.az, b.dMoon);
        yy += rowH;
      }
      let ys = y + 46 * s;
      for (const st of L.stars) {
        row(xr, ys, (x, cy) => { io.poly(star(x - 2 * s, cy, 3.5 * s)); io.text(st.letter, x + 6 * s, cy + 4 * s, fs, 'left'); }, st.alt, st.az, st.dMoon);
        ys += rowH;
      }
      y = Math.max(yy, ys) + 4 * s;
    }

    // ===== 4. Profil obzoru =====
    if (L.horizon.length) {
      y += 6 * s;
      const left = X0 + 28 * s, right = X0 + Wd - 8 * s, w = right - left;
      const base = y + 56 * s, hMax = Math.max(2, ...L.horizon.map((p) => p[1]));
      const top = Math.ceil(hMax);
      const scale = (40 * s) / top;
      const X = (az) => left + (az / 360) * w;
      const p = [];
      for (let az = 0; az <= 360; az += 1) p.push(X(az), base - Math.max(0, horizonAt(L.horizon, az % 360)) * scale);
      io.poly([p, [left, base, right, base], [left, base, left, base - top * scale], [left - 3 * s, base - top * scale, left + 3 * s, base - top * scale]]);
      io.text(`+${top}`, left - 5 * s, base - top * scale, 9 * s, 'right', 'middle');
      const ticks = [];
      for (let az = 0; az <= 360; az += 45) ticks.push([X(az), base, X(az), base + (az % 90 === 0 ? 5 : 3) * s]);
      io.poly(ticks);
      for (const az of [0, 90, 180, 270, 360]) io.text(String(az), X(az), base + 15 * s, 9 * s, 'center');
      // pól nad 0 a 360, vycházení nad 90
      io.poly(poleSymbol(X(0) + 12 * s, base - 50 * s, s * 0.8, true, [4, 7]));
      risingSun(io, X(90), base - 46 * s, 3 * s);
      y = base + 20 * s;
    }

    return y + 10 * s - y0;
  }

  const plateHeight = (W, L) => drawPlate(NULL_IO, W, 0, L, W / 800);

  window.Legacy = {
    installDeltaT, compute, drawMapOverlay, bodyLabel, parseHorizon, horizonToString,
    makeIO, drawPlate, plateHeight, separation, starApparent, COL,
  };
})();
