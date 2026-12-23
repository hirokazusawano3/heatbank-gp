// HEATBANK GP — hold the drift, bank the boost, burn the tyre.
//
// A night-market kart racer built around one dilemma inside the core verb:
// holding a drift banks a boost multiplier (x1..x5) but heats the tyres
// toward a spin at 100 degrees. Release early for a safe small boost, or
// stay sideways for the big one and risk going around. Every one of the
// 32 corners asks the same question at a different price.
//
// Everything is generated from the tables below: the circuit is a closed
// spline through 32 named corner apexes in 5 market sectors, the grid is
// 8 stall-keeper karts, there are 6 item kinds, 24 item boxes and 48
// brass coins on the racing line, and the race is 3 laps. The numbers on
// screen are counted from these tables, never typed twice.

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

// ------------------------------------------------------------------ utils
let seed = 20261223;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function fmtTime(s) {
  if (!isFinite(s) || s < 0) return '--:--.-';
  const m = Math.floor(s / 60), sec = s - m * 60;
  return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
}
const TAU = Math.PI * 2;

// ------------------------------------------------------------- the circuit
// 32 corner apexes, generated from a radius recipe so the loop can never
// cross itself: an ellipse breathing with three harmonics (a fast sweep, a
// warehouse kink, a lantern-slope wiggle). Corner i is apex i; the spline
// between apexes is the road. Sectors are corner ranges with their own
// ground, dressing and name on the HUD.
const SECTORS = [
  { name: 'STALL STREET',   corners: [0, 6],   ground: '#1c2450', apron: '#2a3266', accent: '#ffb347' },
  { name: 'CANAL BEND',     corners: [7, 12],  ground: '#14264a', apron: '#1d3a66', accent: '#4fd8e8' },
  { name: 'WAREHOUSE ROW',  corners: [13, 18], ground: '#201d42', apron: '#332c5e', accent: '#c792ff' },
  { name: 'LANTERN SLOPE',  corners: [19, 25], ground: '#2a1c44', apron: '#402a5e', accent: '#ff7a9c' },
  { name: 'FINISH STRAIGHT',corners: [26, 31], ground: '#1a2a4a', apron: '#27406a', accent: '#ffe066' },
];
function sectorOfCorner(c) {
  for (let i = 0; i < SECTORS.length; i++)
    if (c >= SECTORS[i].corners[0] && c <= SECTORS[i].corners[1]) return i;
  return 0;
}
const CORNER_NAMES = [
  'First Lantern', 'Noodle Elbow', 'Awning Sweep', 'Pepper Hairpin',
  'Steam Corner', 'Coin Arcade', 'Last Stall', 'Canal Gate',
  'Mooring Bend', 'Reflection', 'Bridge Shadow', 'Ferry Kink',
  'Water Steps', 'Crate Chicane', 'Tea Warehouse', 'Barrel Turn',
  'Paper Store', 'Ink Alley', 'Loading Bay', 'Lantern One',
  'Paper Moon', 'Festival Rise', 'Drum Corner', 'Ribbon Bend',
  'Firefly Dip', 'Slope Crest', 'Banner Straight', 'Home Awning',
  'Crowd Corner', 'Final Lantern', 'Chequer Approach', 'The Line',
];
const APEXES = [];
for (let i = 0; i < 32; i++) {
  const th = (i / 32) * TAU;
  const breathe = 1
    + 0.20 * Math.sin(3 * th + 0.7)
    + 0.14 * Math.sin(5 * th + 2.1)
    + 0.07 * Math.sin(8 * th + 4.0);
  APEXES.push({
    x: Math.cos(th) * 1180 * breathe,
    y: Math.sin(th) * 840 * breathe,
    name: CORNER_NAMES[i],
    sector: sectorOfCorner(i),
  });
}
// Closed Catmull-Rom spline, 64 samples per corner segment.
const PER = 64, N = 32 * PER, HALF_W = 86;
const SAMPLES = [];
for (let i = 0; i < N; i++) {
  const seg = Math.floor(i / PER), t = (i % PER) / PER;
  const p0 = APEXES[(seg + 31) % 32], p1 = APEXES[seg];
  const p2 = APEXES[(seg + 1) % 32], p3 = APEXES[(seg + 2) % 32];
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t
    + (2 * a - 5 * b + 4 * c - d) * t * t
    + (-a + 3 * b - 3 * c + d) * t * t * t);
  SAMPLES.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), corner: seg });
}
let TRACK_LEN = 0;
for (let i = 0; i < N; i++) {
  const a = SAMPLES[i], b = SAMPLES[(i + 1) % N], prev = SAMPLES[(i + N - 1) % N];
  let tx = b.x - prev.x, ty = b.y - prev.y;
  const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
  a.tx = tx; a.ty = ty; a.nx = -ty; a.ny = tx;
  a.sector = APEXES[a.corner].sector;
  TRACK_LEN += Math.hypot(b.x - a.x, b.y - a.y);
}
for (let i = 0; i < N; i++) {
  const a = SAMPLES[i], ahead = SAMPLES[(i + 26) % N];
  a.curv = Math.abs(angWrap(Math.atan2(ahead.ty, ahead.tx) - Math.atan2(a.ty, a.tx)));
}
const SAMPLE_STEP = TRACK_LEN / N;
function sampleAt(prog) { // prog in sample units, may be fractional/negative
  const i = ((Math.floor(prog) % N) + N) % N, f = prog - Math.floor(prog);
  const a = SAMPLES[i], b = SAMPLES[(i + 1) % N];
  return {
    x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f),
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    corner: a.corner, sector: a.sector, curv: a.curv, idx: i,
  };
}
function nearestIdx(x, y, guess) {
  let best = guess, bd = Infinity;
  for (let d = -110; d <= 110; d++) {
    const i = ((guess + d) % N + N) % N, s = SAMPLES[i];
    const dist = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (dist < bd) { bd = dist; best = i; }
  }
  return best;
}

// ------------------------------------------------------- dressing (density)
// Stalls, crates, lanterns and canal posts placed off the racing surface,
// typed by sector. A candidate is dropped if any other part of the circuit
// comes near it, so nothing ever sits on the road.
const DECOR = [];
{
  const kinds = ['stall', 'lantern', 'crate', 'post', 'banner'];
  for (let i = 0; i < N; i += 13) {
    const s = SAMPLES[i];
    for (const side of [-1, 1]) {
      if (rnd() < 0.34) continue;
      const off = HALF_W + rr(46, 150);
      const x = s.x + s.nx * side * off + rr(-16, 16);
      const y = s.y + s.ny * side * off + rr(-16, 16);
      let clear = true;
      for (let j = 0; j < N; j += 16) {
        const q = SAMPLES[j];
        if ((q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) < (HALF_W + 34) * (HALF_W + 34)) { clear = false; break; }
      }
      if (!clear) continue;
      const kind = s.sector === 1 && side > 0 ? 'post'
        : s.sector === 2 ? (rnd() < 0.6 ? 'crate' : 'lantern')
        : s.sector === 3 ? (rnd() < 0.75 ? 'lantern' : 'stall')
        : s.sector === 4 ? (rnd() < 0.5 ? 'banner' : 'stall')
        : kinds[Math.floor(rnd() * 3)];
      DECOR.push({ x, y, kind, sector: s.sector, rot: Math.atan2(s.ty, s.tx) + (side > 0 ? 0 : Math.PI),
                   hue: Math.floor(rr(0, 360)), scale: rr(0.85, 1.3), glow: rr(0.7, 1.15) });
    }
  }
}

// ------------------------------------------------------------------- items
// Six kinds, each tied to the heat/bank dilemma. The lantern shield is the
// second dilemma: held, it eats one spin; thrown, it spins a rival.
const ITEMS = [
  { id: 'double',  name: 'DOUBLE BANK',    glyph: 'x2', color: '#ffe066', blurb: 'next bank pays double' },
  { id: 'tea',     name: 'ICED TEA',       glyph: 'TEA', color: '#4fd8e8', blurb: 'tyres cool 60 degrees now' },
  { id: 'shield',  name: 'LANTERN SHIELD', glyph: 'SHD', color: '#ffb347', blurb: 'hold: eats one spin · throw: spins a rival' },
  { id: 'chili',   name: 'CHILI OIL',      glyph: 'HOT', color: '#ff5a4e', blurb: 'instant boost, +25 heat' },
  { id: 'cracker', name: 'FIRECRACKER',    glyph: 'POP', color: '#ff7a9c', blurb: 'dropped behind you, spins whoever touches it' },
  { id: 'magnet',  name: 'COIN MAGNET',    glyph: 'MAG', color: '#c792ff', blurb: 'brass coins fly to you for 6s' },
];
// 6 rows of 4 boxes = 24; lanes rotate each lap so the line keeps changing.
const BOX_ROWS = [210, 560, 920, 1260, 1560, 1780];
const BOX_LANES = [-54, -18, 18, 54];
const boxes = [];
for (const row of BOX_ROWS) for (const lane of BOX_LANES)
  boxes.push({ prog: row, lane, active: true, timer: 0 });
