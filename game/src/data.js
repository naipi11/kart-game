// data.js — pure data and track mathematics for Turbo Taffy Grand Prix.
// No DOM, no canvas: everything here is importable from Node for logic tests.
//
// The headline numbers are literal and live here so the HUD, the README and
// the tests all read the same truth:
//   12 karts, 8 tracks, 12 item boxes per track (96 in the cup), 3 laps.

export const LAPS = 3;
export const RACER_COUNT = 12;
export const TRACK_COUNT = 8;
export const BOXES_PER_TRACK = 12;
export const TOTAL_BOXES = TRACK_COUNT * BOXES_PER_TRACK; // 96
export const ROAD_HALF = 78; // half the drivable road width, world units
export const POINTS_TABLE = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

// ---------------------------------------------------------------- RNG ----
// Deterministic seeded RNG (mulberry32) so ?seed=N replays the same race,
// the same decor scatter and the same item roulette every time.
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let a = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 1;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + rng() * (hi - lo);
  rng.int = (lo, hi) => Math.floor(rng.range(lo, hi + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.chance = (p) => rng() < p;
  return rng;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

export function angleWrap(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
}

// ------------------------------------------------------------- racers ----
// Twelve racers: the player (Pip) plus eleven named rivals, each with a
// distinct kart colour, helmet colour and a small personality spread used
// by the AI (top speed, cornering bravery, item aggression).
export const RACERS = [
  { name: 'Pip',     title: 'You',            color: '#ff4757', accent: '#ffd32a', helmet: '#ffffff', skill: 1.0,   brave: 0.9,  aggro: 0.5,  player: true },
  { name: 'Mabel',   title: 'Maple Baroness', color: '#ff7f50', accent: '#2f3542', helmet: '#ff7f50', skill: 0.985, brave: 0.86, aggro: 0.55 },
  { name: 'Basil',   title: 'Mint Mechanic',  color: '#2ed573', accent: '#ffffff', helmet: '#14532d', skill: 0.978, brave: 0.92, aggro: 0.4 },
  { name: 'Coco',    title: 'Cocoa Comet',    color: '#8d5524', accent: '#f7d794', helmet: '#f7d794', skill: 0.99,  brave: 0.8,  aggro: 0.62 },
  { name: 'Peppa',   title: 'Peppermint Pro', color: '#eccc68', accent: '#e55039', helmet: '#e55039', skill: 0.972, brave: 0.95, aggro: 0.48 },
  { name: 'Soda',    title: 'Fizz Wizard',    color: '#1e90ff', accent: '#a4e8ff', helmet: '#dff6ff', skill: 0.982, brave: 0.88, aggro: 0.7 },
  { name: 'Toffee',  title: 'Golden Granny',  color: '#e1b12c', accent: '#7f4f24', helmet: '#fff3c4', skill: 0.968, brave: 0.78, aggro: 0.44 },
  { name: 'Jelly',   title: 'Wobble Queen',   color: '#fd79a8', accent: '#6c5ce7', helmet: '#ffe3f0', skill: 0.975, brave: 0.9,  aggro: 0.58 },
  { name: 'Figaro',  title: 'Opera Otter',    color: '#6c5ce7', accent: '#fdcb6e', helmet: '#2d3436', skill: 0.98,  brave: 0.84, aggro: 0.52 },
  { name: 'Bramble', title: 'Thorn Racer',    color: '#00b894', accent: '#dfe6e9', helmet: '#0b3d2e', skill: 0.966, brave: 0.97, aggro: 0.66 },
  { name: 'Nougat',  title: 'Silent Sprinter',color: '#dfe6e9', accent: '#636e72', helmet: '#636e72', skill: 0.988, brave: 0.82, aggro: 0.38 },
  { name: 'Vespa',   title: 'Volcano Vixen',  color: '#2d3436', accent: '#ff6b35', helmet: '#ff6b35', skill: 0.992, brave: 0.93, aggro: 0.75 },
];

// -------------------------------------------------------------- items ----
// Eight original item types. `icon` is drawn as a glyph on the HUD slot and
// above karts; weights shift with race position (leaders get defence,
// tail-enders get the big comebacks), like every good kart game.
export const ITEMS = [
  { id: 'chili',     name: 'Chili Boost',    icon: '🌶', color: '#ff3838', desc: 'A fiery burst of speed.' },
  { id: 'soap',      name: 'Soap Slick',     icon: '🧼', color: '#7ed6df', desc: 'Drop a slippery slick behind you.' },
  { id: 'bubble',    name: 'Bubble Shield',  icon: '🫧', color: '#54c8ff', desc: 'A bubble that blocks one hit.' },
  { id: 'magnet',    name: 'Coin Magnet',    icon: '🧲', color: '#e84118', desc: 'Vacuum nearby coins; tug the kart ahead.' },
  { id: 'rocket',    name: 'Soda Rocket',    icon: '🚀', color: '#00a8ff', desc: 'A fizzy homing rocket. Spin-out guaranteed.' },
  { id: 'taffy',     name: 'Taffy Trap',     icon: '🍬', color: '#fd79a8', desc: 'Sticky taffy that glues rivals down.' },
  { id: 'sprinkles', name: 'Star Sprinkles', icon: '✨', color: '#fbc531', desc: 'Brief invincible rainbow speed.' },
  { id: 'coin',      name: 'Coin Cache',     icon: '🪙', color: '#f5cd30', desc: 'Instant coins, and coins mean speed.' },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Position-aware roulette weights: index 0 is race leader, 11 is last.
const ITEM_WEIGHTS = {
  chili:     [2, 4, 6, 8, 10, 12, 12, 12, 12, 12, 12, 12],
  soap:      [10, 10, 9, 8, 7, 6, 5, 4, 4, 3, 3, 3],
  bubble:    [9, 9, 8, 7, 6, 5, 5, 4, 4, 3, 3, 3],
  magnet:    [3, 4, 6, 7, 8, 8, 8, 8, 8, 8, 8, 8],
  rocket:    [0, 1, 3, 5, 7, 9, 11, 13, 14, 15, 15, 15],
  taffy:     [8, 8, 7, 7, 6, 5, 5, 4, 4, 3, 3, 3],
  sprinkles: [0, 0, 0, 1, 2, 3, 5, 7, 9, 11, 13, 14],
  coin:      [10, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 2],
};

export function pickItem(rng, position) {
  const pos = clamp(position - 1, 0, RACER_COUNT - 1);
  let total = 0;
  for (const item of ITEMS) total += ITEM_WEIGHTS[item.id][pos];
  let roll = rng() * total;
  for (const item of ITEMS) {
    roll -= ITEM_WEIGHTS[item.id][pos];
    if (roll <= 0) return item.id;
  }
  return 'chili';
}

// ------------------------------------------------------------- tracks ----
// Eight closed circuits. Control points are world coordinates; the racing
// line is a closed Catmull-Rom spline through them (see buildTrack).
// Themes drive every colour the renderer uses, so each track reads as a
// different place at a glance, including on the cover overview.
export const TRACKS = [
  {
    id: 'candy-coast', name: 'Candy Coast', tagline: 'Salt air, sugar sand, one very smug lighthouse.',
    theme: { ground: '#f7e3ac', ground2: '#f3d68b', road: '#5b5f6e', roadEdge: '#ffffff', accent: '#ff4757', accent2: '#1e90ff', water: '#35b6e8', decor: 'beach', offroad: 'sand' },
    points: [[420,1050],[300,700],[430,380],[820,240],[1250,330],[1560,180],[1980,300],[2240,620],[2080,940],[2280,1240],[1900,1470],[1400,1360],[980,1500],[560,1380]],
  },
  {
    id: 'taffy-hills', name: 'Taffy Hills', tagline: 'Rolling pink hills and a ribbon of road.',
    theme: { ground: '#a8e063', ground2: '#8fd14f', road: '#6b5b73', roadEdge: '#fff6f9', accent: '#fd79a8', accent2: '#ffeaa7', water: '#74b9ff', decor: 'hills', offroad: 'grass' },
    points: [[500,1200],[330,760],[620,420],[1050,560],[1330,260],[1720,420],[2050,300],[2280,680],[1960,920],[2200,1280],[1750,1500],[1280,1300],[900,1520],[540,1420]],
  },
  {
    id: 'soda-lake', name: 'Soda Lake', tagline: 'Fizzy water, bottle-cap buoys, zero flat tyres.',
    theme: { ground: '#7fd8c9', ground2: '#63c7b4', road: '#485460', roadEdge: '#e8fbff', accent: '#00a8ff', accent2: '#fbc531', water: '#0984e3', decor: 'lake', offroad: 'grass' },
    points: [[460,980],[620,560],[1050,380],[1420,620],[1760,360],[2160,520],[2240,980],[1900,1180],[2020,1460],[1500,1540],[1080,1320],[700,1480],[420,1300]],
  },
  {
    id: 'peppermint-forest', name: 'Peppermint Forest', tagline: 'Striped pines and a twisty shaded ribbon.',
    theme: { ground: '#3f9d63', ground2: '#348754', road: '#5d4a3a', roadEdge: '#f5f0e6', accent: '#e55039', accent2: '#ffffff', water: '#48c2a8', decor: 'forest', offroad: 'grass' },
    points: [[520,1350],[340,900],[700,700],[560,380],[980,260],[1240,560],[1580,300],[1980,460],[2140,860],[1800,1080],[2050,1420],[1520,1520],[1120,1280],[760,1500]],
  },
  {
    id: 'caramel-desert', name: 'Caramel Desert', tagline: 'Melted dunes, cactus candy, heat shimmer.',
    theme: { ground: '#f2c879', ground2: '#eab45e', road: '#7a5c48', roadEdge: '#fff3d6', accent: '#d35400', accent2: '#27ae60', water: '#56ccf2', decor: 'desert', offroad: 'sand' },
    points: [[440,1100],[380,620],[820,360],[1240,540],[1560,260],[2020,380],[2260,760],[1980,1060],[2220,1400],[1680,1540],[1220,1330],[820,1520],[480,1400]],
  },
  {
    id: 'jelly-volcano', name: 'Jelly Volcano', tagline: 'It wobbles. It rumbles. It is mostly dessert.',
    theme: { ground: '#4a3b47', ground2: '#3d303b', road: '#2f2a33', roadEdge: '#ffb8a1', accent: '#ff6b35', accent2: '#fd79a8', water: '#ff7b54', decor: 'volcano', offroad: 'ash' },
    points: [[500,1250],[360,820],[760,640],[700,330],[1150,300],[1420,600],[1800,340],[2200,560],[2140,1020],[1820,1200],[1980,1490],[1450,1500],[1050,1300],[640,1490]],
  },
  {
    id: 'mint-snowfield', name: 'Mint Snowfield', tagline: 'Crisp mint snow and very brave snowmen.',
    theme: { ground: '#eafaf3', ground2: '#d3f2e2', road: '#7f8c9b', roadEdge: '#ffffff', accent: '#00b894', accent2: '#e55039', water: '#a8e6ff', decor: 'snow', offroad: 'snow' },
    points: [[480,1080],[340,660],[760,420],[1120,640],[1460,340],[1900,300],[2240,640],[2020,980],[2260,1330],[1800,1520],[1320,1330],[920,1530],[520,1400]],
  },
  {
    id: 'golden-final', name: 'Golden Taffy Final', tagline: 'The trophy track. Everything glitters here.',
    theme: { ground: '#8e6cc8', ground2: '#7c59b8', road: '#3b2d5c', roadEdge: '#ffe9a8', accent: '#fbc531', accent2: '#fd79a8', water: '#6c5ce7', decor: 'final', offroad: 'grass' },
    points: [[520,1300],[380,860],[820,720],[640,380],[1100,260],[1400,580],[1760,320],[2180,520],[2080,940],[2280,1300],[1820,1520],[1340,1310],[920,1530],[580,1480]],
  },
];

// ----------------------------------------------------------- geometry ----
// Closed Catmull-Rom spline sampling. Each sample carries position, unit
// tangent, unit normal and cumulative arc length, which is everything the
// physics, AI, minimap and progress maths need.
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(track, samplesPerSegment = 26) {
  const pts = track.points;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < samplesPerSegment; j++) {
      raw.push(catmull(p0, p1, p2, p3, j / samplesPerSegment));
    }
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const [x, y] = raw[i];
    const [nx2, ny2] = raw[(i + 1) % raw.length];
    const [px, py] = raw[(i - 1 + raw.length) % raw.length];
    let tx = nx2 - px;
    let ty = ny2 - py;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    if (i > 0) length += Math.hypot(x - raw[i - 1][0], y - raw[i - 1][1]);
    samples.push({ x, y, tx, ty, nx: -ty, ny: tx, dist: length, curve: 0 });
  }
  const closing = Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  const totalLength = length + closing;
  // Curvature estimate: heading change over the next few samples. The AI
  // uses it to brake for corners; the renderer uses it for chevron signs.
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 9) % samples.length];
    a.curve = Math.abs(angleWrap(Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx)));
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return {
    track, samples, length: totalLength,
    bounds: { minX: minX - 240, minY: minY - 240, maxX: maxX + 240, maxY: maxY + 240 },
    roadHalf: ROAD_HALF,
  };
}

