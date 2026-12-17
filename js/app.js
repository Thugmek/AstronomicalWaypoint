/* Hvězdný otisk – mapa oblohy pro jedno místo a jeden okamžik.
 * Výpočty poloh: Astronomy Engine (window.Astronomy), katalog: window.SKY_DATA (js/data.js). */
(() => {
  'use strict';

  const A = window.Astronomy;
  const D = window.SKY_DATA;
  const LG = window.Legacy;
  LG.installDeltaT(A); // přesnější ΔT pro roky 1972–2035 (přestupné sekundy místo polynomu)
  const $ = (id) => document.getElementById(id);
  const RAD = Math.PI / 180;

  const DEFAULT = { lat: 50.0875, lon: 14.4214, elev: 235, place: 'Praha' };

  const BODIES = [
    { id: 'Sun', cz: 'Slunce', color: '#ffd34d' },
    { id: 'Moon', cz: 'Měsíc', color: '#f4f1e4' },
    { id: 'Mercury', cz: 'Merkur', color: '#cfc8bc' },
    { id: 'Venus', cz: 'Venuše', color: '#fff1bf' },
    { id: 'Mars', cz: 'Mars', color: '#ff8a5c' },
    { id: 'Jupiter', cz: 'Jupiter', color: '#f0d9b5' },
    { id: 'Saturn', cz: 'Saturn', color: '#e8c872' },
    { id: 'Uranus', cz: 'Uran', color: '#9fe3e8' },
    { id: 'Neptune', cz: 'Neptun', color: '#8fb0ff' },
  ];

  const COMPASS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
  const PHASES = ['nov', 'dorůstající srpek', 'první čtvrť', 'dorůstající Měsíc', 'úplněk', 'couvající Měsíc', 'poslední čtvrť', 'couvající srpek'];

  // ---------- Katalog: jednotkové vektory J2000 (spočítané jednou) ----------
  function unitVec(raDeg, decDeg) {
    const ra = raDeg * RAD, dec = decDeg * RAD, c = Math.cos(dec);
    return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
  }
  const STARS = D.stars.map(([ra, dec, mag, bv, ni]) => ({
    ra, dec, mag, bv, name: ni >= 0 ? D.names[ni] : '', v: unitVec(ra, dec),
  }));
  const LINES = Object.values(D.lines).flatMap((segs) => segs.map((seg) => seg.map(([ra, dec]) => unitVec(ra, dec))));
  const CONSTS = Object.entries(D.constellations).map(([abbr, c]) => ({ abbr, ...c, v: unitVec(c.ra, c.dec) }));
  const CONST_CZ = Object.fromEntries(CONSTS.map((c) => [c.abbr, c.cz]));

  // ---------- Parsování vstupů ----------
  function parseAngle(text, kind) {
    const s = String(text).trim().toUpperCase().replace(/,/g, '.');
    if (!s) return NaN;
    const nums = s.match(/\d+(?:\.\d+)?/g);
    if (!nums || nums.length > 3) return NaN;
    let v = parseFloat(nums[0]) + (nums[1] ? parseFloat(nums[1]) / 60 : 0) + (nums[2] ? parseFloat(nums[2]) / 3600 : 0);
    // N/E/V kladné; S (south), J (jih), W, Z (západ) záporné
    const neg = /^\s*-/.test(s) || (kind === 'lat' ? /[SJ]\s*$/.test(s) : /[WZ]\s*$/.test(s));
    if (neg) v = -v;
    const lim = kind === 'lat' ? 90 : 180;
    return Math.abs(v) <= lim ? v : NaN;
  }

  // ---------- Časová pásma ----------
  const BROWSER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const dtfCache = new Map();
  function dtf(tz) {
    if (!dtfCache.has(tz)) {
      dtfCache.set(tz, new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', era: 'short',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      }));
    }
    return dtfCache.get(tz);
  }
  function wallParts(ms, tz) {
    const p = {};
    for (const { type, value } of dtf(tz).formatToParts(new Date(ms))) p[type] = value;
    let y = +p.year;
    if (p.era === 'BC' || p.era === 'B') y = 1 - y;
    return { y, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
  }
  function utcFromParts({ y, mo, d, h, mi, s }) {
    const dt = new Date(0);
    dt.setUTCFullYear(y, mo - 1, d);
    dt.setUTCHours(h, mi, s, 0);
    return dt.getTime();
  }
  function tzOffset(ms, tz) {
    const sec = Math.floor(ms / 1000) * 1000;
    return utcFromParts(wallParts(sec, tz)) - sec;
  }
  function zonedToUtc(parts, tz) {
    const guess = utcFromParts(parts);
    let utc = guess - tzOffset(guess, tz);
    utc = guess - tzOffset(utc, tz); // druhá iterace kvůli přechodům letního času
    return utc;
  }
  const pad = (n, w = 2) => String(Math.abs(n)).padStart(w, '0');
  function toInputValue(ms, tz) {
    const p = wallParts(ms, tz);
    const y = p.y < 0 ? '-' + pad(p.y, 6) : pad(p.y, 4);
    return `${y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
  }
  function fromInputValue(v, tz) {
    const m = /^(-?\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(v);
    if (!m) return NaN;
    return zonedToUtc({ y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] || 0) }, tz);
  }
  function fmtLocal(ms, tz) {
    try {
      return new Intl.DateTimeFormat('cs-CZ', {
        timeZone: tz, dateStyle: 'long', timeStyle: 'long',
      }).format(new Date(ms));
    } catch { return new Date(ms).toISOString(); }
  }

  // ---------- Formátování ----------
  const fix = (x, n) => x.toFixed(n).replace('.', ',');
  function fmtHMS(hours) {
    let h = ((hours % 24) + 24) % 24;
    let tot = Math.round(h * 36000) / 10; // sekundy s 0,1 s
    if (tot >= 86400) tot -= 86400;
    const hh = Math.floor(tot / 3600), mm = Math.floor((tot % 3600) / 60), ss = tot % 60;
    return `${pad(hh)}h ${pad(mm)}m ${fix(ss, 1).padStart(4, '0')}s`;
  }
  function fmtDMS(deg) {
    const sign = deg < 0 ? '−' : '+';
    let tot = Math.round(Math.abs(deg) * 3600);
    const d = Math.floor(tot / 3600), m = Math.floor((tot % 3600) / 60), s = tot % 60;
    return `${sign}${pad(d)}° ${pad(m)}′ ${pad(s)}″`;
  }
  function fmtRAShort(hours) {
    const tot = Math.round((((hours % 24) + 24) % 24) * 3600) % 86400;
    return `${pad(Math.floor(tot / 3600))}h ${pad(Math.floor((tot % 3600) / 60))}m ${pad(tot % 60)}s`;
  }
  function fmtDecShort(deg) {
    const tot = Math.round(Math.abs(deg) * 60);
    return `${deg < 0 ? '−' : '+'}${pad(Math.floor(tot / 60))}° ${pad(tot % 60)}′`;
  }
  const compass = (az) => COMPASS[Math.round(az / 22.5) % 16];
  const fmtAz = (az) => `${fix(az, 1)}° ${compass(az)}`;
  const fmtAlt = (alt) => `${alt < 0 ? '−' : '+'}${fix(Math.abs(alt), 1)}°`;
  function fmtLatLon(lat, lon) {
    return `${fix(Math.abs(lat), 5)}° ${lat >= 0 ? 's. š.' : 'j. š.'}, ${fix(Math.abs(lon), 5)}° ${lon >= 0 ? 'v. d.' : 'z. d.'}`;
  }

  // ---------- Astronomie ----------
  function horFromUnit(rot, v, t, refr) {
    const h = A.HorizonFromVector(A.RotateVector(rot, new A.Vector(v[0], v[1], v[2], t)), refr);
    return { alt: h.lat, az: h.lon };
  }

  function twilight(alt) {
    if (alt > -0.833) return 'den';
    if (alt > -6) return 'občanský soumrak';
    if (alt > -12) return 'nautický soumrak';
    if (alt > -18) return 'astronomický soumrak';
    return 'astronomická noc';
  }

  function computeSky(st) {
    const t = A.MakeTime(new Date(st.utcMs));
    const obs = new A.Observer(st.lat, st.lon, st.elev);
    const rotJ = A.Rotation_EQJ_HOR(t, obs);
    // deska pro budoucnost pracuje s geometrickými úhly – mapa pak musí být také bez refrakce
    const refr = st.opts.legacy ? undefined : 'normal';

    const stars = STARS.map((s) => ({ ...s, ...horFromUnit(rotJ, s.v, t, refr) }));
    const lines = LINES.map((seg) => seg.map((v) => horFromUnit(rotJ, v, t, refr)));
    const consts = CONSTS.map((c) => ({ name: c.cz, ...horFromUnit(rotJ, c.v, t, refr) }));

    const rotE = A.Rotation_ECL_HOR(t, obs);
    const ecliptic = [];
    for (let l = 0; l <= 360; l += 2) ecliptic.push(horFromUnit(rotE, unitVec(l, 0), t, refr));
    const rotD = A.Rotation_EQD_HOR(t, obs);
    const equator = [];
    for (let r = 0; r <= 360; r += 2) equator.push(horFromUnit(rotD, unitVec(r, 0), t, refr));

    const bodies = BODIES.map((b) => {
      const eqd = A.Equator(b.id, t, obs, true, true);
      const eqj = A.Equator(b.id, t, obs, false, true);
      const hor = A.Horizon(t, obs, eqd.ra, eqd.dec, refr);
      let mag = -26.74, fraction = 1;
      if (b.id !== 'Sun') {
        const il = A.Illumination(b.id, t);
        mag = il.mag; fraction = il.phase_fraction;
      }
      return {
        ...b, alt: hor.altitude, az: hor.azimuth, ra: eqj.ra, dec: eqj.dec,
        mag, fraction, dist: eqd.dist, constellation: A.Constellation(eqj.ra, eqj.dec).symbol,
      };
    });
    const sun = bodies[0], moon = bodies[1];

    const zen = A.EquatorFromVector(A.RotateVector(A.InverseRotation(rotJ), new A.Vector(0, 0, 1, t)));
    const lst = A.SiderealTime(t) + st.lon / 15;
    const phaseAngle = A.MoonPhase(t);

    const legacy = st.opts.legacy ? LG.compute(A, t, obs, { bodies, moon }, st.opts, refr) : null;

    return {
      t, stars, lines, consts, ecliptic, equator, bodies, sun, moon, legacy, lat: st.lat,
      zenith: { ra: zen.ra, dec: zen.dec, constellation: A.Constellation(zen.ra, zen.dec).symbol },
      lst, phaseAngle, phaseName: PHASES[Math.floor(((phaseAngle + 22.5) % 360) / 45)],
      jd: t.ut + 2451545.0,
    };
  }

  // ---------- Kreslení ----------
  function bvColor(bv) {
    if (bv < -0.2) return '#9bb0ff';
    if (bv < 0) return '#aabfff';
    if (bv < 0.3) return '#cad7ff';
    if (bv < 0.6) return '#f8f7ff';
    if (bv < 0.9) return '#fff4ea';
    if (bv < 1.3) return '#ffd9a8';
    return '#ffc078';
  }

  function skyColor(sunAlt) {
    const stops = [[-18, [6, 10, 24]], [-12, [11, 19, 44]], [-6, [24, 38, 78]], [0, [52, 82, 138]], [10, [66, 112, 180]]];
    if (sunAlt <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      if (sunAlt <= stops[i][0]) {
        const [a0, c0] = stops[i - 1], [a1, c1] = stops[i];
        const f = (sunAlt - a0) / (a1 - a0);
        return c0.map((c, k) => Math.round(c + (c1[k] - c) * f));
      }
    }
    return stops[stops.length - 1][1];
  }

  function altAzVec(alt, az) {
    const ca = Math.cos(alt * RAD);
    return [ca * Math.cos(az * RAD), ca * Math.sin(az * RAD), Math.sin(alt * RAD)];
  }
  function vecAltAz(v) {
    const n = Math.hypot(v[0], v[1], v[2]);
    return { alt: Math.asin(v[2] / n) / RAD, az: ((Math.atan2(v[1], v[0]) / RAD) + 360) % 360 };
  }

  const CNC_INK = '#000000';

  // Vrstvy pro export SVG (pořadí = pořadí vykreslení zdola nahoru)
  const LAYERS = {
    pozadi: 'Pozadí',
    sit: 'Síť výšek a azimutů',
    rovnik: 'Světový rovník',
    ekliptika: 'Ekliptika',
    obrazce: 'Obrazce souhvězdí',
    hvezdy: 'Hvězdy',
    planety: 'Planety',
    slunce: 'Slunce',
    mesic: 'Měsíc',
    'popisky-site': 'Popisky – síť',
    'popisky-souhvezdi': 'Popisky – souhvězdí',
    'popisky-hvezd': 'Popisky – hvězdy',
    'popisky-teles': 'Popisky – Slunce, Měsíc a planety',
    obzor: 'Obzor a světové strany',
    odkaz: 'Pól, profil obzoru a referenční hvězdy',
    popis: 'Popis (místo a čas)',
    deska: 'Deska pro budoucí civilizaci',
  };

  /** Vykreslí mapu do ctx (canvas nebo SvgContext). size = strana čtverce v jednotkách ctx.
   *  Vrací seznam míst pro tooltip. */
  function drawSky(ctx, size, sky, opts) {
    if (opts.style === 'cnc') return drawSkyCnc(ctx, size, sky, opts);
    const s = size / 800;
    const cx = size / 2, cy = size / 2;
    const R = size / 2 - 34 * s;
    const hits = [];
    const layer = (id) => { if (ctx.layer) ctx.layer(id, LAYERS[id]); };

    // stereografická projekce, zenit uprostřed, sever nahoře, východ vlevo
    const proj = (alt, az) => {
      const r = R * Math.tan(((90 - alt) * RAD) / 2);
      return [cx - r * Math.sin(az * RAD), cy - r * Math.cos(az * RAD)];
    };

    layer('pozadi');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, size, size);

    const [r0, g0, b0] = skyColor(sky.sun.alt);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    grad.addColorStop(1, `rgb(${Math.min(255, r0 + 10)},${Math.min(255, g0 + 14)},${Math.min(255, b0 + 22)})`);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fillStyle = grad; ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.clip();

    const polyline = (pts, minAlt = -40) => {
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (p.alt < minAlt) { pen = false; continue; }
        const [x, y] = proj(p.alt, p.az);
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
    };

    if (opts.grid) {
      const altStep = opts.gridAlt || 30, azStep = opts.gridAz || 45;
      const circles = [];
      for (let a = altStep; a < 89.999; a += altStep) circles.push(a);
      const topAlt = circles.length ? circles[circles.length - 1] : 0;

      layer('sit');
      ctx.strokeStyle = 'rgba(160,180,230,0.16)';
      ctx.lineWidth = 1 * s;
      ctx.setLineDash([4 * s, 5 * s]);
      for (const alt of circles) {
        const [, y] = proj(alt, 0);
        ctx.beginPath(); ctx.arc(cx, cy, cy - y, 0, 2 * Math.PI); ctx.stroke();
      }
      for (let az = 0; az < 359.999; az += azStep) {
        // hlavní směry vedou až do zenitu, ostatní končí na nejvyšší kružnici (ať se střed nezahltí)
        const [x0, y0] = proj(0, az);
        const [x1, y1] = az % 90 === 0 ? [cx, cy] : proj(topAlt, az);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.setLineDash([]);

      layer('popisky-site');
      ctx.fillStyle = 'rgba(170,185,225,0.55)';
      ctx.font = `${8.5 * s}px system-ui, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      for (const alt of circles) {
        const [x, y] = proj(alt, 0);
        ctx.fillText(`${alt}°`, x + 3 * s, y - 5 * s);
      }
      ctx.textAlign = 'center';
      for (let az = 0; az < 359.999; az += azStep) {
        if (az % 22.5 === 0 && az % 45 === 0) continue; // u hlavních směrů jsou písmena
        const [x, y] = proj(2.5, az);
        ctx.fillText(`${+az.toFixed(1)}°`, x, y);
      }
    }
    if (opts.eq) {
      layer('rovnik');
      ctx.strokeStyle = 'rgba(120,200,255,0.35)'; ctx.lineWidth = 1.2 * s;
      ctx.setLineDash([2 * s, 4 * s]); polyline(sky.equator); ctx.setLineDash([]);
    }
    if (opts.ecl) {
      layer('ekliptika');
      ctx.strokeStyle = 'rgba(242,198,109,0.45)'; ctx.lineWidth = 1.2 * s;
      ctx.setLineDash([7 * s, 5 * s]); polyline(sky.ecliptic); ctx.setLineDash([]);
    }
    if (opts.lines) {
      layer('obrazce');
      ctx.strokeStyle = 'rgba(140,170,240,0.38)'; ctx.lineWidth = 1 * s;
      for (const seg of sky.lines) polyline(seg, -20);
    }
    // popisky se sbírají a umísťují až nakonec, aby se nepřekrývaly
    const labels = []; // {text, x, y, r, font, size, color, prio, center, layer}
    const obstacles = []; // obdélníky značek těles
    if (opts.const) {
      for (const c of sky.consts) {
        if (c.alt < 3) continue;
        const [x, y] = proj(c.alt, c.az);
        labels.push({ text: c.name.toUpperCase(), x, y, r: 0, size: 10.5 * s, font: '', color: 'rgba(170,190,240,0.5)', prio: 3, center: true, layer: 'popisky-souhvezdi' });
      }
    }

    // hvězdy (katalog je seřazený od nejjasnějších)
    layer('hvezdy');
    for (const st of sky.stars) {
      if (st.mag > opts.mag || st.alt < -1) continue;
      const [x, y] = proj(st.alt, st.az);
      const r = Math.max(0.55, (opts.mag + 0.8 - st.mag) * 0.62) * s;
      if (st.mag < 1.5) {
        ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = bvColor(st.bv); ctx.fill();
      if (st.alt >= 0 && (st.name || st.mag < 3.5)) {
        hits.push({ x, y, r: Math.max(r, 4 * s), kind: 'star', obj: st });
      }
      if (opts.names && st.name && st.mag <= 2.2 && st.alt > 0) {
        labels.push({ text: st.name, x, y, r, size: 11 * s, font: '', color: 'rgba(230,235,250,0.8)', prio: 2, layer: 'popisky-hvezd' });
      }
    }

    // planety, Slunce, Měsíc (nejdřív vzdálenější)
    const bodies = [...sky.bodies].sort((a, b) => b.dist - a.dist);
    for (const b of bodies) {
      if (b.alt < -1) continue;
      const [x, y] = proj(b.alt, b.az);
      let r;
      if (b.id === 'Sun') {
        layer('slunce');
        r = 10 * s;
        ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(255,211,77,0.18)'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fillStyle = b.color; ctx.fill();
      } else if (b.id === 'Moon') {
        layer('mesic');
        r = 10 * s;
        drawMoon(ctx, x, y, r, b.fraction, moonSunAngle(sky, proj), s);
      } else {
        layer('planety');
        r = Math.max(2.6, 4.6 - 0.55 * b.mag) * s;
        ctx.beginPath(); ctx.arc(x, y, r + 2.2 * s, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fillStyle = b.color; ctx.fill();
      }
      obstacles.push([x - r, y - r, 2 * r, 2 * r]);
      const text = opts.legacy ? LG.bodyLabel(b.id) : b.cz;
      if (text) labels.push({ text, x, y, r, size: 12.5 * s, font: '600 ', color: b.color, prio: b.id === 'Moon' || b.id === 'Sun' ? 0 : 1, layer: 'popisky-teles' });
      hits.push({ x, y, r: Math.max(r, 6 * s), kind: 'body', obj: b });
    }

    if (sky.legacy) {
      layer('odkaz');
      ctx.strokeStyle = LG.COL.accent; ctx.lineWidth = 1.2 * s; ctx.setLineDash([]);
      LG.drawMapOverlay({
        poly: (list) => { ctx.beginPath(); for (const p of list) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); } ctx.stroke(); },
        circle: (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke(); },
      }, proj, sky.legacy, s, sky.lat);
      for (const st of sky.legacy.stars) {
        const [x, y] = proj(st.alt, st.az);
        obstacles.push([x - 6 * s, y - 6 * s, 12 * s, 12 * s]);
        labels.push({ text: st.letter, x, y, r: 6 * s, size: 12 * s, font: '700 ', color: LG.COL.accent, prio: 0, layer: 'popisky-hvezd' });
      }
    }

    placeLabels(labels, obstacles, s, {
      measure: (l) => {
        ctx.font = `${l.font}${l.size}px system-ui, sans-serif`;
        return [ctx.measureText(l.text).width, l.size * 1.15];
      },
      draw: (l, x, y) => {
        ctx.font = `${l.font}${l.size}px system-ui, sans-serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, x, y + l.size * 0.08);
      },
      inside: ([x, y, w, h]) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([px, py]) => (px - cx) ** 2 + (py - cy) ** 2 <= R * R),
    }, layer);
    ctx.restore();

    // obzor a světové strany
    layer('obzor');
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(200,210,240,0.7)'; ctx.lineWidth = 1.5 * s; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 16; i++) {
      const az = i * 22.5;
      const main = i % 4 === 0, mid = i % 2 === 0;
      const [x0, y0] = proj(0, az);
      const ux = (x0 - cx) / R, uy = (y0 - cy) / R;
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x0 + ux * (main ? 8 : 5) * s, y0 + uy * (main ? 8 : 5) * s);
      ctx.stroke();
      if (mid) {
        ctx.fillStyle = main ? '#f2c66d' : 'rgba(200,210,240,0.75)';
        ctx.font = `${main ? 700 : 500} ${(main ? 17 : 11) * s}px system-ui, sans-serif`;
        const d = (main ? 22 : 19) * s;
        ctx.fillText(COMPASS[i], x0 + ux * d, y0 + uy * d);
      }
    }
    return hits;
  }

  /** Umístí popisky bez překryvů; tělesa mají přednost, méně důležité popisky se případně vynechají.
   *  io.measure(l) -> [w, h], io.draw(l, x, y) kreslí s levým horním rohem v (x, y), io.inside(rect) -> bool. */
  function placeLabels(labels, obstacles, s, io, layer) {
    const placed = obstacles.slice();
    const overlaps = (a) => placed.some((b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]);
    labels.sort((a, b) => a.prio - b.prio);
    // vrstvy popisků založit v pevném pořadí, bez ohledu na pořadí umísťování
    for (const id of ['popisky-souhvezdi', 'popisky-hvezd', 'popisky-teles']) if (labels.some((l) => l.layer === id)) layer(id);
    for (const l of labels) {
      const [w, h] = io.measure(l);
      const d = l.r + 3.5 * s;
      const cands = l.center
        ? [[l.x - w / 2, l.y - h / 2]]
        : [
          [l.x + d, l.y - h / 2], [l.x + d * 0.8, l.y - d * 0.8 - h], [l.x - d - w, l.y - h / 2],
          [l.x - w / 2, l.y - d - h], [l.x - w / 2, l.y + d], [l.x + d * 0.8, l.y + d * 0.8],
          [l.x - d * 0.8 - w, l.y - d * 0.8 - h], [l.x - d * 0.8 - w, l.y + d * 0.8],
        ];
      const ok = ([x, y]) => io.inside([x, y, w, h]);
      let pos = cands.find((p) => ok(p) && !overlaps([p[0], p[1], w, h]));
      if (!pos) {
        if (l.prio > 1) continue; // názvy hvězd a souhvězdí raději vynechat
        pos = cands.find(ok) || cands[0];
      }
      placed.push([pos[0], pos[1], w, h]);
      layer(l.layer);
      io.draw(l, pos[0], pos[1]);
    }
  }

  // ---------- Geometrie pro CNC (skutečné ořezání a čárkování – CAM software clip-path ani dasharray nezná) ----------

  /** Ořízne lomenou čáru [x0,y0,x1,y1,...] kruhem; vrací pole čar uvnitř. */
  function clipToCircle(pts, cx, cy, R) {
    const out = [];
    let cur = null;
    const inside = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= R * R;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const x0 = pts[i], y0 = pts[i + 1], x1 = pts[i + 2], y1 = pts[i + 3];
      const dx = x1 - x0, dy = y1 - y0;
      const fx = x0 - cx, fy = y0 - cy;
      const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - R * R;
      let t0 = 0, t1 = 1;
      if (a < 1e-12) { if (!inside(x0, y0)) { cur = null; } continue; }
      const disc = b * b - 4 * a * c;
      if (disc <= 0) { cur = null; continue; }
      const sq = Math.sqrt(disc);
      t0 = Math.max(0, (-b - sq) / (2 * a));
      t1 = Math.min(1, (-b + sq) / (2 * a));
      if (t0 >= t1) { cur = null; continue; }
      const ax = x0 + dx * t0, ay = y0 + dy * t0, bx = x0 + dx * t1, by = y0 + dy * t1;
      if (!cur || t0 > 0) { cur = [ax, ay]; out.push(cur); }
      cur.push(bx, by);
      if (t1 < 1) cur = null;
    }
    return out.filter((l) => l.length >= 4);
  }

  /** Rozdělí lomenou čáru na skutečné čárky délky on s mezerami off. */
  function dashLine(pts, on, off) {
    const out = [];
    let drawing = true, left = on, cur = [pts[0], pts[1]];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      let x0 = pts[i], y0 = pts[i + 1];
      const x1 = pts[i + 2], y1 = pts[i + 3];
      let seg = Math.hypot(x1 - x0, y1 - y0);
      while (seg > 1e-9) {
        const step = Math.min(left, seg);
        const f = step / seg;
        const nx = x0 + (x1 - x0) * f, ny = y0 + (y1 - y0) * f;
        if (drawing) cur.push(nx, ny);
        x0 = nx; y0 = ny; seg -= step; left -= step;
        if (left <= 1e-9) {
          if (drawing && cur.length >= 4) out.push(cur);
          drawing = !drawing; left = drawing ? on : off;
          cur = drawing ? [x0, y0] : null;
        }
      }
    }
    if (drawing && cur && cur.length >= 4) out.push(cur);
    return out;
  }

  /** Styl „CNC gravírování“: jen jednobarevné tahy jednotné tloušťky, žádné výplně ani text jako písmo. */
  function drawSkyCnc(ctx, size, sky, opts) {
    const s = size / 800;
    const cx = size / 2, cy = size / 2;
    const R = size / 2 - 34 * s;
    const hits = [];
    const layer = (id) => { if (ctx.layer) ctx.layer(id, LAYERS[id]); };
    const proj = (alt, az) => {
      const r = R * Math.tan(((90 - alt) * RAD) / 2);
      return [cx - r * Math.sin(az * RAD), cy - r * Math.cos(az * RAD)];
    };
    const ink = CNC_INK;
    const lw = Math.max(0.05, (opts.strokeMm / opts.widthMm) * size);

    if (!ctx.layer) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size); }
    ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([]);

    // více lomených čar = jedna cesta s více podcestami (jeden objekt v CAM)
    const multi = (arr) => {
      const list = arr.filter((p) => p.length >= 4);
      if (!list.length) return;
      ctx.beginPath();
      for (const p of list) {
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      }
      ctx.stroke();
    };
    const line = (p) => multi([p]);
    const clipped = (p, dash) => {
      const parts = clipToCircle(p, cx, cy, R);
      multi(dash ? parts.flatMap((c) => dashLine(c, dash[0], dash[1])) : parts);
    };
    const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke(); };
    const circlePts = (x, y, r) => {
      const p = [];
      for (let i = 0; i <= 32; i++) { const a = (i / 32) * 2 * Math.PI; p.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
      return p;
    };
    const projLine = (pts, minAlt = -40) => {
      const runs = [];
      let cur = null;
      for (const p of pts) {
        if (p.alt < minAlt) { cur = null; continue; }
        if (!cur) { cur = []; runs.push(cur); }
        cur.push(...proj(p.alt, p.az));
      }
      return runs;
    };
    const text = (str, x, y, size, align, baseline) => {
      multi(window.StrokeFont.layout(str, x, y, size, align, baseline).lines);
    };
    const insideMap = ([x, y, w, h]) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([px, py]) => (px - cx) ** 2 + (py - cy) ** 2 <= R * R);

    if (opts.grid) {
      const altStep = opts.gridAlt || 30, azStep = opts.gridAz || 45;
      const circles = [];
      for (let a = altStep; a < 89.999; a += altStep) circles.push(a);
      const topAlt = circles.length ? circles[circles.length - 1] : 0;
      const dash = [3 * s, 4 * s];
      layer('sit');
      for (const alt of circles) {
        const p = [];
        for (let az = 0; az <= 360; az += 2) p.push(...proj(alt, az));
        multi(dashLine(p, dash[0], dash[1]));
      }
      for (let az = 0; az < 359.999; az += azStep) {
        const [x0, y0] = proj(0, az);
        const [x1, y1] = az % 90 === 0 ? [cx, cy] : proj(topAlt, az);
        multi(dashLine([x0, y0, x1, y1], dash[0], dash[1]));
      }
      layer('popisky-site');
      for (const alt of circles) {
        const [x, y] = proj(alt, 0);
        text(`${alt}°`, x + 3 * s, y - 5 * s, 8.5 * s, 'left', 'middle');
      }
      for (let az = 0; az < 359.999; az += azStep) {
        if (az % 45 === 0) continue;
        const [x, y] = proj(3, az);
        text(`${+az.toFixed(1)}°`, x, y, 8.5 * s, 'center', 'middle');
      }
    }
    if (opts.eq) { layer('rovnik'); projLine(sky.equator).forEach((p) => clipped(p, [1 * s, 3.5 * s])); }
    if (opts.ecl) { layer('ekliptika'); projLine(sky.ecliptic).forEach((p) => clipped(p, [7 * s, 5 * s])); }
    if (opts.lines) { layer('obrazce'); for (const seg of sky.lines) projLine(seg, -20).forEach((p) => clipped(p)); }

    const labels = [];
    const obstacles = [];
    if (opts.const) {
      for (const c of sky.consts) {
        if (c.alt < 3) continue;
        const [x, y] = proj(c.alt, c.az);
        labels.push({ text: c.name.toUpperCase(), x, y, r: 0, size: 10 * s, prio: 3, center: true, layer: 'popisky-souhvezdi' });
      }
    }

    // hvězdy jako hvězdička (*) – tři čáry, délka podle jasnosti
    layer('hvezdy');
    for (const st of sky.stars) {
      if (st.mag > opts.mag || st.alt < 0) continue;
      const [x, y] = proj(st.alt, st.az);
      const a = (0.9 + (opts.mag - st.mag) * 0.75) * s; // poloviční délka ramene
      if ((x - cx) ** 2 + (y - cy) ** 2 > (R - a) ** 2) continue;
      multi([90, 30, 150].map((ang) => {
        const dx = a * Math.cos(ang * RAD), dy = a * Math.sin(ang * RAD);
        return [x - dx, y - dy, x + dx, y + dy];
      }));
      if (st.mag < 4) obstacles.push([x - a, y - a, 2 * a, 2 * a]); // popisky nesmí přejíždět přes jasnější hvězdy
      if (st.name || st.mag < 3.5) hits.push({ x, y, r: Math.max(a, 4 * s), kind: 'star', obj: st });
      if (opts.names && st.name && st.mag <= 2.2) {
        labels.push({ text: st.name, x, y, r: a, size: 10.5 * s, prio: 2, layer: 'popisky-hvezd' });
      }
    }

    // tělesa
    const bodies = [...sky.bodies].sort((a, b) => b.dist - a.dist);
    for (const b of bodies) {
      if (b.alt < 0) continue;
      const [x, y] = proj(b.alt, b.az);
      let r, outer;
      if (b.id === 'Sun') {
        layer('slunce');
        r = 7 * s; outer = 2 * r;
        circle(x, y, r);
        multi(Array.from({ length: 8 }, (_, i) => {
          const t = (i * Math.PI) / 4;
          return [x + 1.4 * r * Math.cos(t), y + 1.4 * r * Math.sin(t), x + 2 * r * Math.cos(t), y + 2 * r * Math.sin(t)];
        }));
      } else if (b.id === 'Moon') {
        layer('mesic');
        r = 9 * s; outer = r;
        drawMoonCnc(multi, circle, x, y, r, b.fraction, moonSunAngle(sky, proj), lw);
      } else {
        layer('planety');
        r = Math.max(2.6, 4.6 - 0.55 * b.mag) * s; outer = r;
        circle(x, y, r);
      }
      obstacles.push([x - outer, y - outer, 2 * outer, 2 * outer]);
      const label = opts.legacy ? LG.bodyLabel(b.id) : b.cz;
      if (label) labels.push({ text: label, x, y, r: outer, size: 12 * s, prio: b.id === 'Moon' || b.id === 'Sun' ? 0 : 1, layer: 'popisky-teles' });
      hits.push({ x, y, r: Math.max(outer, 6 * s), kind: 'body', obj: b });
    }

    if (sky.legacy) {
      layer('odkaz');
      LG.drawMapOverlay({
        poly: (list) => list.forEach((p) => clipped(p)),
        circle: (x, y, r) => multi(clipToCircle(circlePts(x, y, r), cx, cy, R)),
      }, proj, sky.legacy, s, sky.lat);
      for (const st of sky.legacy.stars) {
        const [x, y] = proj(st.alt, st.az);
        obstacles.push([x - 6 * s, y - 6 * s, 12 * s, 12 * s]);
        labels.push({ text: st.letter, x, y, r: 6 * s, size: 12 * s, prio: 0, layer: 'popisky-hvezd' });
      }
    }

    placeLabels(labels, obstacles, s, {
      measure: (l) => { const m = window.StrokeFont.measure(l.text, l.size); return [m.width, m.height * 1.25]; },
      draw: (l, x, y) => text(l.text, x, y + l.size * 0.05, l.size, 'left', 'top'),
      inside: insideMap,
    }, layer);

    layer('obzor');
    circle(cx, cy, R);
    for (let i = 0; i < 16; i++) {
      const az = i * 22.5;
      const main = i % 4 === 0, mid = i % 2 === 0;
      const [x0, y0] = proj(0, az);
      const ux = (x0 - cx) / R, uy = (y0 - cy) / R;
      line([x0, y0, x0 + ux * (main ? 8 : 5) * s, y0 + uy * (main ? 8 : 5) * s]);
      if (mid) {
        const d = (main ? 22 : 19) * s;
        text(COMPASS[i], x0 + ux * d, y0 + uy * d, (main ? 17 : 11) * s, 'center', 'middle');
      }
    }
    return hits;
  }

  /** Měsíc pro CNC: obrys, terminátor a šrafování neosvětlené části (rovnoběžně se směrem ke Slunci). */
  function drawMoonCnc(multi, circle, x, y, r, k, angle, lw) {
    const co = Math.cos(angle), si = Math.sin(angle);
    const tr = (px, py) => [x + px * co - py * si, y + px * si + py * co];
    circle(x, y, r);
    const term = [];
    for (let i = 0; i <= 24; i++) {
      const py = -r + (2 * r * i) / 24;
      term.push(...tr((1 - 2 * k) * Math.sqrt(Math.max(0, r * r - py * py)), py));
    }
    if (k > 0.02 && k < 0.98) multi([term]);
    const gap = Math.max(lw * 2.2, r / 5);
    const hatch = [];
    for (let py = -r + gap / 2; py < r; py += gap) {
      const w = Math.sqrt(Math.max(0, r * r - py * py));
      const xl = -w, xr = (1 - 2 * k) * w;
      if (xr - xl > lw) hatch.push([...tr(xl, py), ...tr(xr, py)]);
    }
    multi(hatch);
  }

  /** Úhel (rad, v souřadnicích plátna) směru od Měsíce ke Slunci – určuje osvětlenou stranu. */
  function moonSunAngle(sky, proj) {
    const m = altAzVec(sky.moon.alt, sky.moon.az);
    const sv = altAzVec(sky.sun.alt, sky.sun.az);
    const dot = m[0] * sv[0] + m[1] * sv[1] + m[2] * sv[2];
    const tang = sv.map((c, i) => c - dot * m[i]);
    const n = Math.hypot(...tang) || 1;
    const eps = 0.01;
    const p = vecAltAz(m.map((c, i) => c + (eps * tang[i]) / n));
    const [x0, y0] = proj(sky.moon.alt, sky.moon.az);
    const [x1, y1] = proj(p.alt, p.az);
    return Math.atan2(y1 - y0, x1 - x0);
  }

  function drawMoon(ctx, x, y, r, k, angle, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle); // +x míří ke Slunci
    ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(244,241,228,0.10)'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fillStyle = '#353a48'; ctx.fill();
    const rx = r * Math.abs(2 * k - 1);
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    if (k >= 0.5) ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, (3 * Math.PI) / 2, false);
    else ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
    ctx.fillStyle = '#f4f1e4'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(244,241,228,0.6)'; ctx.lineWidth = 0.8 * s; ctx.stroke();
    ctx.restore();
  }

  // ---------- Stav a UI ----------
  const els = {
    lat: $('lat'), lon: $('lon'), elev: $('elev'), dt: $('datetime'), tz: $('tz'), mag: $('mag'),
    magOut: $('magOut'), place: $('place'), status: $('status'), canvas: $('sky'), box: $('canvasBox'),
    tip: $('tip'), stamp: $('stamp'), tbody: document.querySelector('#bodies tbody'), results: $('searchResults'),
  };
  const optIds = { lines: 'optLines', const: 'optConst', names: 'optNames', grid: 'optGrid', ecl: 'optEcl', eq: 'optEq' };
  let placeName = '';
  let current = null; // {state, sky}
  let hits = [];

  function setStatus(msg) { els.status.textContent = msg || ''; }

  function fillTimezones() {
    let zones = [];
    try { zones = Intl.supportedValuesOf('timeZone'); } catch { zones = []; }
    const list = ['UTC', BROWSER_TZ, ...zones.filter((z) => z !== 'UTC' && z !== BROWSER_TZ)];
    els.tz.innerHTML = '';
    for (const z of [...new Set(list)]) {
      const o = document.createElement('option');
      o.value = z; o.textContent = z === BROWSER_TZ ? `${z} (tento počítač)` : z;
      els.tz.appendChild(o);
    }
  }
  function ensureTz(tz) {
    if (![...els.tz.options].some((o) => o.value === tz)) {
      try { dtf(tz); } catch { return false; }
      const o = document.createElement('option'); o.value = tz; o.textContent = tz; els.tz.appendChild(o);
    }
    els.tz.value = tz;
    return true;
  }

  function readState() {
    const lat = parseAngle(els.lat.value, 'lat');
    const lon = parseAngle(els.lon.value, 'lon');
    const elevRaw = parseFloat(String(els.elev.value).replace(',', '.'));
    const elev = Number.isFinite(elevRaw) ? elevRaw : 0;
    const tz = els.tz.value || 'UTC';
    const utcMs = fromInputValue(els.dt.value, tz);
    els.lat.setAttribute('aria-invalid', String(!Number.isFinite(lat)));
    els.lon.setAttribute('aria-invalid', String(!Number.isFinite(lon)));
    els.dt.setAttribute('aria-invalid', String(!Number.isFinite(utcMs)));
    if (![lat, lon, utcMs].every(Number.isFinite)) return null;
    const num = (el, def, min, max) => {
      const v = parseFloat(String(el.value).replace(',', '.'));
      const ok = Number.isFinite(v) && v >= min && v <= max;
      el.setAttribute('aria-invalid', String(!ok));
      return ok ? v : def;
    };
    const opts = {
      mag: parseFloat(els.mag.value), gridAlt: +$('gridAlt').value, gridAz: +$('gridAz').value,
      style: $('style').value, widthMm: num($('widthMm'), 200, 10, 5000), strokeMm: num($('strokeMm'), 0.3, 0.01, 20),
    };
    $('cncOpts').hidden = opts.style !== 'cnc';
    for (const [k, id] of Object.entries(optIds)) opts[k] = $(id).checked;
    opts.legacy = $('optLegacy').checked;
    $('legacyOpts').hidden = !opts.legacy;
    opts.nStars = +$('nStars').value;
    opts.decimals = +$('decimals').value;
    opts.human = $('optHuman').checked;
    opts.minAlt = 10;
    const horizon = LG.parseHorizon($('horizon').value);
    $('horizon').setAttribute('aria-invalid', String(horizon === null));
    opts.horizon = horizon || [];
    return { lat, lon, elev, tz, utcMs, opts };
  }

  function writeHash(st) {
    const p = new URLSearchParams({
      lat: st.lat.toFixed(5), lon: st.lon.toFixed(5), elev: String(Math.round(st.elev)),
      t: new Date(st.utcMs).toISOString(), tz: st.tz, mag: String(st.opts.mag),
      galt: String(st.opts.gridAlt), gaz: String(st.opts.gridAz), style: st.opts.style,
    });
    if (placeName) p.set('place', placeName);
    if (st.opts.style === 'cnc') { p.set('wmm', String(st.opts.widthMm)); p.set('smm', String(st.opts.strokeMm)); }
    p.set('show', Object.keys(optIds).filter((k) => st.opts[k]).join(','));
    if (st.opts.legacy) {
      p.set('legacy', '1');
      p.set('nstar', String(st.opts.nStars));
      p.set('dec', String(st.opts.decimals));
      if (!st.opts.human) p.set('human', '0');
      if (st.opts.horizon.length) p.set('hor', LG.horizonToString(st.opts.horizon));
    }
    history.replaceState(null, '', '#' + p.toString());
  }

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const out = {};
    if (p.has('lat') && p.has('lon')) { out.lat = p.get('lat'); out.lon = p.get('lon'); }
    if (p.has('elev')) out.elev = p.get('elev');
    if (p.has('t')) { const ms = Date.parse(p.get('t')); if (Number.isFinite(ms)) out.utcMs = ms; }
    if (p.has('tz')) out.tz = p.get('tz');
    if (p.has('mag')) out.mag = p.get('mag');
    if (p.has('galt')) out.gridAlt = p.get('galt');
    for (const k of ['style', 'wmm', 'smm', 'legacy', 'nstar', 'dec', 'human', 'hor']) if (p.has(k)) out[k] = p.get(k);
    if (p.has('gaz')) out.gridAz = p.get('gaz');
    if (p.has('place')) out.place = p.get('place');
    if (p.has('show')) out.show = p.get('show').split(',');
    return out;
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w = els.box.clientWidth;
    els.canvas.width = Math.round(w * dpr);
    els.canvas.height = Math.round(w * dpr);
  }

  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; render(); });
  }

  function render() {
    const st = readState();
    if (!st) { setStatus('Zkontrolujte zvýrazněná pole.'); return; }
    setStatus('');
    els.magOut.textContent = fix(st.opts.mag, 1);
    let sky;
    try { sky = computeSky(st); } catch (e) { setStatus('Výpočet selhal: ' + e.message); return; }
    current = { st, sky };

    const dpr = window.devicePixelRatio || 1;
    const ctx = els.canvas.getContext('2d');
    const size = els.canvas.width / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hits = drawSky(ctx, size, sky, st.opts);
    renderPlatePreview(st, sky);

    renderInfo(st, sky);
    writeHash(st);
  }

  function renderInfo(st, sky) {
    const rows = [
      ['Místo', (placeName ? placeName + ' · ' : '') + fmtLatLon(st.lat, st.lon) + `, ${Math.round(st.elev)} m n. m.`],
      ['Místní čas', `${fmtLocal(st.utcMs, st.tz)} (${st.tz})`],
      ['UTC', new Date(st.utcMs).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC')],
      ['Juliánské datum', fix(sky.jd, 5)],
      ['Místní hvězdný čas', fmtHMS(sky.lst)],
      ['Zenit (J2000)', `RA ${fmtHMS(sky.zenith.ra)}, Dec ${fmtDMS(sky.zenith.dec)} · ${CONST_CZ[sky.zenith.constellation] || sky.zenith.constellation}`],
      ['Slunce', `${fmtAlt(sky.sun.alt)} – ${twilight(sky.sun.alt)}`],
      ['Měsíc', `${sky.phaseName}, osvětleno ${Math.round(sky.moon.fraction * 100)} %`],
      ['Hvězd na mapě', String(sky.stars.filter((s) => s.alt >= 0 && s.mag <= st.opts.mag).length)],
    ];
    if (sky.legacy) {
      rows.push(['Výšky', 'geometrické, bez atmosférické refrakce']);
      rows.push(['Referenční hvězdy', sky.legacy.stars.map((x) => `${x.letter} ${x.name}`).join(', ') || '—']);
    }
    els.stamp.innerHTML = '';
    for (const [k, v] of rows) {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      els.stamp.append(dt, dd);
    }

    els.tbody.innerHTML = '';
    for (const b of sky.bodies) {
      const tr = document.createElement('tr');
      if (b.alt < 0) tr.className = 'below';
      const cells = [
        null, fmtAlt(b.alt), fmtAz(b.az), fmtRAShort(b.ra), fmtDecShort(b.dec),
        fix(b.mag, 1), CONST_CZ[b.constellation] || b.constellation,
      ];
      cells.forEach((c, i) => {
        const td = document.createElement('td');
        if (i === 0) {
          const sw = document.createElement('span'); sw.className = 'swatch'; sw.style.background = b.color;
          td.append(sw, b.cz);
        } else td.textContent = c;
        tr.appendChild(td);
      });
      els.tbody.appendChild(tr);
    }
  }

  // ---------- Tooltip ----------
  function showTip(ev) {
    if (!current) return;
    const rect = els.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    let best = null, bestD = Infinity;
    for (const h of hits) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < h.r + 6 && d < bestD) { best = h; bestD = d; }
    }
    if (!best) { els.tip.hidden = true; return; }
    const o = best.obj;
    let title, extra;
    if (best.kind === 'body') {
      title = o.cz;
      extra = `mag ${fix(o.mag, 1)} · ${CONST_CZ[o.constellation] || o.constellation}`;
      if (o.id === 'Moon') extra += ` · ${current.sky.phaseName}, ${Math.round(o.fraction * 100)} %`;
    } else {
      const c = A.Constellation(o.ra / 15, o.dec).symbol;
      title = o.name || `hvězda v souhvězdí ${CONST_CZ[c] || c}`;
      extra = `mag ${fix(o.mag, 2)}${o.name ? ' · ' + (CONST_CZ[c] || c) : ''}`;
    }
    els.tip.innerHTML = '';
    const b = document.createElement('b'); b.textContent = title;
    els.tip.append(b, document.createElement('br'), `výška ${fmtAlt(o.alt)}, azimut ${fmtAz(o.az)}`, document.createElement('br'), extra);
    els.tip.hidden = false;
    const tw = els.tip.offsetWidth;
    els.tip.style.left = (x + tw + 24 > rect.width ? x - tw - 24 : x) + 'px';
    els.tip.style.top = y + 'px';
  }

  // ---------- Export PNG ----------
  /** Rozvržení exportu: mapa W×W, pod ní popis s místem a časem (lze vypnout jen v režimu pro budoucnost)
   *  a případně deska pro budoucí civilizaci. */
  function exportLayout(W, st, sky) {
    const s = W / 800;
    const footer = !sky.legacy || st.opts.human ? 100 * s : 0;
    const plate = sky.legacy ? LG.plateHeight(W, sky.legacy) : 0;
    return { s, footer, plate, H: Math.ceil(W + footer + plate + (plate && !footer ? 10 * s : 0)) };
  }

  /** Kompletní exportní obrázek: mapa + popis + deska. Vrací výšku. */
  function drawExport(ctx, W, st, sky) {
    const { s, footer, H } = exportLayout(W, st, sky);
    const cnc = st.opts.style === 'cnc';
    const lw = Math.max(0.05, (st.opts.strokeMm / st.opts.widthMm) * W);
    const lines = [
      { text: placeName || fmtLatLon(st.lat, st.lon), y: 26, size: 20, weight: '600 ', color: '#f2c66d' },
      { text: `${fmtLocal(st.utcMs, st.tz)} · ${fmtUtc(st.utcMs)}`, y: 52, size: 13, weight: '', color: '#e6e9f2' },
      { text: `${fmtLatLon(st.lat, st.lon)}, ${Math.round(st.elev)} m n. m. · místní hvězdný čas ${fmtHMS(sky.lst)} · zenit RA ${fmtHMS(sky.zenith.ra)}, Dec ${fmtDMS(sky.zenith.dec)}`, y: 74, size: 11, weight: '', color: '#8f9ab5' },
    ];
    if (cnc) {
      // SVG pro CNC bez jakékoli výplně; PNG dostane bílý papír
      if (!ctx.layer) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); }
      drawSky(ctx, W, sky, st.opts);
      ctx.strokeStyle = CNC_INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
      ctx.lineWidth = lw;
      if (footer) {
        if (ctx.layer) ctx.layer('popis', LAYERS.popis);
        for (const l of lines) {
          ctx.beginPath();
          for (const p of window.StrokeFont.layout(l.text, W / 2, W + l.y * s, l.size * s, 'center', 'alphabetic').lines) {
            ctx.moveTo(p[0], p[1]);
            for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
          }
          ctx.stroke();
        }
      }
    } else {
      if (ctx.layer) ctx.layer('pozadi', LAYERS.pozadi);
      ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, H);
      drawSky(ctx, W, sky, st.opts);
      if (footer) {
        if (ctx.layer) ctx.layer('popis', LAYERS.popis);
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        for (const l of lines) {
          ctx.fillStyle = l.color;
          ctx.font = `${l.weight}${l.size * s}px system-ui, sans-serif`;
          ctx.fillText(l.text, W / 2, W + l.y * s);
        }
      }
    }
    if (sky.legacy) {
      if (ctx.layer) ctx.layer('deska', LAYERS.deska);
      if (cnc) ctx.strokeStyle = CNC_INK;
      LG.drawPlate(LG.makeIO(ctx, cnc, cnc ? lw : 1.1 * s), W, W + (footer || 10 * s), sky.legacy, s);
    }
    return H;
  }

  /** Náhled desky pod mapou. */
  function renderPlatePreview(st, sky) {
    const c = $('plate');
    c.hidden = !sky.legacy;
    if (!sky.legacy) return;
    const dpr = window.devicePixelRatio || 1;
    const W = els.box.clientWidth;
    const H = LG.plateHeight(W, sky.legacy);
    c.style.height = H + 'px';
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cnc = st.opts.style === 'cnc';
    ctx.fillStyle = cnc ? '#ffffff' : '#05070f';
    ctx.fillRect(0, 0, W, H);
    if (cnc) ctx.strokeStyle = CNC_INK;
    const s = W / 800;
    const lw = cnc ? Math.max(0.05, (st.opts.strokeMm / st.opts.widthMm) * W) : 1.1 * s;
    LG.drawPlate(LG.makeIO(ctx, cnc, lw), W, 0, sky.legacy, s);
  }

  const fmtUtc = (ms) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  const fileBase = (st) => `obloha_${new Date(st.utcMs).toISOString().slice(0, 16).replace(/[:T]/g, '-')}_${st.lat.toFixed(3)}_${st.lon.toFixed(3)}`;

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function exportPng() {
    if (!current) return;
    const { st, sky } = current;
    const W = 2400;
    const c = document.createElement('canvas');
    c.width = W; c.height = exportLayout(W, st, sky).H;
    drawExport(c.getContext('2d'), W, st, sky);
    c.toBlob((blob) => download(blob, fileBase(st) + '.png'), 'image/png');
  }

  function renderSvg(st, sky) {
    const W = 800;
    const ctx = new window.SvgContext(W, exportLayout(W, st, sky).H);
    const H = drawExport(ctx, W, st, sky);
    const mm = st.opts.style === 'cnc' ? st.opts.widthMm / W : null;
    return ctx.toString({
      widthAttr: mm ? `${+(W * mm).toFixed(3)}mm` : null,
      heightAttr: mm ? `${+(H * mm).toFixed(3)}mm` : null,
      title: `Hvězdná obloha – ${placeName || fmtLatLon(st.lat, st.lon)}`,
      desc: `${fmtLatLon(st.lat, st.lon)}, ${Math.round(st.elev)} m n. m.; ${fmtUtc(st.utcMs)}; stereografická projekce, zenit ve středu, sever nahoře, východ vlevo.`,
    });
  }

  function exportSvg() {
    if (!current) return;
    const { st, sky } = current;
    download(new Blob([renderSvg(st, sky)], { type: 'image/svg+xml' }), fileBase(st) + '.svg');
  }

  // ---------- Vyhledání místa (Nominatim / OpenStreetMap) ----------
  async function searchPlace() {
    const q = els.place.value.trim();
    if (!q) return;
    setStatus('Hledám…');
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=cs&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const list = await res.json();
      els.results.innerHTML = '';
      if (!list.length) { setStatus('Nic nenalezeno.'); els.results.hidden = true; return; }
      setStatus('');
      if (list.length === 1) { pickPlace(list[0]); return; }
      for (const r of list) {
        const li = document.createElement('li');
        const b = document.createElement('button'); b.type = 'button'; b.textContent = r.display_name;
        b.addEventListener('click', () => pickPlace(r));
        li.appendChild(b); els.results.appendChild(li);
      }
      els.results.hidden = false;
    } catch (e) {
      setStatus('Vyhledávání se nepovedlo (' + e.message + '). Zadejte souřadnice ručně.');
    }
  }
  function pickPlace(r) {
    els.lat.value = (+r.lat).toFixed(5);
    els.lon.value = (+r.lon).toFixed(5);
    placeName = (r.name || r.display_name.split(',')[0]).trim();
    els.place.value = placeName;
    els.results.hidden = true;
    schedule();
  }

  function useGeolocation() {
    if (!navigator.geolocation) { setStatus('Prohlížeč neumí určit polohu.'); return; }
    setStatus('Zjišťuji polohu…');
    navigator.geolocation.getCurrentPosition((pos) => {
      els.lat.value = pos.coords.latitude.toFixed(5);
      els.lon.value = pos.coords.longitude.toFixed(5);
      if (Number.isFinite(pos.coords.altitude)) els.elev.value = Math.round(pos.coords.altitude);
      placeName = 'Moje poloha'; els.place.value = '';
      setStatus('');
      schedule();
    }, (err) => setStatus('Polohu se nepodařilo zjistit: ' + err.message), { enableHighAccuracy: true, timeout: 15000 });
  }

  function shiftTime(sec) {
    const st = readState();
    if (!st) return;
    els.dt.value = toInputValue(st.utcMs + sec * 1000, st.tz);
    schedule();
  }

  // ---------- Inicializace ----------
  function init() {
    fillTimezones();
    const h = readHash();
    els.lat.value = h.lat ?? DEFAULT.lat;
    els.lon.value = h.lon ?? DEFAULT.lon;
    els.elev.value = h.elev ?? DEFAULT.elev;
    placeName = h.place ?? (h.lat ? '' : DEFAULT.place);
    els.place.value = placeName;
    if (!(h.tz && ensureTz(h.tz))) els.tz.value = BROWSER_TZ;
    els.dt.value = toInputValue(h.utcMs ?? Date.now(), els.tz.value);
    if (h.mag) els.mag.value = h.mag;
    if (h.gridAlt) $('gridAlt').value = h.gridAlt;
    if (h.style === 'cnc') $('style').value = 'cnc';
    if (h.wmm) $('widthMm').value = h.wmm;
    if (h.smm) $('strokeMm').value = h.smm;
    if (h.gridAz) $('gridAz').value = h.gridAz;
    if (h.show) for (const [k, id] of Object.entries(optIds)) $(id).checked = h.show.includes(k);
    if (h.legacy === '1') $('optLegacy').checked = true;
    if (h.nstar) $('nStars').value = h.nstar;
    if (h.dec) $('decimals').value = h.dec;
    if (h.human === '0') $('optHuman').checked = false;
    if (h.hor) $('horizon').value = h.hor.split(';').map((q) => q.replace(':', ' ')).join('\n');

    for (const el of [els.dt, els.tz, els.elev, els.mag, $('gridAlt'), $('gridAz'), $('style'), $('widthMm'), $('strokeMm'),
      $('optLegacy'), $('nStars'), $('decimals'), $('optHuman'), $('horizon'), ...Object.values(optIds).map($)]) {
      el.addEventListener('input', schedule);
      el.addEventListener('change', schedule);
    }
    for (const el of [els.lat, els.lon]) {
      el.addEventListener('input', () => { placeName = ''; schedule(); });
    }
    document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => shiftTime(+b.dataset.step)));
    $('nowBtn').addEventListener('click', () => { els.dt.value = toInputValue(Date.now(), els.tz.value); schedule(); });
    $('searchBtn').addEventListener('click', searchPlace);
    els.place.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });
    $('geoBtn').addEventListener('click', useGeolocation);
    $('pngBtn').addEventListener('click', exportPng);
    $('svgBtn').addEventListener('click', exportSvg);
    $('linkBtn').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href); setStatus('Odkaz zkopírován.'); }
      catch { setStatus('Odkaz: ' + location.href); }
    });
    els.canvas.addEventListener('mousemove', showTip);
    els.canvas.addEventListener('mouseleave', () => { els.tip.hidden = true; });

    new ResizeObserver(() => { resizeCanvas(); schedule(); }).observe(els.box);
    resizeCanvas();
    render();
  }

  // exporty pro testy v konzoli
  window.SkyMap = { computeSky, renderSvg, readState, parseAngle, zonedToUtc, toInputValue, fromInputValue };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