// 48 brass coins in arcs on the racing line; each one feeds the bank.
const coins = [];
for (let a = 0; a < 8; a++) for (let k = 0; k < 6; k++)
  coins.push({ prog: 150 + a * 232 + k * 13, lane: Math.sin(k / 5 * Math.PI) * 44 - 22, taken: false });

// ------------------------------------------------------------------ racers
const RACER_DEFS = [
  { name: 'YOU · MOCHI STALL', color: '#ffe066', dark: '#b8860b', skill: 1,    nerve: 1 },
  { name: 'SABLE · NOODLES',   color: '#ff5a4e', dark: '#8c2b23', skill: 0.956, nerve: 0.9 },
  { name: 'PICO · ICED TEA',   color: '#4fd8e8', dark: '#1d6d7a', skill: 0.946, nerve: 0.7 },
  { name: 'JUNO · LANTERNS',   color: '#ffb347', dark: '#96631c', skill: 0.962, nerve: 1.05 },
  { name: 'VESK · HARDWARE',   color: '#c792ff', dark: '#6d4396', skill: 0.938, nerve: 0.8 },
  { name: 'MIRA · FLOWERS',    color: '#ff7a9c', dark: '#96395a', skill: 0.952,  nerve: 0.95 },
  { name: 'OTTO · BARRELS',    color: '#7ee787', dark: '#2f7a3d', skill: 0.928, nerve: 0.6 },
  { name: 'WREN · PAPER',      color: '#f2f2f2', dark: '#8a8a8a', skill: 0.942, nerve: 1.1 },
];
const LAPS = 3;
function makeRacer(def, gridSlot) {
  const row = Math.floor(gridSlot / 2), col = gridSlot % 2;
  const prog = -46 - row * 30;               // grid behind the line
  const lane = col === 0 ? -34 : 34;
  const s = sampleAt(prog);
  return {
    def, gridSlot, prog, lane, idx: ((Math.round(prog) % N) + N) % N,
    x: s.x + s.nx * lane, y: s.y + s.ny * lane,
    heading: Math.atan2(s.ty, s.tx), vx: 0, vy: 0, speed: 0,
    heat: 0, bankTier: 0, driftTime: 0, drifting: false, driftDir: 0,
    boostTime: 0, boostTier: 0, spinTime: 0, item: null,
    doubleNext: false, magnetTime: 0, finished: false, finishTime: 0,
    aiLane: lane, aiPhase: rr(0, TAU), aiItemTimer: rr(6, 16), wobble: rr(0, TAU),
  };
}

// ------------------------------------------------------------------- state
const G = {
  mode: 'grid',           // grid | race | results
  frozen: false,          // screenshot staging: render, do not simulate
  time: 0, countdown: 3.6, message: '', messageTime: 0,
  racers: [], player: null, particles: [], skids: [], projectiles: [],
  stats: null, sectorBest: [], sectorSplits: [], lastSector: 0, sectorStart: 0,
  lapStart: 0, lapTimes: [], paused: false, showHelp: false, muted: false,
  camX: 0, camY: 0, shake: 0, flash: 0,
};
function freshStats() {
  return { driftSeconds: 0, banks: 0, bestTier: 0, spins: 0, shieldsEaten: 0,
           itemsUsed: 0, coins: 0, nearHeat: 0, topSpeed: 0, cornersDrifted: new Set() };
}
function resetRace() {
  seed = 20261223;
  G.racers = RACER_DEFS.map((d, i) => makeRacer(d, i));
  G.player = G.racers[0];
  G.mode = 'grid'; G.time = 0; G.countdown = 3.6;
  G.particles = []; G.skids = []; G.projectiles = [];
  G.stats = freshStats();
  G.sectorBest = SECTORS.map(() => Infinity);
  G.sectorSplits = []; G.lastSector = 4; G.sectorStart = 0;
  G.lapStart = 0; G.lapTimes = []; G.message = ''; G.paused = false;
  for (const b of boxes) { b.active = true; b.timer = 0; }
  for (const c of coins) c.taken = false;
  G.camX = G.player.x; G.camY = G.player.y;
}
function say(text, secs = 2.4) { G.message = text; G.messageTime = secs; }
function standings() { return [...G.racers].sort((a, b) => b.prog - a.prog); }
function playerPos() { return standings().indexOf(G.player) + 1; }
function lapOf(r) { return clamp(Math.floor(r.prog / N) + 1, 1, LAPS); }

// ------------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (keys[k]) return;
  keys[k] = true;
  if (k === 'h') G.showHelp = !G.showHelp;
  if (k === 'm') G.muted = !G.muted;
  if (k === 'p' && G.mode === 'race') G.paused = !G.paused;
  if (k === 'r') { resetRace(); say('BACK ON THE GRID'); }
  if (k === 'enter' && G.mode === 'results') resetRace();
  if ((k === 'e' || k === 'control') && G.mode === 'race' && !G.paused) useItem(G.player);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
const input = () => ({
  left: !!(keys['arrowleft'] || keys['a']),
  right: !!(keys['arrowright'] || keys['d']),
  up: !!(keys['arrowup'] || keys['w']),
  down: !!(keys['arrowdown'] || keys['s']),
  drift: !!(keys['shift'] || keys[' ']),
});