const builtCache = new Map();
export function getBuilt(track) {
  if (!builtCache.has(track.id)) builtCache.set(track.id, buildTrack(track));
  return builtCache.get(track.id);
}

// Point at arc-length `dist` (wraps) offset `lateral` from the centre line.
export function pointAt(built, dist, lateral = 0) {
  const L = built.length;
  let d = ((dist % L) + L) % L;
  const samples = built.samples;
  // Binary search for the segment containing d.
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= d) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segLen = ((b.dist - a.dist) + L) % L || 1;
  const t = clamp((d - a.dist) / segLen, 0, 1);
  const x = lerp(a.x, b.x, t);
  const y = lerp(a.y, b.y, t);
  let tx = lerp(a.tx, b.tx, t);
  let ty = lerp(a.ty, b.ty, t);
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl; ty /= tl;
  return {
    x: x + -ty * lateral,
    y: y + tx * lateral,
    tx, ty, nx: -ty, ny: tx,
    angle: Math.atan2(ty, tx),
    index: lo,
    curve: lerp(a.curve, b.curve, t),
  };
}

// Nearest point on the centre line to (x, y), searching a window around a
// hint index so it stays O(window) per kart per frame and cannot teleport
// to a different part of the circuit where the track folds near itself.
export function nearestOnTrack(built, x, y, hintIndex = 0, window = 90) {
  const samples = built.samples;
  const n = samples.length;
  let best = null;
  let bestD2 = Infinity;
  const search = (i) => {
    const s = samples[((i % n) + n) % n];
    const dx = x - s.x;
    const dy = y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = { s, index: ((i % n) + n) % n }; }
  };
  if (window >= n) {
    for (let i = 0; i < n; i++) search(i);
  } else {
    for (let i = hintIndex - window; i <= hintIndex + window; i++) search(i);
  }
  const s = best.s;
  const dx = x - s.x;
  const dy = y - s.y;
  const along = dx * s.tx + dy * s.ty;
  const lateral = dx * s.nx + dy * s.ny;
  return {
    index: best.index,
    dist: s.dist + along,
    lateral,
    distance: Math.hypot(dx, dy),
    onRoad: Math.abs(lateral) <= built.roadHalf,
    sample: s,
  };
}

// Starting grid: 2 karts wide, 6 rows, staggered behind the start line.
export function gridSlots(built) {
  const slots = [];
  for (let i = 0; i < RACER_COUNT; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const dist = -46 - row * 58 - col * 16;
    const lateral = col === 0 ? -34 : 34;
    const p = pointAt(built, dist, lateral);
    slots.push({ ...p, dist, lateral, row, col });
  }
  return slots;
}

// Exactly 12 item boxes per track: four rows of three, spread around the
// lap so there is always a box fight coming up.
export function itemBoxSpots(built) {
  const spots = [];
  const rowsAt = [0.14, 0.38, 0.62, 0.86];
  for (const f of rowsAt) {
    for (const lateral of [-44, 0, 44]) {
      const dist = f * built.length;
      const p = pointAt(built, dist, lateral);
      spots.push({ x: p.x, y: p.y, dist, lateral });
    }
  }
  return spots; // 4 rows x 3 = 12
}

// Coin lines: arcs of five coins on the racing line between item rows.
export function coinSpots(built) {
  const spots = [];
  const groupsAt = [0.05, 0.26, 0.5, 0.74, 0.95];
  for (const f of groupsAt) {
    for (let i = 0; i < 5; i++) {
      const dist = f * built.length + (i - 2) * 42;
      const lateral = Math.sin(i * 1.2) * 26;
      const p = pointAt(built, dist, lateral);
      spots.push({ x: p.x, y: p.y, dist, lateral });
    }
  }
  return spots;
}