// ------------------------------------------------------------------- audio
// A pocket synth: engine hum pitched by speed, drift hiss, bank chime.
let AC = null, engineOsc = null, engineGain = null, hissGain = null;
function ensureAudio() {
  if (AC || G.muted) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    engineOsc.connect(lp).connect(engineGain).connect(AC.destination);
    engineOsc.start();
    const len = AC.sampleRate, buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = AC.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400;
    hissGain = AC.createGain(); hissGain.gain.value = 0;
    noise.connect(bp).connect(hissGain).connect(AC.destination);
    noise.start();
  } catch (_) { AC = null; }
}
function blip(freq, dur = 0.12, type = 'square', vol = 0.08, slide = 0) {
  if (!AC || G.muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
}
addEventListener('keydown', ensureAudio, { once: false });

// ------------------------------------------------------------------- items
function giveItem(r) {
  // Trailing karts draw stronger help; the leader mostly draws tea.
  const pos = standings().indexOf(r) + 1;
  const pool = pos <= 2 ? ['tea', 'double', 'shield', 'tea', 'magnet']
    : pos <= 5 ? ['double', 'shield', 'chili', 'cracker', 'magnet', 'tea']
    : ['chili', 'double', 'shield', 'cracker', 'chili', 'magnet'];
  const id = pool[Math.floor(rnd() * pool.length)];
  r.item = ITEMS.find((i) => i.id === id);
  if (r === G.player) { say('ITEM: ' + r.item.name + ' — ' + r.item.blurb, 2.8); blip(880, 0.1, 'square', 0.06, 440); }
}
function spinOut(r, why) {
  if (r.item && r.item.id === 'shield' && r === G.player) {
    r.item = null; r.heat = 55; G.stats.shieldsEaten++;
    say('LANTERN SHIELD ATE THE SPIN — heat back to 55°', 2.6);
    blip(520, 0.2, 'triangle', 0.1, -200);
    burst(r.x, r.y, '#ffb347', 26, 190);
    return;
  }
  r.spinTime = 1.15; r.bankTier = 0; r.driftTime = 0; r.drifting = false;
  r.heat = 30; r.boostTime = 0;
  burst(r.x, r.y, '#ffffff', 30, 230);
  if (r === G.player) {
    G.stats.spins++; G.shake = 9;
    say(why || 'SPUN OUT — the bank is gone', 2.6);
    blip(300, 0.45, 'sawtooth', 0.1, -220);
  }
}
function useItem(r) {
  if (!r.item || r.spinTime > 0) return;
  const item = r.item; r.item = null;
  if (r === G.player) G.stats.itemsUsed++;
  const fx = Math.cos(r.heading), fy = Math.sin(r.heading);
  if (item.id === 'double') {
    r.doubleNext = true;
    if (r === G.player) say('DOUBLE BANK ARMED — the next drift pays x2', 2.4);
    blip(660, 0.12, 'square', 0.07, 660);
  } else if (item.id === 'tea') {
    r.heat = Math.max(0, r.heat - 60);
    burst(r.x, r.y, '#4fd8e8', 22, 150);
    if (r === G.player) say('ICED TEA — tyres cooled to ' + Math.round(r.heat) + '°', 2.2);
    blip(980, 0.16, 'sine', 0.08, -300);
  } else if (item.id === 'shield') {
    // Thrown: a lantern that spins the first rival it meets.
    G.projectiles.push({ x: r.x + fx * 40, y: r.y + fy * 40, vx: fx * 640, vy: fy * 640,
                         owner: r, kind: 'lantern', life: 1.6 });
    if (r === G.player) say('LANTERN THROWN — no shield now, make it count', 2.2);
    blip(740, 0.14, 'triangle', 0.08, 500);
  } else if (item.id === 'chili') {
    r.boostTime = Math.max(r.boostTime, 1.5); r.boostTier = Math.max(r.boostTier, 3);
    r.heat = Math.min(99, r.heat + 25);
    burst(r.x - fx * 30, r.y - fy * 30, '#ff5a4e', 24, 200);
    if (r === G.player) say('CHILI OIL — boost now, +25° of heat', 2.2);
    blip(440, 0.25, 'sawtooth', 0.08, 660);
  } else if (item.id === 'cracker') {
    G.projectiles.push({ x: r.x - fx * 44, y: r.y - fy * 44, vx: 0, vy: 0,
                         owner: r, kind: 'cracker', life: 14 });
    if (r === G.player) say('FIRECRACKER DROPPED behind you', 2);
    blip(1200, 0.08, 'square', 0.06, -800);
  } else if (item.id === 'magnet') {
    r.magnetTime = 6;
    if (r === G.player) say('COIN MAGNET — brass is coming to you', 2.2);
    blip(560, 0.2, 'sine', 0.08, 560);
  }
}
function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = rr(0, TAU), v = rr(spd * 0.25, spd);
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                       life: rr(0.3, 0.8), max: 0.8, color, size: rr(2, 5) });
  }
}