// Boost pads sit on corner exits where a brave line pays off.
export function boostPadSpots(built) {
  const spots = [];
  const at = [0.2, 0.45, 0.7, 0.92];
  at.forEach((f, i) => {
    const dist = f * built.length;
    const p = pointAt(built, dist, i % 2 === 0 ? -30 : 30);
    spots.push({ x: p.x, y: p.y, dist, angle: p.angle, tx: p.tx, ty: p.ty });
  });
  return spots;
}

// ------------------------------------------------------ progress math ----
// A racer's continuous progress: negative on the grid, 0 at the start line,
// LAPS * length at the finish. Lap and ranking derive from this one number.
export function lapFromProgress(progress, length) {
  return clamp(Math.floor(progress / length) + 1, 1, LAPS);
}

export function isFinished(progress, length) {
  return progress >= LAPS * length;
}

// Unwrap a wrapped arc-length reading into continuous progress, given the
// previous progress (handles crossing the start line in either direction).
export function unwrapProgress(prevProgress, wrappedDist, length) {
  const prevWrapped = ((prevProgress % length) + length) % length;
  let delta = wrappedDist - prevWrapped;
  if (delta > length / 2) delta -= length;
  if (delta < -length / 2) delta += length;
  // Clamp wild jumps (respawns, collisions) so progress stays believable.
  delta = clamp(delta, -260, 260);
  return prevProgress + delta;
}

export function rankRacers(racers) {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export const HEADLINE = '12 KARTS • 96 ITEM BOXES • 8 TRACKS • 3 LAPS';
export const TITLE = 'Turbo Taffy Grand Prix';