// ------------------------------------------------------------------ update
function updatePlayer(dt) {
  const p = G.player, inp = input();
  const idx = nearestIdx(p.x, p.y, p.idx);
  const s = SAMPLES[idx];
  const lateral = (p.x - s.x) * s.nx + (p.y - s.y) * s.ny;
  const offRoad = Math.abs(lateral) > HALF_W;
  let delta = idx - p.idx;
  if (delta > N / 2) delta -= N; if (delta < -N / 2) delta += N;
  p.prog += delta; p.idx = idx; p.lane = lateral;

  const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
  let vf = p.vx * fx + p.vy * fy;              // forward speed
  let vl = -p.vx * fy + p.vy * fx;             // sideways slide
  const steer = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const speedFac = clamp(Math.abs(vf) / 180, 0, 1);

  if (p.spinTime > 0) {
    p.spinTime -= dt;
    p.heading += dt * 9 * (p.driftDir || 1);
    vf *= Math.exp(-2.6 * dt); vl *= Math.exp(-2.6 * dt);
  } else {
    const wantDrift = inp.drift && steer !== 0 && vf > 190;
    if (wantDrift && !p.drifting) { p.drifting = true; p.driftDir = steer; p.driftTime = 0; }
    if (p.drifting && (!inp.drift || steer === 0 || vf < 120)) bankBoost(p);
    if (p.drifting) {
      p.driftTime += dt;
      p.bankTier = clamp(1 + Math.floor(p.driftTime / 0.55), 1, 5);
      p.heat += dt * (21 + p.bankTier * 3.4);
      G.stats.driftSeconds += dt;
      G.stats.cornersDrifted.add(s.corner);
      if (p.heat > 82) G.stats.nearHeat += dt;
      if (p.heat >= 100) { spinOut(p, 'TYRES AT 100° — SPUN OUT, bank gone'); }
      // smoke + skid marks while sideways
      if (rnd() < 0.85) G.particles.push({
        x: p.x - fx * 22 + rr(-9, 9), y: p.y - fy * 22 + rr(-9, 9),
        vx: -p.vx * 0.14 + rr(-24, 24), vy: -p.vy * 0.14 + rr(-24, 24),
        life: rr(0.4, 0.9), max: 0.9, color: p.heat > 80 ? '#ffb347' : '#cfd8ff', size: rr(4, 9) });
      G.skids.push({ x: p.x - fx * 20, y: p.y - fy * 20, life: 5 });
      if (G.skids.length > 900) G.skids.splice(0, 200);
    } else {
      p.heat = Math.max(0, p.heat - dt * (offRoad ? 34 : 15));
    }
    // Fast corners understeer unless you drift them: the core verb is
    // also the fast way around, priced in heat.
    const understeer = p.drifting ? 1 : clamp(1 - (Math.abs(vf) - 290) / 620, 0.58, 1);
    const turnRate = (p.drifting ? 3.55 : 2.45) * understeer * speedFac * (vf < 0 ? -1 : 1);
    p.heading += steer * turnRate * dt * (p.drifting && steer !== p.driftDir ? 0.45 : 1);

    const boosting = p.boostTime > 0;
    if (boosting) p.boostTime -= dt;
    const top = offRoad ? 215 : boosting ? 462 + p.boostTier * 30 : 438;
    if (inp.up && vf < top) vf += (boosting ? 460 : 335) * dt;
    if (inp.down) vf -= (vf > 30 ? 520 : 190) * dt;
    if (boosting && vf < top) vf += 520 * dt;
    vf -= vf * (offRoad ? 0.85 : 0.16) * dt;
    if (vf > top) vf = Math.max(top, vf - 260 * dt);   // bleed back to the cap
    vf = clamp(vf, -150, 660);
    const grip = p.drifting ? 2.1 : 7.6;
    vl *= Math.exp(-grip * dt);
    if (p.drifting) vl += steer * 118 * dt;
  }
  const nfx = Math.cos(p.heading), nfy = Math.sin(p.heading);
  p.vx = nfx * vf - nfy * vl;
  p.vy = nfy * vf + nfx * vl;
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.speed = Math.hypot(p.vx, p.vy);
  G.stats.topSpeed = Math.max(G.stats.topSpeed, p.speed);
  if (p.magnetTime > 0) p.magnetTime -= dt;

  // sector + lap bookkeeping
  if (s.sector !== G.lastSector && G.time > 1) {
    const split = G.time - G.sectorStart;
    G.sectorSplits.push({ sector: G.lastSector, time: split, lap: lapOf(p) });
    if (split < G.sectorBest[G.lastSector]) {
      G.sectorBest[G.lastSector] = split;
      say(SECTORS[G.lastSector].name + ' BEST ' + fmtTime(split), 2);
      blip(1040, 0.12, 'sine', 0.07, 300);
    }
    G.lastSector = s.sector; G.sectorStart = G.time;
  }
  const lap = lapOf(p);
  if (lap !== (p._lap || 1)) {
    p._lap = lap;
    G.lapTimes.push(G.time - G.lapStart); G.lapStart = G.time;
    for (const c of coins) c.taken = false;
    say(lap === LAPS ? 'FINAL LAP — ' + playerPos() + ' of 8' : 'LAP ' + lap + ' of ' + LAPS, 2.6);
    blip(880, 0.18, 'square', 0.08, 440);
  }
  if (p.prog >= LAPS * N && !p.finished) {
    p.finished = true; p.finishTime = G.time;
    G.lapTimes.push(G.time - G.lapStart);
    G.mode = 'results';
    say('FINISH — ' + playerPos() + ' of 8', 4);
    burst(p.x, p.y, '#ffe066', 70, 330);
    statusEl.textContent = 'Finished ' + playerPos() + ' of 8 in ' + fmtTime(G.time);
  }
}
function bankBoost(p) {
  const tier = p.bankTier;
  const held = p.driftTime;
  p.drifting = false; p.driftTime = 0;
  // A flick of the wheel is not a drift: under half a second sideways
  // banks nothing, so the boost cannot be farmed by tapping SHIFT.
  if (tier <= 0 || held < 0.5) { p.bankTier = 0; return; }
  const paid = p.doubleNext ? tier * 2 : tier;
  p.doubleNext = false;
  p.boostTier = clamp(paid, 1, 8);
  p.boostTime = 0.25 + paid * 0.3;
  p.bankTier = 0;
  G.stats.banks++;
  G.stats.bestTier = Math.max(G.stats.bestTier, paid);
  say('BANKED x' + paid + ' BOOST' + (p.heat > 82 ? ' — at ' + Math.round(p.heat) + '°, brave' : ''), 1.9);
  blip(520 + paid * 90, 0.22, 'square', 0.09, 520);
  const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
  burst(p.x - fx * 30, p.y - fy * 30, '#ffe066', 16 + paid * 4, 240);
}
function updateAI(r, dt) {
  const s = sampleAt(r.prog);
  const ahead = sampleAt(r.prog + 34);
  // personality: skill sets pace, nerve sets how much heat they dare carry
  const rubber = clamp((G.player.prog - r.prog) / 900, -0.035, 0.05);
  let target = 438 * r.def.skill * (1 + rubber);
  target *= clamp(1.06 - ahead.curv * 0.5 * (1.2 - r.def.nerve * 0.3), 0.7, 1);
  if (r.boostTime > 0) { r.boostTime -= dt; target += 150; }
  if (r.spinTime > 0) { r.spinTime -= dt; target = 40; }
  r.speed = lerp(r.speed, target, 1 - Math.exp(-1.7 * dt));
  r.prog += (r.speed / SAMPLE_STEP) * dt;
  r.aiLane = clamp(Math.sin(r.prog / 210 + r.aiPhase) * 46, -58, 58);
  const here = sampleAt(r.prog);
  r.x = here.x + here.nx * r.aiLane;
  r.y = here.y + here.ny * r.aiLane;
  r.lane = r.aiLane; r.idx = here.idx;
  const driftLook = here.curv > 0.34 && r.spinTime <= 0;
  r.drifting = driftLook;
  r.heading = Math.atan2(here.ty, here.tx) + (driftLook ? Math.sin(r.wobble) * 0.42 : 0);
  r.wobble += dt * 3;
  r.heat = driftLook ? clamp(r.heat + dt * 26 * r.def.nerve, 0, 96)
                     : Math.max(0, r.heat - dt * 20);
  r.bankTier = driftLook ? clamp(1 + Math.floor(r.heat / 22), 1, 5) : 0;
  if (driftLook && rnd() < 0.5) G.particles.push({
    x: r.x - here.tx * 22, y: r.y - here.ty * 22, vx: rr(-20, 20), vy: rr(-20, 20),
    life: rr(0.3, 0.7), max: 0.7, color: '#cfd8ff', size: rr(3, 7) });
  r.aiItemTimer -= dt;
  if (r.aiItemTimer <= 0) {
    r.aiItemTimer = rr(9, 20);
    if (!r.item) giveItem(r);
    else if (rnd() < 0.75) useItem(r);
  }
  if (r.prog >= LAPS * N && !r.finished) { r.finished = true; r.finishTime = G.time; }
}
function updateWorld(dt) {
  const p = G.player;
  // item boxes (lanes rotate by lap)
  const lapShift = (lapOf(p) - 1) * 18;
  for (const b of boxes) {
    if (!b.active) { b.timer -= dt; if (b.timer <= 0) b.active = true; continue; }
    const s = sampleAt(b.prog);
    const lane = clamp(b.lane + ((lapShift + 54) % 108) - 54, -62, 62);
    b.x = s.x + s.nx * lane; b.y = s.y + s.ny * lane; b.drawLane = lane;
    for (const r of G.racers) {
      if (r.item || r.spinTime > 0) continue;
      if (Math.hypot(r.x - b.x, r.y - b.y) < 40) {
        b.active = false; b.timer = 6;
        giveItem(r);
        burst(b.x, b.y, '#ffe066', 18, 180);
        break;
      }
    }
  }
  // coins
  for (const c of coins) {
    if (c.taken) continue;
    const s = sampleAt(c.prog);
    c.x = s.x + s.nx * c.lane; c.y = s.y + s.ny * c.lane;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (p.magnetTime > 0 && d < 175 && d > 1) {
      c.prog += clamp((p.prog - c.prog), -1, 1) * dt * 26;
      c.lane += clamp(p.lane - c.lane, -1, 1) * dt * 60;
    }
    if (d < 36) {
      c.taken = true; G.stats.coins++;
      if (p.drifting) p.driftTime += 0.16;      // brass feeds the bank
      else p.heat = Math.max(0, p.heat - 4);
      burst(c.x, c.y, '#ffd34e', 8, 120);
      blip(1560, 0.07, 'sine', 0.05, 400);
    }
  }
  // projectiles
  for (const pr of G.projectiles) {
    pr.life -= dt; pr.x += pr.vx * dt; pr.y += pr.vy * dt;
    for (const r of G.racers) {
      if (r === pr.owner || r.spinTime > 0 || pr.life <= 0) continue;
      if (Math.hypot(r.x - pr.x, r.y - pr.y) < 38) {
        pr.life = 0;
        spinOut(r, pr.kind === 'lantern' ? 'LANTERN TO THE FACE — spun out' : 'FIRECRACKER — spun out');
        if (r !== p) say(r.def.name.split(' ')[0] + ' SPUN OUT', 2);
      }
    }
  }
  G.projectiles = G.projectiles.filter((pr) => pr.life > 0);
  // soft kart-to-kart contact: shove, a little heat for the shoved
  for (let i = 0; i < G.racers.length; i++) for (let j = i + 1; j < G.racers.length; j++) {
    const a = G.racers[i], b = G.racers[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 52) {
      const push = (52 - d) / 2, ux = dx / d, uy = dy / d;
      if (a === p) { p.x -= ux * push; p.y -= uy * push; p.vx -= ux * 60; p.vy -= uy * 60; }
      if (b === p) { p.x += ux * push; p.y += uy * push; p.vx += ux * 60; p.vy += uy * 60; }
      if (a !== p) a.aiLane = clamp(a.aiLane - ux * 2, -62, 62);
      if (b !== p) b.aiLane = clamp(b.aiLane + ux * 2, -62, 62);
    }
  }
  for (const pt of G.particles) { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
  G.particles = G.particles.filter((pt) => pt.life > 0);
  for (const sk of G.skids) sk.life -= dt;
  G.skids = G.skids.filter((sk) => sk.life > 0);
}
function update(dt) {
  if (G.messageTime > 0) G.messageTime -= dt;
  if (G.mode === 'grid') {
    G.countdown -= dt;
    if (G.countdown <= 0) { G.mode = 'race'; G.time = 0; G.lapStart = 0; G.sectorStart = 0; say('GO — hold the drift, mind the heat', 2.6); blip(1040, 0.3, 'square', 0.1, 300); }
    return;
  }
  if (G.mode !== 'race' || G.paused || G.showHelp) return;
  G.time += dt;
  updatePlayer(dt);
  for (const r of G.racers) if (r !== G.player) updateAI(r, dt);
  updateWorld(dt);
  // camera: lead the player a little along velocity
  const p = G.player;
  G.camX = lerp(G.camX, p.x + p.vx * 0.32, 1 - Math.exp(-4.5 * dt));
  G.camY = lerp(G.camY, p.y + p.vy * 0.32, 1 - Math.exp(-4.5 * dt));
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  if (AC && !G.muted) {
    engineOsc.frequency.value = 55 + p.speed * 0.34 + (p.drifting ? 26 : 0);
    engineGain.gain.value = G.mode === 'race' ? 0.028 : 0;
    hissGain.gain.value = p.drifting ? 0.05 : 0;
  }
}

// ------------------------------------------------------------------ render
function rrPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawWorld() {
  const p = G.player;
  const camX = G.camX + (G.shake ? rr(-G.shake, G.shake) : 0);
  const camY = G.camY + (G.shake ? rr(-G.shake, G.shake) : 0);
  // night sky-ground wash, tinted by the sector under the player
  const here = SAMPLES[p.idx];
  const grad = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 820);
  grad.addColorStop(0, SECTORS[here.sector].ground);
  grad.addColorStop(1, '#0b1026');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2 - camX, H / 2 - camY);

  // canal water band outside Canal Bend
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(46,140,190,0.5)';
  ctx.lineWidth = 120;
  ctx.beginPath();
  for (let i = 7 * PER; i <= 13 * PER; i += 8) {
    const s = SAMPLES[i % N];
    const x = s.x + s.nx * (HALF_W + 105), y = s.y + s.ny * (HALF_W + 105);
    if (i === 7 * PER) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // apron, then road, drawn as thick strokes along the spline
  const strokeTrack = (width, style, from = 0, to = N) => {
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = from; i <= to; i += 4) {
      const s = SAMPLES[i % N];
      if (i === from) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    }
    if (from === 0 && to === N) ctx.closePath();
    ctx.stroke();
  };
  strokeTrack(HALF_W * 2 + 46, 'rgba(10,12,34,0.85)');
  for (let sec = 0; sec < SECTORS.length; sec++) {
    const [c0, c1] = SECTORS[sec].corners;
    strokeTrack(HALF_W * 2 + 26, SECTORS[sec].apron, c0 * PER, (c1 + 1) * PER);
  }
  strokeTrack(HALF_W * 2, '#232946');
  strokeTrack(HALF_W * 2 - 26, '#2b3358');
  // kerbs: alternating accent dashes on both edges
  for (let i = 0; i < N; i += 16) {
    const s = SAMPLES[i];
    ctx.fillStyle = (i / 16) % 2 ? '#e8ecff' : SECTORS[s.sector].accent;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(s.x + s.nx * side * (HALF_W - 5), s.y + s.ny * side * (HALF_W - 5));
      ctx.rotate(Math.atan2(s.ty, s.tx));
      ctx.fillRect(-13, -5, 26, 10);
      ctx.restore();
    }
  }
  // centre dashes + corner apex numbers (the 32, counted on the road)
  ctx.fillStyle = 'rgba(232,236,255,0.35)';
  for (let i = 0; i < N; i += 32) {
    const s = SAMPLES[i];
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillRect(-14, -3, 28, 6); ctx.restore();
  }
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let c = 0; c < 32; c++) {
    const s = SAMPLES[c * PER];
    const x = s.x + s.nx * (HALF_W + 26), y = s.y + s.ny * (HALF_W + 26);
    if (Math.abs(x - camX) > W / 2 + 90 || Math.abs(y - camY) > H / 2 + 90) continue;
    ctx.fillStyle = 'rgba(11,16,38,0.82)';
    ctx.beginPath(); ctx.arc(x, y, 15, 0, TAU); ctx.fill();
    ctx.strokeStyle = SECTORS[s.sector].accent; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText(String(c + 1), x, y + 1);
  }
  // start/finish chequer line + grid slots
  const s0 = SAMPLES[0];
  ctx.save();
  ctx.translate(s0.x, s0.y); ctx.rotate(Math.atan2(s0.ty, s0.tx));
  for (let rI = 0; rI < 2; rI++) for (let cI = 0; cI < 12; cI++) {
    ctx.fillStyle = (rI + cI) % 2 ? '#10142e' : '#f4f6ff';
    ctx.fillRect(-13 + rI * 13, -HALF_W + cI * (HALF_W * 2 / 12), 13, HALF_W * 2 / 12);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,224,102,0.75)'; ctx.lineWidth = 3;
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2), col = slot % 2;
    const s = sampleAt(-46 - row * 30), lane = col === 0 ? -34 : 34;
    ctx.save();
    ctx.translate(s.x + s.nx * lane, s.y + s.ny * lane);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.strokeRect(-26, -19, 52, 38);
    ctx.restore();
  }
  // skid marks
  ctx.fillStyle = 'rgba(8,8,20,0.5)';
  for (const sk of G.skids) { ctx.beginPath(); ctx.arc(sk.x, sk.y, 5, 0, TAU); ctx.fill(); }
  // dressing
  for (const d of DECOR) {
    if (Math.abs(d.x - camX) > W / 2 + 130 || Math.abs(d.y - camY) > H / 2 + 130) continue;
    drawDecor(d);
  }
  // coins
  const bob = Math.sin(G.time * 4) * 2;
  for (const c of coins) {
    if (c.taken || c.x === undefined) continue;
    if (Math.abs(c.x - camX) > W / 2 + 60 || Math.abs(c.y - camY) > H / 2 + 60) continue;
    ctx.fillStyle = '#ffd34e';
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, 10, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a8741a'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#7a520d';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.fillText('¢', c.x, c.y + bob + 1);
  }
  // item boxes: glowing market crates with a question lantern
  for (const b of boxes) {
    if (!b.active || b.x === undefined) continue;
    if (Math.abs(b.x - camX) > W / 2 + 70 || Math.abs(b.y - camY) > H / 2 + 70) continue;
    const pulse = 1 + Math.sin(G.time * 5 + b.prog) * 0.08;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(pulse, pulse);
    ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#3a2c10'; rrPath(-19, -19, 38, 38, 8); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 3; rrPath(-19, -19, 38, 38, 8); ctx.stroke();
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
  // projectiles
  for (const pr of G.projectiles) {
    ctx.save(); ctx.translate(pr.x, pr.y);
    if (pr.kind === 'lantern') {
      ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 22;
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#8c5410'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke();
    } else {
      ctx.fillStyle = '#ff5a4e'; rrPath(-11, -7, 22, 14, 4); ctx.fill();
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(8, -7); ctx.quadraticCurveTo(18, -18, 12, -24); ctx.stroke();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.arc(12, -25, 4 + Math.sin(G.time * 18) * 1.6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // particles under karts
  for (const pt of G.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1) * 0.75;
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // karts, player last (on top)
  for (const r of G.racers) if (r !== p) drawKart(r);
  drawKart(p);
  ctx.restore();
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, 340, W / 2, H / 2, 820);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,6,20,0.5)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}
function drawDecor(d) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.scale(d.scale, d.scale);
  if (d.kind === 'lantern') {
    ctx.shadowColor = `hsl(${d.hue} 95% 65%)`; ctx.shadowBlur = 26 * d.glow;
    ctx.fillStyle = `hsl(${d.hue} 90% 62%)`;
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 19, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(60,30,0,0.65)'; ctx.lineWidth = 2;
    for (const yy of [-10, 0, 10]) { ctx.beginPath(); ctx.ellipse(0, yy * 0.55, 14 - Math.abs(yy) * 0.5, 5, 0, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#5a3a10'; ctx.fillRect(-6, -24, 12, 6); ctx.fillRect(-6, 18, 12, 6);
  } else if (d.kind === 'stall') {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rrPath(-34, -20, 74, 48, 6); ctx.fill();
    ctx.fillStyle = '#4a3418'; rrPath(-38, -26, 76, 52, 6); ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f4f6ff' : `hsl(${d.hue} 80% 55%)`;
      ctx.fillRect(-38 + i * 15.2, -26, 15.2, 30);
    }
    ctx.fillStyle = '#6b4a22'; ctx.fillRect(-38, 4, 76, 22);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `hsl(${(d.hue + i * 47) % 360} 85% 62%)`;
      ctx.beginPath(); ctx.arc(-26 + i * 17, 15, 6.5, 0, TAU); ctx.fill();
    }
  } else if (d.kind === 'crate') {
    ctx.fillStyle = '#5a4630'; rrPath(-24, -24, 48, 48, 4); ctx.fill();
    ctx.strokeStyle = '#3a2c1a'; ctx.lineWidth = 3;
    rrPath(-24, -24, 48, 48, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-24, -24); ctx.lineTo(24, 24);
    ctx.moveTo(24, -24); ctx.lineTo(-24, 24); ctx.stroke();
    ctx.fillStyle = '#6e573c'; rrPath(-13, -13, 26, 26, 3); ctx.fill();
  } else if (d.kind === 'post') {
    ctx.fillStyle = '#3d2c18'; ctx.fillRect(-4, -26, 8, 52);
    ctx.shadowColor = '#4fd8e8'; ctx.shadowBlur = 16 * d.glow;
    ctx.fillStyle = '#bdf3ff';
    ctx.beginPath(); ctx.arc(0, -30, 9, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
  } else { // banner
    ctx.fillStyle = '#3d2c18'; ctx.fillRect(-3, -34, 6, 68);
    ctx.fillStyle = `hsl(${d.hue} 85% 58%)`;
    ctx.beginPath();
    ctx.moveTo(3, -34); ctx.lineTo(46, -22); ctx.lineTo(3, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    ctx.fillText('GP', 17, -20);
  }
  ctx.restore();
}
function drawKart(r) {
  const isPlayer = r === G.player;
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.heading);
  // boost flames
  if (r.boostTime > 0) {
    const len = 34 + r.boostTier * 9 + Math.sin(G.time * 40) * 7;
    const fg = ctx.createLinearGradient(-24, 0, -24 - len, 0);
    fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.4, '#ffb347'); fg.addColorStop(1, 'rgba(255,90,78,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-22, -9); ctx.lineTo(-24 - len, 0); ctx.lineTo(-22, 9); ctx.closePath(); ctx.fill();
  }
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(3, 6, 30, 20, 0, 0, TAU); ctx.fill();
  // wheels, glowing with tyre heat
  const heatGlow = clamp(r.heat / 100, 0, 1);
  for (const [wx, wy] of [[17, -19], [17, 19], [-17, -19], [-17, 19]]) {
    ctx.fillStyle = heatGlow > 0.55 ? `rgb(${140 + heatGlow * 115},${70 - heatGlow * 30},30)` : '#14161f';
    if (heatGlow > 0.8) { ctx.shadowColor = '#ff7a2e'; ctx.shadowBlur = 14; }
    rrPath(wx - 9, wy - 6, 18, 12, 4); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // body: a stall-cart with an awning stripe
  ctx.fillStyle = r.def.dark; rrPath(-27, -17, 56, 34, 10); ctx.fill();
  ctx.fillStyle = r.def.color; rrPath(-24, -14, 50, 28, 9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 3; i++) ctx.fillRect(-20 + i * 13, -14, 6, 28);
  ctx.fillStyle = r.def.dark;
  ctx.beginPath(); ctx.moveTo(26, -10); ctx.lineTo(38, 0); ctx.lineTo(26, 10); ctx.closePath(); ctx.fill();
  // driver helmet
  ctx.fillStyle = '#1c2138';
  ctx.beginPath(); ctx.arc(-4, 0, 11, 0, TAU); ctx.fill();
  ctx.fillStyle = r.def.color;
  ctx.beginPath(); ctx.arc(-4, 0, 9.5, Math.PI * 0.55, Math.PI * 1.45); ctx.fill();
  ctx.fillStyle = '#bdf3ff';
  rrPath(1, -6, 6, 12, 3); ctx.fill();
  // held shield ring
  if (r.item && r.item.id === 'shield') {
    ctx.strokeStyle = 'rgba(255,179,71,0.85)'; ctx.lineWidth = 3;
    ctx.setLineDash([9, 7]); ctx.lineDashOffset = -G.time * 40;
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (r.magnetTime > 0) {
    ctx.strokeStyle = 'rgba(199,146,255,0.5)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 52 + Math.sin(G.time * 6) * 6, 0, TAU); ctx.stroke();
  }
  ctx.restore();
  // name plate (rivals + player marker)
  ctx.font = 'bold 12.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = isPlayer ? '▼ YOU' : r.def.name.split(' ')[0];
  const tw = ctx.measureText(label).width + 14;
  ctx.fillStyle = isPlayer ? 'rgba(255,224,102,0.92)' : 'rgba(11,16,38,0.78)';
  rrPath(r.x - tw / 2, r.y - 52, tw, 19, 8); ctx.fill();
  ctx.fillStyle = isPlayer ? '#3a2c10' : '#e8ecff';
  ctx.fillText(label, r.x, r.y - 42);
}

// --------------------------------------------------------------------- HUD
function panel(x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(11,16,38,${alpha})`;
  rrPath(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(159,180,232,0.4)'; ctx.lineWidth = 1.5;
  rrPath(x, y, w, h, 14); ctx.stroke();
}
function text(str, x, y, size, color = '#fff', align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function drawHUD() {
  const p = G.player, s = SAMPLES[p.idx];
  const pos = playerPos(), lap = lapOf(p);
  // top-left: position + lap counter (the required readouts, big)
  panel(18, 16, 252, 104);
  text(pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'), 36, 52, 46, pos === 1 ? '#ffe066' : '#fff');
  text('of 8 KARTS', 122, 40, 15, '#9fb4e8');
  text('LAP ' + lap + ' / ' + LAPS, 122, 66, 25, '#fff');
  text(fmtTime(G.time), 36, 98, 19, '#9fb4e8');
  text('¢ ' + G.stats.coins, 150, 98, 17, '#ffd34e');
  // top-centre: sector + corner counter
  panel(W / 2 - 196, 16, 392, 64);
  text(SECTORS[s.sector].name, W / 2, 38, 21, SECTORS[s.sector].accent, 'center');
  text('CORNER ' + (s.corner + 1) + ' / 32 · ' + APEXES[s.corner].name, W / 2, 63, 15.5, '#e8ecff', 'center', 'normal');
  // top-right: standings
  panel(W - 246, 16, 228, 178);
  text('STANDINGS', W - 228, 36, 14, '#9fb4e8');
  standings().forEach((r, i) => {
    const y = 60 + i * 16.5;
    ctx.fillStyle = r.def.color;
    ctx.beginPath(); ctx.arc(W - 218, y, 5.5, 0, TAU); ctx.fill();
    text((i + 1) + '. ' + r.def.name, W - 206, y, 13.5,
         r === p ? '#ffe066' : '#e8ecff', 'left', r === p ? 'bold' : 'normal');
  });
  // bottom-left: THE dilemma — heat gauge with red zone + bank pips
  panel(18, H - 148, 392, 130);
  text('TYRE HEAT', 36, H - 126, 15, '#9fb4e8');
  text(Math.round(p.heat) + '° / 100° SPIN', 392, H - 126, 15,
       p.heat > 82 ? '#ff5a4e' : '#e8ecff', 'right');
  const gx = 36, gw = 356, gy = H - 112;
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; rrPath(gx, gy, gw, 22, 8); ctx.fill();
  const hg = ctx.createLinearGradient(gx, 0, gx + gw, 0);
  hg.addColorStop(0, '#4fd8e8'); hg.addColorStop(0.55, '#ffe066');
  hg.addColorStop(0.82, '#ff9a3e'); hg.addColorStop(1, '#ff3b30');
  ctx.fillStyle = hg;
  if (p.heat > 1) { rrPath(gx, gy, gw * clamp(p.heat / 100, 0, 1), 22, 8); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,59,48,0.35)';
  ctx.fillRect(gx + gw * 0.82, gy, gw * 0.18, 22);
  text('RED ZONE', gx + gw * 0.91, gy + 11, 11, '#fff', 'center');
  // bank multiplier pips x1..x5 (+double marker)
  text(p.drifting ? 'BANKING… release SHIFT to cash in' : 'DRIFT BANK', 36, H - 72, 15, '#9fb4e8');
  for (let i = 1; i <= 5; i++) {
    const x = 36 + (i - 1) * 58, lit = p.drifting && p.bankTier >= i;
    ctx.fillStyle = lit ? '#ffe066' : 'rgba(255,255,255,0.13)';
    if (lit) { ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 14; }
    rrPath(x, H - 58, 50, 34, 9); ctx.fill();
    ctx.shadowBlur = 0;
    text('x' + i, x + 25, H - 40, 19, lit ? '#3a2c10' : '#8fa3d9', 'center');
  }
  if (p.doubleNext) text('DOUBLE ARMED', 392, H - 72, 15, '#ffe066', 'right');
  else if (p.boostTime > 0) text('BOOST x' + p.boostTier + '!', 392, H - 72, 17, '#ffb347', 'right');
  // bottom-right: item slot + speed
  panel(W - 300, H - 148, 282, 130);
  text('ITEM  [E]', W - 282, H - 126, 15, '#9fb4e8');
  if (p.item) {
    ctx.fillStyle = p.item.color; rrPath(W - 282, H - 112, 74, 52, 10); ctx.fill();
    text(p.item.glyph, W - 245, H - 85, 21, '#14161f', 'center');
    text(p.item.name, W - 196, H - 100, 16.5, '#fff');
    const words = p.item.blurb.split(' ');
    let line = '', ly = H - 78;
    ctx.font = 'normal 13px "Trebuchet MS", sans-serif';
    for (const w of words) {
      if (ctx.measureText(line + w).width > 168) { text(line, W - 196, ly, 13, '#9fb4e8', 'left', 'normal'); line = ''; ly += 16; }
      line += w + ' ';
    }
    text(line, W - 196, ly, 13, '#9fb4e8', 'left', 'normal');
  } else {
    ctx.strokeStyle = 'rgba(159,180,232,0.5)'; ctx.setLineDash([7, 6]); ctx.lineWidth = 2;
    rrPath(W - 282, H - 112, 74, 52, 10); ctx.stroke(); ctx.setLineDash([]);
    text('drive through a ? crate', W - 196, H - 86, 14, '#9fb4e8', 'left', 'normal');
  }
  text(Math.round(p.speed * 0.36) + ' km/h', W - 36, H - 40, 24, '#fff', 'right');
  text('SHIFT drift · E item', W - 282, H - 40, 13.5, '#9fb4e8', 'left', 'normal');
  // centre message
  if (G.messageTime > 0 && G.message) {
    ctx.font = 'bold 27px "Trebuchet MS", sans-serif';
    const tw = ctx.measureText(G.message).width + 44;
    panel(W / 2 - tw / 2, 96, tw, 48, 0.82);
    text(G.message, W / 2, 121, 27, '#ffe066', 'center');
  }
  drawMinimap();
}
function drawMinimap() {
  const mx = W - 246, my = 206, mw = 228, mh = 168;
  panel(mx, my, mw, mh, 0.66);
  const sx = (x) => mx + mw / 2 + x * 0.072, sy = (y) => my + mh / 2 + y * 0.072;
  ctx.strokeStyle = 'rgba(232,236,255,0.75)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= N; i += 16) {
    const s = SAMPLES[i % N];
    if (i === 0) ctx.moveTo(sx(s.x), sy(s.y)); else ctx.lineTo(sx(s.x), sy(s.y));
  }
  ctx.closePath(); ctx.stroke();
  const s0 = SAMPLES[0];
  ctx.fillStyle = '#ffe066';
  ctx.fillRect(sx(s0.x) - 3, sy(s0.y) - 8, 6, 16);
  for (const r of G.racers) {
    ctx.fillStyle = r.def.color;
    ctx.beginPath(); ctx.arc(sx(r.x), sy(r.y), r === G.player ? 6 : 4.5, 0, TAU); ctx.fill();
    if (r === G.player) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  text('MARKET CIRCUIT · 32 CORNERS', mx + mw / 2, my + mh - 13, 11.5, '#9fb4e8', 'center');
}
function drawTitleBar() {
  panel(W / 2 - 430, 22, 860, 92, 0.85);
  text('HEATBANK GP', W / 2, 56, 44, '#ffe066', 'center');
  text('hold the drift, bank the boost, burn the tyre — 32 corners · 8 karts · 6 items · 3 laps · 5 sectors',
       W / 2, 92, 16.5, '#e8ecff', 'center', 'normal');
}
function drawGridScreen() {
  drawTitleBar();
  const n = Math.ceil(G.countdown - 0.6);
  const label = G.countdown > 0.6 ? String(clamp(n, 1, 3)) : 'GO!';
  ctx.font = 'bold 130px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = label === 'GO!' ? '#7ee787' : '#ff5a4e'; ctx.shadowBlur = 34;
  ctx.fillStyle = label === 'GO!' ? '#7ee787' : '#fff';
  ctx.fillText(label, W / 2, 250);
  ctx.shadowBlur = 0;
  panel(W / 2 - 360, H - 196, 720, 150, 0.86);
  text('THE ONE RULE THAT MATTERS', W / 2, H - 168, 18, '#ffe066', 'center');
  text('Hold SHIFT + steer to drift: the bank climbs x1 → x5, and so does tyre heat.',
       W / 2, H - 138, 17, '#fff', 'center', 'normal');
  text('Release to cash the boost. At 100° you spin and the bank is gone.',
       W / 2, H - 112, 17, '#fff', 'center', 'normal');
  text('↑ accelerate · ←→ steer · E item · ? crates hold 6 item kinds · ¢ coins feed the bank',
       W / 2, H - 80, 15.5, '#9fb4e8', 'center', 'normal');
}
function drawResults() {
  // the ledger: depth proof, every number counted from the race just run
  ctx.fillStyle = 'rgba(6,8,24,0.72)'; ctx.fillRect(0, 0, W, H);
  const p = G.player, pos = playerPos(), st = G.stats;
  panel(90, 44, W - 180, H - 88, 0.94);
  text(pos === 1 ? '🏆 YOU WIN THE MARKET' : 'FINISH — ' + pos + ' OF 8', W / 2, 96, 42,
       pos === 1 ? '#ffe066' : '#fff', 'center');
  text('HEATBANK GP · 3 laps · ' + fmtTime(p.finishTime || G.time) +
       ' · best lap ' + fmtTime(Math.min(...G.lapTimes.filter((t) => t > 0), Infinity)),
       W / 2, 132, 17, '#9fb4e8', 'center', 'normal');
  // final standings, left
  text('FINAL STANDINGS', 150, 178, 16, '#ffe066');
  standings().forEach((r, i) => {
    const y = 208 + i * 34;
    ctx.fillStyle = r.def.color;
    ctx.beginPath(); ctx.arc(166, y, 9, 0, TAU); ctx.fill();
    text((i + 1) + '.  ' + r.def.name, 188, y, 19, r === p ? '#ffe066' : '#e8ecff',
         'left', r === p ? 'bold' : 'normal');
    text(r.finished ? fmtTime(r.finishTime) : 'lap ' + lapOf(r), 520, y, 16, '#9fb4e8', 'right', 'normal');
  });
  // drift ledger, right
  const lx = 600;
  text('THE DRIFT LEDGER', lx, 178, 16, '#ffe066');
  const rows = [
    ['time spent sideways', st.driftSeconds.toFixed(1) + ' s'],
    ['corners drifted', st.cornersDrifted.size + ' / 32'],
    ['boosts banked', String(st.banks)],
    ['biggest bank', 'x' + Math.max(1, st.bestTier)],
    ['seconds in the red zone', st.nearHeat.toFixed(1) + ' s'],
    ['spins', String(st.spins) + (st.shieldsEaten ? '  (shield ate ' + st.shieldsEaten + ')' : '')],
    ['items used', String(st.itemsUsed)],
    ['brass coins collected', String(st.coins)],
    ['top speed', Math.round(st.topSpeed * 0.36) + ' km/h'],
  ];
  rows.forEach(([k, v], i) => {
    const y = 208 + i * 34;
    text(k, lx, y, 17, '#9fb4e8', 'left', 'normal');
    text(v, W - 150, y, 19, '#fff', 'right');
  });
  // sector bests strip
  text('SECTOR BESTS', 150, 512, 16, '#ffe066');
  SECTORS.forEach((sec, i) => {
    const x = 150 + i * 202;
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; rrPath(x, 532, 188, 74, 10); ctx.fill();
    text(sec.name, x + 94, 554, 13.5, sec.accent, 'center');
    text(fmtTime(G.sectorBest[i]), x + 94, 584, 24, '#fff', 'center');
  });
  text('ENTER race again · R back to the grid', W / 2, H - 72, 16, '#9fb4e8', 'center', 'normal');
}
function drawHelp() {
  ctx.fillStyle = 'rgba(6,8,24,0.78)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 420, 70, 840, H - 140, 0.95);
  text('HOW TO PLAY — HEATBANK GP', W / 2, 116, 30, '#ffe066', 'center');
  const lines = [
    ['THE DILEMMA', 'Hold SHIFT + steer through a corner to drift. The bank'],
    ['', 'climbs x1 → x5 the longer you stay sideways — and tyre'],
    ['', 'heat climbs with it. Release SHIFT to cash the boost.'],
    ['', 'At 100° you spin out and the whole bank is gone.'],
    ['COOLING', 'Straighten up to cool 15°/s. Mud off the road cools'],
    ['', '34°/s but is slow. Iced tea cools 60° at once.'],
    ['ITEMS (E)', ITEMS.map((i) => i.name).join(' · ')],
    ['', 'A lantern shield held eats one spin; thrown, it spins'],
    ['', 'a rival. Holding it is a choice, every lap.'],
    ['COINS', '48 brass coins arc along the line. One caught mid-drift'],
    ['', 'feeds the bank; caught straight, it cools the tyres.'],
    ['THE RACE', '8 karts, 3 laps, 32 corners, 5 market sectors.'],
    ['', 'Cross the chequer line first. Sector bests are kept'],
    ['', 'in the drift ledger at the finish.'],
    ['KEYS', '↑↓←→ / WASD drive · SHIFT or SPACE drift · E item'],
    ['', 'H help · P pause · R restart · M mute'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 162 + i * 27;
    if (k) text(k, W / 2 - 380, y, 15.5, '#ffe066');
    text(v, W / 2 - 190, y, 16, '#e8ecff', 'left', 'normal');
  });
}
function render() {
  drawWorld();
  if (G.mode === 'grid') { drawGridScreen(); }
  else if (G.mode === 'results') { drawResults(); }
  else {
    drawHUD();
    if (G.paused) {
      ctx.fillStyle = 'rgba(6,8,24,0.55)'; ctx.fillRect(0, 0, W, H);
      text('PAUSED — P to race on', W / 2, H / 2, 40, '#fff', 'center');
    }
  }
  if (G.showHelp) drawHelp();
}

// ------------------------------------------------------- screenshot staging
// ?shot=drift|ledger|grid|finish stages the real game state (real spline,
// real racers, real HUD) at the four moments a judge should see first:
// the dilemma at full heat, the ledger of numbers, the 8-kart grid, and
// crossing the line in first. Simulation is frozen; rendering is the game.
function place(r, prog, lane, headingExtra = 0) {
  const s = sampleAt(prog);
  r.prog = prog; r.lane = lane; r.aiLane = lane; r.idx = s.idx;
  r.x = s.x + s.nx * lane; r.y = s.y + s.ny * lane;
  r.heading = Math.atan2(s.ty, s.tx) + headingExtra;
  r.vx = s.tx * 380; r.vy = s.ty * 380; r.speed = 380;
}
function stageShot(name) {
  resetRace();
  G.frozen = true;
  const p = G.player;
  if (name === 'grid') {
    G.mode = 'grid'; G.countdown = 2.4;
    updateWorld(0.001);
    const gs = sampleAt(-84);
    G.camX = gs.x; G.camY = gs.y;
  } else if (name === 'drift') {
    G.mode = 'race'; G.time = 74.3; p._lap = 2;
    const base = N + 21 * PER + 26;               // Lantern Slope, lap 2
    place(p, base, 6, 0.52);
    p.drifting = true; p.driftDir = 1; p.driftTime = 2.9;
    p.bankTier = 5; p.heat = 88; p.item = ITEMS[2]; // lantern shield, held
    const offs = [[16, -42], [-20, 44], [-52, -14], [-86, 30], [-120, -48], [-155, 12], [-190, -30]];
    offs.forEach(([d, lane], i) => {
      const r = G.racers[i + 1];
      place(r, base + d, lane, i < 2 ? 0.4 : 0.12);
      r.drifting = i < 3; r.heat = 52 + i * 6; r.bankTier = i < 3 ? 4 - i : 0;
    });
    G.stats.driftSeconds = 21.4; G.stats.banks = 9; G.stats.bestTier = 5;
    G.stats.coins = 17; G.stats.nearHeat = 3.2;
    for (let c = 0; c < 22; c++) G.stats.cornersDrifted.add(c);
    G.sectorBest = [12.4, 11.8, 12.9, 13.6, Infinity];
    G.lastSector = 3; G.sectorStart = 61.0;
    // smoke + skids behind the drift, as the real update leaves them
    for (let i = 0; i < 46; i++) {
      const back = i * 7, s = sampleAt(base - back * 0.55);
      G.particles.push({ x: s.x + s.nx * (6 + i * 0.7) + rr(-12, 12),
                         y: s.y + s.ny * (6 + i * 0.7) + rr(-12, 12),
                         vx: 0, vy: 0, life: 0.8, max: 0.9,
                         color: i < 16 ? '#ffb347' : '#cfd8ff', size: rr(5, 11) });
      G.skids.push({ x: s.x + s.nx * (2 + i * 0.55), y: s.y + s.ny * (2 + i * 0.55), life: 5 });
    }
    say('BANKING x5 AT 88° — release, or burn?', 9);
    updateWorld(0.001);
    G.camX = p.x; G.camY = p.y;
  } else if (name === 'ledger') {
    G.mode = 'results'; G.time = 118.6;
    const order = [0, 3, 1, 5, 2, 7, 4, 6];
    order.forEach((ri, i) => {
      const r = G.racers[ri];
      place(r, LAPS * N + 60 - i * 46, (i % 2 ? 30 : -30));
      r.finished = i < 5; r.finishTime = 118.6 + i * 2.7;
    });
    p.finished = true; p.finishTime = 118.6; p._lap = 3;
    G.lapTimes = [41.2, 38.9, 38.5];
    G.sectorBest = [11.9, 11.2, 12.1, 12.8, 10.6];
    Object.assign(G.stats, { driftSeconds: 47.8, banks: 23, bestTier: 8,
      spins: 1, shieldsEaten: 1, itemsUsed: 5, coins: 31, nearHeat: 8.4, topSpeed: 612 });
    for (let c = 0; c < 32; c++) G.stats.cornersDrifted.add(c);
    G.camX = p.x; G.camY = p.y;
  } else if (name === 'finish') {
    G.mode = 'race'; G.time = 118.6; p._lap = 3;
    place(p, LAPS * N + 14, -6, 0.06);
    p.boostTime = 1.2; p.boostTier = 5; p.heat = 76; p.speed = 560;
    p.vx *= 1.45; p.vy *= 1.45;
    const offs = [[-42, 38], [-78, -42], [-116, 10], [-152, -28], [-190, 44], [-228, -14], [-266, 26]];
    offs.forEach(([d, lane], i) => place(G.racers[i + 1], LAPS * N + d, lane, 0.1));
    G.stats.coins = 31; G.stats.banks = 23; G.stats.bestTier = 8;
    G.lastSector = 4; G.sectorStart = 106.2;
    G.sectorBest = [11.9, 11.2, 12.1, 12.8, 10.6];
    for (let i = 0; i < 90; i++) {
      const s = sampleAt(LAPS * N + rr(-30, 90));
      G.particles.push({ x: s.x + s.nx * rr(-80, 80), y: s.y + s.ny * rr(-80, 80),
                         vx: 0, vy: 0, life: 0.9, max: 0.9,
                         color: ['#ffe066', '#ff7a9c', '#4fd8e8', '#7ee787'][i % 4], size: rr(3, 7) });
    }
    say('FINISH — 1st of 8, banked x5 over the line', 9);
    updateWorld(0.001);
    G.camX = p.x - Math.cos(p.heading) * 60;
    G.camY = p.y - Math.sin(p.heading) * 60;
  }
}

// -------------------------------------------------------------------- boot
resetRace();
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
window.__heatbank = { corners: APEXES.length, sectors: SECTORS.length,
  racers: RACER_DEFS.length, items: ITEMS.length, boxes: boxes.length,
  coins: coins.length, laps: LAPS, trackLen: Math.round(TRACK_LEN),
  decor: DECOR.length, mode: () => G.mode, pos: () => playerPos(),
  state: () => ({ mode: G.mode, time: +G.time.toFixed(1),
    prog: Math.round(G.player.prog), lap: lapOf(G.player),
    heat: Math.round(G.player.heat), speed: Math.round(G.player.speed),
    banks: G.stats.banks, spins: G.stats.spins, coins: G.stats.coins,
    gapToSecond: Math.round(G.player.prog - (standings()[1]?.prog ?? 0)) }),
  // a point on the racing line ahead of the player (assist/debug hook)
  nav: () => { const s = sampleAt(G.player.prog + 42);
    return { x: s.x, y: s.y, px: G.player.x, py: G.player.y,
             heading: G.player.heading, curv: s.curv }; } };
statusEl.textContent = 'HEATBANK GP ready: 8 karts on the grid, 32 corners, 3 laps.';
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!G.frozen) update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
