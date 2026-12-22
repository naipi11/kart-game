// main.js — game state, physics, AI, items, input and screen flow for
// Turbo Taffy Grand Prix: 12 karts, 96 item boxes, 8 tracks, 3 laps.
//
// Screens: title -> (cup | track select | how to) -> countdown -> race ->
// results -> cup standings -> next race ... -> podium. Staged ?shot=
// scenes render deterministic paused moments for the screenshots, and
// ?seed=N makes a whole race reproducible.

import {
  BOXES_PER_TRACK, HEADLINE, ITEMS, LAPS, POINTS_TABLE, RACERS, RACER_COUNT,
  TITLE, TRACKS, angleWrap, boostPadSpots, clamp, coinSpots, formatTime,
  getBuilt, gridSlots, isFinished, itemBoxSpots, lapFromProgress, lerp,
  makeRng, nearestOnTrack, ordinal, pickItem, pointAt, rankRacers,
  unwrapProgress,
} from './data.js';
import { VIEW_H, VIEW_W, draw } from './render.js';
import { Sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) || 1 : (Date.now() % 100000);
const shot = params.get('shot');
const rng = makeRng(seed * 7919 + 13);
const sfx = new Sfx();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const reserve = shot ? 0 : 42; // room for the controls hint under the canvas
  const scale = Math.min(innerWidth / VIEW_W, (innerHeight - reserve) / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
addEventListener('resize', fitCanvas);
if (shot) document.body.classList.add('shot');
fitCanvas();

// --------------------------------------------------------------- state ---
const G = {
  mode: 'title',
  time: 0,
  raceTime: 0,
  countdownT: 0,
  seed,
  shot,
  shotPaused: false,
  trackIndex: 0,
  track: TRACKS[0],
  built: getBuilt(TRACKS[0]),
  decor: [],
  grid: [],
  racers: [],
  ranked: [],
  boxes: [],
  coins: [],
  pads: [],
  hazards: [],
  rockets: [],
  particles: [],
  cam: { x: 1300, y: 900, zoom: 0.4 },
  buttons: [],
  mouse: { x: -100, y: -100 },
  message: '',
  subMessage: '',
  messageUntil: 0,
  messageSize: 54,
  messageColor: '#ffe9a8',
  wrongWay: false,
  muted: false,
  cup: { active: false, index: 0, points: new Array(RACER_COUNT).fill(0), scored: false },
  results: [],
  finishTimer: -1,
  headline: HEADLINE,
  title: TITLE,
};
G.cupOrder = () => [...Array(RACER_COUNT).keys()]
  .sort((a, b) => G.cup.points[b] - G.cup.points[a] || a - b);

function showMessage(msg, sub = '', seconds = 2.2, color = '#ffe9a8', size = 54) {
  G.message = msg;
  G.subMessage = sub;
  G.messageUntil = G.time + seconds;
  G.messageColor = color;
  G.messageSize = size;
}

// --------------------------------------------------------------- decor ---
const DECOR_KINDS = {
  beach: ['palm', 'palm', 'tree', 'lollipop', 'house', 'rock', 'flag'],
  hills: ['tree', 'tree', 'lollipop', 'house', 'flag', 'rock'],
  lake: ['tree', 'palm', 'house', 'lollipop', 'flag', 'rock'],
  forest: ['pine', 'pine', 'pine', 'tree', 'lollipop', 'house'],
  desert: ['cactus', 'cactus', 'rock', 'house', 'flag', 'lollipop'],
  volcano: ['rock', 'rock', 'pine', 'flag', 'crystal', 'lollipop'],
  snow: ['pine', 'pine', 'snowman', 'house', 'flag', 'tree'],
  final: ['crystal', 'lollipop', 'tree', 'flag', 'house', 'crystal'],
};
const HOUSE_TINTS = ['#fff3e0', '#ffe0ec', '#e0f2ff', '#e6ffe0', '#fff9db', '#f3e8ff'];

function buildDecor(track, built) {
  const drng = makeRng(seed * 31 + track.id.length * 101 + TRACKS.indexOf(track) * 1009);
  const decor = [];
  const b = built.bounds;
  const kinds = DECOR_KINDS[track.theme.decor] || DECOR_KINDS.hills;
  // Ponds first (they render under the road).
  const pondCount = track.theme.decor === 'desert' || track.theme.decor === 'volcano' ? 2 : 4;
  for (let i = 0; i < pondCount; i++) {
    for (let tries = 0; tries < 40; tries++) {
      const x = drng.range(b.minX + 120, b.maxX - 120);
      const y = drng.range(b.minY + 120, b.maxY - 120);
      const near = nearestOnTrack(built, x, y, 0, 100000);
      if (near.distance > built.roadHalf + 150) {
        decor.push({ kind: 'pond', x, y, s: drng.range(95, 155), rot: drng.range(0, 3), seed: drng() * 9 });
        break;
      }
    }
  }
  // Scattered scenery, kept clear of the road ribbon.
  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 150; tries++) {
    const x = drng.range(b.minX - 60, b.maxX + 60);
    const y = drng.range(b.minY - 60, b.maxY + 60);
    const near = nearestOnTrack(built, x, y, 0, 100000);
    if (near.distance < built.roadHalf + 58) continue;
    if (decor.some((d) => d.kind !== 'pond' && Math.hypot(d.x - x, d.y - y) < 74)) continue;
    if (decor.some((d) => d.kind === 'pond' && Math.hypot(d.x - x, d.y - y) < d.s * 1.02)) continue;
    const kind = drng.pick(kinds);
    decor.push({
      kind, x, y,
      s: kind === 'house' ? drng.range(34, 46) : drng.range(24, 44),
      rot: drng.range(0, Math.PI * 2),
      seed: drng() * 9,
      tint: kind === 'house' ? drng.pick(HOUSE_TINTS) : drng.pick(['#ff4757', '#1e90ff', '#fbc531', '#2ed573', '#fd79a8']),
    });
    placed++;
  }
  // Grandstand + flag row along the start straight.
  const standAt = pointAt(built, -30, -(built.roadHalf + 150));
  decor.push({ kind: 'grandstand', x: standAt.x, y: standAt.y, s: 44, rot: standAt.angle, seed: drng() * 9 });
  for (let i = 0; i < 7; i++) {
    const p = pointAt(built, -260 + i * 95, built.roadHalf + 46);
    decor.push({ kind: 'flag', x: p.x, y: p.y, s: 30, rot: 0, seed: drng() * 9, tint: ['#ff4757', '#fbc531', '#1e90ff', '#2ed573'][i % 4] });
  }
  // One signature landmark in the infield, as far from the road as possible.
  let best = null;
  for (let i = 0; i < 260; i++) {
    const x = drng.range(b.minX + 200, b.maxX - 200);
    const y = drng.range(b.minY + 200, b.maxY - 200);
    const near = nearestOnTrack(built, x, y, 0, 100000);
    if (!best || near.distance > best.distance) best = { x, y, distance: near.distance };
  }
  const landmark = { beach: 'lighthouse', volcano: 'volcano', final: 'crystal', snow: 'snowman' }[track.theme.decor];
  if (landmark && best && best.distance > built.roadHalf + 130) {
    decor.push({ kind: landmark, x: best.x, y: best.y, s: landmark === 'snowman' ? 58 : 66, rot: 0, seed: drng() * 9 });
  }
  return decor;
}

// -------------------------------------------------------------- racers ---
function makeRacer(def, index) {
  return {
    def, index,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, speed: 0,
    steerVis: 0, progress: 0, distAlong: 0, lateral: 0, idx: 0,
    lap: 1, position: index + 1, finished: false, finishTime: 0,
    lapStart: 0, bestLap: 0, lastLap: 0,
    item: null, rouletteT: 0, rouletteIcon: 'chili', rouletteTickT: 0,
    boostT: 0, shieldT: 0, starT: 0, spinT: 0, spinAngle: 0, gluedT: 0,
    magnetT: 0, coins: 0, driftCharge: 0, drifting: false, wasDrifting: false,
    aiLane: 0, aiLaneT: 0, aiItemT: 0, aiSkill: def.skill, launchDelay: 0,
    bumpCd: 0, exhaustT: 0, offRoad: false,
  };
}
G.racers = RACERS.map(makeRacer);
G.ranked = [...G.racers];

function gridOrder() {
  const order = [...Array(RACER_COUNT).keys()];
  if (G.cup.active && G.cup.index > 0) {
    // Reverse championship order: leaders start at the back, chaos ensues.
    return G.cupOrder().reverse();
  }
  // Opening grid: rivals seeded by skill with a shuffle, player mid-pack.
  const rivals = order.slice(1).sort((a, b) => RACERS[b].skill - RACERS[a].skill + (rng() - 0.5) * 0.02);
  rivals.splice(5, 0, 0); // player starts 6th of 12
  return rivals;
}

function setupRace(trackIndex) {
  G.trackIndex = trackIndex;
  G.track = TRACKS[trackIndex];
  G.built = getBuilt(G.track);
  G.decor = buildDecor(G.track, G.built);
  G.grid = gridSlots(G.built);
  G.boxes = itemBoxSpots(G.built).map((s, i) => ({ ...s, active: true, respawnT: 0, phase: i * 0.9 }));
  G.coins = coinSpots(G.built).map((s, i) => ({ ...s, active: true, respawnT: 0, phase: i * 0.7 }));
  G.pads = boostPadSpots(G.built);
  G.hazards = [];
  G.rockets = [];
  G.particles = [];
  G.raceTime = 0;
  G.finishTimer = -1;
  G.results = [];
  G.cup.scored = false;
  const order = gridOrder();
  order.forEach((racerIdx, slotIdx) => {
    const r = G.racers[racerIdx];
    const slot = G.grid[slotIdx];
    Object.assign(r, {
      x: slot.x, y: slot.y, angle: slot.angle, vx: 0, vy: 0, speed: 0,
      progress: slot.dist, distAlong: slot.dist, lateral: slot.lateral,
      idx: slot.index, lap: 1, finished: false, finishTime: 0,
      lapStart: 0, bestLap: 0, lastLap: 0, item: null, rouletteT: 0,
      boostT: 0, shieldT: 0, starT: 0, spinT: 0, gluedT: 0, magnetT: 0,
      coins: 0, driftCharge: 0, drifting: false,
      aiLane: slot.lateral * 0.6, aiLaneT: rng.range(1, 4), aiItemT: 0,
      launchDelay: rng.range(0.05, 0.4),
    });
  });
  updateRankings();
  snapCameraToPlayer();
}

function updateRankings() {
  G.ranked = rankRacers(G.racers);
  G.ranked.forEach((r, i) => { r.position = i + 1; });
}

function fitOverview(topPad = 0) {
  const b = G.built.bounds;
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const zoom = Math.min((VIEW_W - 36) / w, (VIEW_H - topPad - 30) / h);
  G.cam.zoom = zoom;
  G.cam.x = (b.minX + b.maxX) / 2;
  G.cam.y = (b.minY + b.maxY) / 2 + topPad / (2 * zoom);
}

function snapCameraToPlayer() {
  const p = G.racers[0];
  G.cam.x = p.x;
  G.cam.y = p.y;
  G.cam.zoom = 0.92;
}

// ------------------------------------------------------------ flow -------
function refreshButtons() {
  const cx = VIEW_W / 2;
  G.buttons = [];
  const add = (id, label, x, y, w, h, opts = {}) => G.buttons.push({ id, label, x, y, w, h, ...opts });
  switch (G.mode) {
    case 'title':
      add('cup', '🏆  CUP MODE', cx - 230, 356, 460, 66, { primary: true, sub: '8 tracks • points • 1 golden trophy' });
      add('single', 'SINGLE RACE', cx - 230, 438, 460, 58, { sub: 'Pick any of the 8 tracks' });
      add('howto', 'HOW TO PLAY', cx - 230, 510, 460, 58, { sub: 'Controls, items and rocket starts' });
      break;
    case 'howto':
      add('back', '← BACK', cx - 140, 636, 280, 54, { primary: true });
      break;
    case 'select': {
      const cw = 292;
      const ch = 196;
      const gap = 18;
      const x0 = cx - (cw * 4 + gap * 3) / 2;
      TRACKS.forEach((track, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        add(`track-${i}`, track.name, x0 + col * (cw + gap), 128 + row * (ch + gap), cw, ch,
          { kind: 'track', trackIndex: i });
      });
      add('back', '← BACK', cx - 140, 648, 280, 52, { primary: true });
      break;
    }
    case 'pause':
      add('resume', 'RESUME', cx - 180, 292, 360, 56, { primary: true });
      add('restart', 'RESTART RACE', cx - 180, 360, 360, 56);
      add('quit', 'QUIT TO TITLE', cx - 180, 428, 360, 56);
      break;
    case 'results':
      if (G.cup.active) {
        add('next', G.cup.index >= 7 ? '🏆  FINAL STANDINGS' : 'CUP STANDINGS →', cx - 240, 622, 480, 60, { primary: true });
      } else {
        add('again', 'RACE AGAIN', cx - 350, 622, 330, 60, { primary: true });
        add('select', 'TRACK SELECT', cx + 20, 622, 330, 60);
      }
      break;
    case 'standings':
      add('next-race', `RACE ${G.cup.index + 2}: ${TRACKS[G.cup.index + 1].name.toUpperCase()} →`,
        cx - 280, 600, 560, 62, { primary: true });
      break;
    case 'podium':
      add('again-cup', '🏆  NEW CUP', cx - 350, 640, 330, 58, { primary: true });
      add('title', 'TITLE SCREEN', cx + 20, 640, 330, 58);
      break;
    default:
      break;
  }
}

function setMode(mode) {
  G.mode = mode;
  refreshButtons();
}

function startCountdown() {
  G.countdownT = 3.2;
  G.throttleAt = null;
  G.countStage = -1;
  setMode('countdown');
  showMessage(G.track.name.toUpperCase(), G.track.tagline, 2.6, '#ffffff', 46);
  sfx.ensure();
  sfx.engineStart();
  sfx.startMusic();
}

function startCup() {
  G.cup = { active: true, index: 0, points: new Array(RACER_COUNT).fill(0), scored: false };
  setupRace(0);
  startCountdown();
}

function startSingle(trackIndex) {
  G.cup.active = false;
  setupRace(trackIndex);
  startCountdown();
}

function goTitle() {
  G.cup.active = false;
  setupRace(0);
  fitOverview(40);
  setMode('title');
  sfx.engineStop();
}

function finishRace() {
  updateRankings();
  G.results = G.ranked.map((racer) => ({ racer }));
  if (G.cup.active && !G.cup.scored) {
    G.results.forEach((row, i) => { G.cup.points[row.racer.index] += POINTS_TABLE[i]; });
    G.cup.scored = true;
  }
  setMode('results');
  sfx.engineStop();
  const pos = G.results.findIndex((r) => r.racer.def.player) + 1;
  if (pos <= 3) sfx.fanfare();
  burstConfetti(G.racers[0].x, G.racers[0].y, pos === 1 ? 160 : 70);
}

function handleButton(id) {
  sfx.ensure();
  sfx.click();
  if (id === 'cup' || id === 'again-cup') startCup();
  else if (id === 'single' || id === 'select') { setupRace(G.trackIndex); fitOverview(30); setMode('select'); }
  else if (id === 'howto') setMode('howto');
  else if (id === 'back' || id === 'quit' || id === 'title') goTitle();
  else if (id.startsWith('track-')) startSingle(Number(id.slice(6)));
  else if (id === 'resume') setMode('race');
  else if (id === 'restart') { setupRace(G.trackIndex); startCountdown(); }
  else if (id === 'again') { setupRace(G.trackIndex); startCountdown(); }
  else if (id === 'next') {
    if (G.cup.index >= 7) {
      setMode('podium');
      sfx.fanfare();
      burstConfetti(G.racers[0].x, G.racers[0].y, 200);
    } else setMode('standings');
  } else if (id === 'next-race') {
    G.cup.index++;
    setupRace(G.cup.index);
    startCountdown();
  }
}

// ------------------------------------------------------------ input ------
const keys = new Set();
let clickQueued = false;

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW_W,
    y: (event.clientY - rect.top) / rect.height * VIEW_H,
  };
}

canvas.addEventListener('mousemove', (e) => { G.mouse = canvasPos(e); });
canvas.addEventListener('mousedown', (e) => {
  sfx.ensure();
  G.mouse = canvasPos(e);
  const hit = G.buttons.find((b) => G.mouse.x >= b.x && G.mouse.x <= b.x + b.w
    && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h);
  if (hit) handleButton(hit.id);
  else if (G.mode === 'race') clickQueued = true;
});
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.touches[0];
  canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: t.clientX, clientY: t.clientY }));
}, { passive: false });

addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(code);
  sfx.ensure();
  if (code === 'KeyM') {
    G.muted = !G.muted;
    sfx.setMuted(G.muted);
  }
  if ((code === 'KeyP' || code === 'Escape') && (G.mode === 'race' || G.mode === 'pause')) {
    setMode(G.mode === 'race' ? 'pause' : 'race');
    sfx.click();
  }
  if (code === 'KeyR' && ['race', 'pause', 'results'].includes(G.mode)) {
    setupRace(G.trackIndex);
    startCountdown();
  }
  if (code === 'Enter' || code === 'Space') {
    if (['title', 'howto', 'select', 'results', 'standings', 'podium'].includes(G.mode)) {
      const primary = G.buttons.find((b) => b.primary) || G.buttons[0];
      if (primary && code === 'Enter') handleButton(primary.id);
    }
  }
  if (code === 'Space' && G.mode === 'race') useItem(G.racers[0]);
});
addEventListener('keyup', (e) => keys.delete(e.code));

function playerInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    throttle: (up ? 1 : 0) + (down ? -1 : 0),
    steer: (right ? 1 : 0) + (left ? -1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

// ---------------------------------------------------------- particles ----
function spawn(p) {
  if (G.particles.length > 750) G.particles.splice(0, G.particles.length - 750);
  G.particles.push({ life: p.maxLife, alpha: 1, rot: 0, vx: 0, vy: 0, ...p });
}

function burstConfetti(x, y, count) {
  const cols = ['#ff4757', '#fbc531', '#2ed573', '#1e90ff', '#fd79a8', '#ffa502'];
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const sp = rng.range(60, 420);
    spawn({
      kind: 'confetti', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 160,
      size: rng.range(7, 14), color: cols[i % cols.length],
      maxLife: rng.range(1.2, 2.6), rot: rng() * 6, gravity: 300,
    });
  }
}

function burstSparks(x, y, color, count = 16, speed = 260) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const sp = rng.range(speed * 0.3, speed);
    spawn({
      kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      size: 3, color, maxLife: rng.range(0.25, 0.6),
    });
  }
}

function puff(x, y, color, size = 10, alpha = 0.5, life = 0.7) {
  spawn({
    kind: 'puff', x: x + rng.range(-6, 6), y: y + rng.range(-6, 6),
    vx: rng.range(-24, 24), vy: rng.range(-24, 24),
    size, color, alpha, maxLife: life, grow: true,
  });
}

function updateParticles(dt) {
  for (const p of G.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity) p.vy += p.gravity * dt;
    if (p.kind === 'confetti') { p.vx *= 0.985; p.rot += dt * 7; }
    if (p.kind === 'spark') { p.vx *= 0.9; p.vy *= 0.9; }
  }
  G.particles = G.particles.filter((p) => p.life > 0);
}

// -------------------------------------------------------------- items ----
function spinOut(r, seconds, cause) {
  if (r.starT > 0) return false;
  if (r.shieldT > 0) {
    r.shieldT = 0;
    burstSparks(r.x, r.y, '#a8ecff', 22, 320);
    spawn({ kind: 'ring', x: r.x, y: r.y, size: 26, color: '#a8ecff', maxLife: 0.45 });
    if (r.def.player) { sfx.shieldPop(); showMessage('SHIELD SAVED YOU!', '', 1.4, '#a8ecff', 38); }
    return false;
  }
  r.spinT = Math.max(r.spinT, seconds);
  r.boostT = 0;
  burstSparks(r.x, r.y, '#fbc531', 18, 280);
  if (r.def.player) {
    sfx.spin();
    showMessage(cause === 'soap' ? 'SLIPPED!' : cause === 'rocket' ? 'ROCKETED!' : 'SPUN OUT!',
      '', 1.3, '#ff8fa3', 42);
  }
  return true;
}

function useItem(r) {
  if (!r.item || r.rouletteT > 0 || r.spinT > 0) return;
  const id = r.item;
  r.item = null;
  const behind = { x: r.x - Math.cos(r.angle) * 46, y: r.y - Math.sin(r.angle) * 46 };
  switch (id) {
    case 'chili':
      r.boostT = Math.max(r.boostT, 1.7);
      if (r.def.player) sfx.boost();
      break;
    case 'soap':
      G.hazards.push({ kind: 'soap', ...behind, owner: r.index, armT: 1.1, life: 26, rot: rng() * 3, phase: rng() * 9 });
      if (r.def.player) sfx.slip();
      break;
    case 'taffy':
      G.hazards.push({ kind: 'taffy', ...behind, owner: r.index, armT: 1.1, life: 26, rot: rng() * 3, phase: rng() * 9 });
      if (r.def.player) sfx.slip();
      break;
    case 'bubble':
      r.shieldT = 9;
      if (r.def.player) sfx.shieldUp();
      break;
    case 'magnet':
      r.magnetT = 3.2;
      if (r.def.player) sfx.magnet();
      spawn({ kind: 'ring', x: r.x, y: r.y, size: 30, color: '#ff6b81', maxLife: 0.6 });
      break;
    case 'rocket': {
      // Target: the kart directly ahead in the standings.
      const ahead = G.ranked[r.position - 2] || null;
      G.rockets.push({
        x: r.x + Math.cos(r.angle) * 40, y: r.y + Math.sin(r.angle) * 40,
        angle: r.angle, speed: 560, owner: r.index,
        target: ahead ? ahead.index : -1, life: 7, phase: rng() * 9, idx: r.idx,
      });
      if (r.def.player) sfx.rocketLaunch();
      break;
    }
    case 'sprinkles':
      r.starT = 4.6;
      r.boostT = Math.max(r.boostT, 4.6);
      if (r.def.player) { sfx.boost(); showMessage('STAR SPRINKLES!', 'Invincible!', 1.5, '#fbc531', 42); }
      break;
    case 'coin':
      r.coins = Math.min(20, r.coins + 3);
      r.boostT = Math.max(r.boostT, 0.55);
      if (r.def.player) sfx.coin();
      burstSparks(r.x, r.y, '#f5cd30', 14, 200);
      break;
    default:
      break;
  }
}

function grantItem(r) {
  r.rouletteT = 0.95;
  r.rouletteTickT = 0;
  if (r.def.player) sfx.pickup();
}

// ------------------------------------------------------------ physics ----
const BASE_TOP_SPEED = 442;

function topSpeedFor(r) {
  let top = BASE_TOP_SPEED * (r.def.player ? 1 : r.aiSkill);
  top += Math.min(26, r.coins * 1.7);
  if (!r.def.player) {
    // Gentle rubber-banding keeps the pack — and the item fights — close.
    const diff = G.racers[0].progress - r.progress;
    top *= clamp(1 + diff / 11000, 0.945, 1.055);
  }
  if (r.boostT > 0 || r.starT > 0) top = Math.max(top, 648);
  if (r.offRoad && r.starT <= 0) top = Math.min(top, 218);
  if (r.gluedT > 0) top = Math.min(top, 155);
  return top;
}

function stepRacer(r, input, dt) {
  const fx = Math.cos(r.angle);
  const fy = Math.sin(r.angle);
  let fSpeed = r.vx * fx + r.vy * fy;
  let lSpeed = -r.vx * fy + r.vy * fx;

  r.steerVis = lerp(r.steerVis, input.steer, 1 - Math.exp(-10 * dt));

  if (r.spinT > 0) {
    r.spinT -= dt;
    r.spinAngle += dt * 13;
    fSpeed *= Math.exp(-2.6 * dt);
    lSpeed *= Math.exp(-2.6 * dt);
  } else {
    const top = topSpeedFor(r);
    if (input.throttle > 0) {
      const accel = r.boostT > 0 || r.starT > 0 ? 520 : 345;
      fSpeed += accel * input.throttle * dt * clamp(1.15 - fSpeed / (top * 1.25), 0.12, 1);
    } else if (input.throttle < 0) {
      fSpeed += (fSpeed > 30 ? -560 : -240) * dt;
    }
    // Drag toward the cap (off-road and glue bite here).
    if (fSpeed > top) fSpeed = Math.max(top, fSpeed - 620 * dt);
    fSpeed -= fSpeed * 0.16 * dt;
    fSpeed = clamp(fSpeed, -150, 700);

    // Steering authority grows with speed, fades at a standstill.
    const authority = clamp(Math.abs(fSpeed) / 190, 0, 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.1 && fSpeed > 235;
    r.drifting = wantDrift;
    const steerRate = 2.5 * authority * (wantDrift ? 1.6 : 1);
    r.angle += input.steer * steerRate * dt * Math.sign(fSpeed || 1);

    // Drift charge -> mini-boost on release.
    if (wantDrift) {
      r.driftCharge = Math.min(1.25, r.driftCharge + dt / 1.05);
      const rearX = r.x - fx * 22;
      const rearY = r.y - fy * 22;
      if (rng.chance(0.75)) puff(rearX, rearY, 'rgba(255,255,255,0.9)', 11, 0.4, 0.55);
      if (r.driftCharge > 0.45 && rng.chance(0.6)) {
        burstSparks(rearX, rearY, r.driftCharge >= 1 ? '#ff6b35' : '#54c8ff', 2, 170);
      }
    } else if (r.wasDrifting) {
      if (r.driftCharge >= 0.45) {
        r.boostT = Math.max(r.boostT, 0.5 + r.driftCharge * 0.55);
        if (r.def.player) sfx.boost();
      }
      r.driftCharge = 0;
    }
    r.wasDrifting = wantDrift;

    // Lateral grip: low while drifting, so the kart slides.
    const grip = wantDrift ? 2.1 : 8.5;
    lSpeed *= Math.exp(-grip * dt);
  }

  const nfx = Math.cos(r.angle);
  const nfy = Math.sin(r.angle);
  r.vx = nfx * fSpeed - nfy * lSpeed;
  r.vy = nfy * fSpeed + nfx * lSpeed;
  r.x += r.vx * dt;
  r.y += r.vy * dt;
  r.speed = fSpeed;

  // Exhaust puffs at full chat.
  r.exhaustT -= dt;
  if (Math.abs(fSpeed) > 160 && r.exhaustT <= 0) {
    r.exhaustT = 0.09;
    puff(r.x - nfx * 28, r.y - nfy * 28,
      r.boostT > 0 ? 'rgba(255,170,80,0.95)' : 'rgba(230,230,240,0.9)', 7, 0.32, 0.45);
  }
  if (r.starT > 0 && rng.chance(0.7)) {
    spawn({
      kind: 'spark', x: r.x + rng.range(-18, 18), y: r.y + rng.range(-18, 18),
      vx: -r.vx * 0.25, vy: -r.vy * 0.25, size: 3,
      color: ['#ff4757', '#fbc531', '#2ed573', '#1e90ff'][rng.int(0, 3)], maxLife: 0.4,
    });
  }

  // Track-relative state: progress, lap, off-road.
  const near = nearestOnTrack(G.built, r.x, r.y, r.idx, 110);
  r.idx = near.index;
  r.lateral = near.lateral;
  r.offRoad = !near.onRoad;
  r.distAlong = near.dist;
  const prevLap = r.lap;
  r.progress = unwrapProgress(r.progress, near.dist, G.built.length);
  r.lap = lapFromProgress(r.progress, G.built.length);
  if (r.lap > prevLap && !r.finished) {
    const lapTime = G.raceTime - r.lapStart;
    r.lastLap = lapTime;
    if (!r.bestLap || lapTime < r.bestLap) r.bestLap = lapTime;
    r.lapStart = G.raceTime;
    if (r.def.player) {
      if (r.lap === LAPS) {
        showMessage('FINAL LAP!', 'One more lap — bring it home!', 2.4, '#ff8fa3');
        sfx.lapJingle(true);
      } else {
        showMessage(`LAP ${r.lap}/${LAPS}`, `Lap time ${formatTime(lapTime)}`, 2.0);
        sfx.lapJingle(false);
      }
    }
  }
  if (!r.finished && isFinished(r.progress, G.built.length)) {
    r.finished = true;
    r.finishTime = G.raceTime;
    if (r.def.player) {
      updateRankings();
      showMessage('FINISH!', `${ordinal(r.position)} of ${RACER_COUNT}`, 3, '#ffe9a8', 64);
      sfx.fanfare();
      burstConfetti(r.x, r.y, 130);
      G.finishTimer = 2.4;
    }
  }
}

// ----------------------------------------------------------------- AI ----
function aiInput(r, dt) {
  if (r.spinT > 0) return { throttle: 0, steer: 0, drift: false };
  const lookahead = 130 + Math.abs(r.speed) * 0.62;
  // Lane wandering + hazard dodging + overtaking nudges.
  r.aiLaneT -= dt;
  if (r.aiLaneT <= 0) {
    r.aiLaneT = rng.range(1.6, 4.2);
    r.aiLane = rng.range(-42, 42);
  }
  let lane = r.aiLane;
  for (const hz of G.hazards) {
    const dx = hz.x - r.x;
    const dy = hz.y - r.y;
    const ahead = dx * Math.cos(r.angle) + dy * Math.sin(r.angle);
    if (ahead > 30 && ahead < 210 && Math.hypot(dx, dy) < 220) {
      lane = clamp(lane + (hz.x > r.x ? -46 : 46), -52, 52);
    }
  }
  for (const other of G.racers) {
    if (other === r) continue;
    const dx = other.x - r.x;
    const dy = other.y - r.y;
    const ahead = dx * Math.cos(r.angle) + dy * Math.sin(r.angle);
    if (ahead > 24 && ahead < 95 && Math.abs(-dx * Math.sin(r.angle) + dy * Math.cos(r.angle)) < 34) {
      lane = clamp(lane + (r.lateral >= other.lateral ? 38 : -38), -54, 54);
    }
  }
  const target = pointAt(G.built, r.distAlong + lookahead, lane);
  const desired = Math.atan2(target.y - r.y, target.x - r.x);
  const diff = angleWrap(desired - r.angle);
  const steer = clamp(diff * 2.4, -1, 1);
  // Brake for curvature ahead, braver drivers brake later.
  const far = pointAt(G.built, r.distAlong + lookahead + 190, 0);
  const curve = Math.max(target.curve, far.curve);
  const cornerSpeed = BASE_TOP_SPEED * clamp(1.22 - curve * (1.25 - r.def.brave * 0.55), 0.42, 1.05);
  let throttle = 1;
  if (r.speed > cornerSpeed + 26) throttle = -0.55;
  else if (r.speed > cornerSpeed) throttle = 0.15;
  if (Math.abs(diff) > 1.15 && r.speed < 90) throttle = 1; // recover from a spin
  const drift = curve > 0.62 && r.speed > 300 && Math.abs(steer) > 0.55 && rng.chance(0.8);
  return { throttle, steer, drift };
}

function aiItemLogic(r, dt) {
  if (!r.item || r.rouletteT > 0 || r.spinT > 0) return;
  r.aiItemT -= dt;
  if (r.aiItemT > 0) return;
  const ahead = G.ranked[r.position - 2];
  const behind = G.ranked[r.position];
  let use = false;
  switch (r.item) {
    case 'rocket':
      use = !!ahead && ahead.progress - r.progress < 850;
      break;
    case 'soap':
    case 'taffy':
      use = (!!behind && r.progress - behind.progress < 420) || rng.chance(0.3);
      break;
    case 'chili':
    case 'sprinkles':
      use = Math.abs(r.lateral) < 60;
      break;
    default:
      use = true;
  }
  if (use) useItem(r);
  else r.aiItemT = 0.7;
}

// ------------------------------------------------------- interactions ----
function updatePickups(dt) {
  for (const box of G.boxes) {
    if (!box.active) {
      box.respawnT -= dt;
      if (box.respawnT <= 0) box.active = true;
      continue;
    }
    for (const r of G.racers) {
      if (r.item || r.rouletteT > 0 || r.finished) continue;
      if (Math.hypot(r.x - box.x, r.y - box.y) < 40) {
        box.active = false;
        box.respawnT = 6;
        grantItem(r);
        burstSparks(box.x, box.y, '#ffd32a', 14, 220);
        break;
      }
    }
  }
  for (const coin of G.coins) {
    if (!coin.active) {
      coin.respawnT -= dt;
      if (coin.respawnT <= 0) { coin.active = true; coin.x = coin.homeX; coin.y = coin.homeY; }
      continue;
    }
    if (coin.homeX === undefined) { coin.homeX = coin.x; coin.homeY = coin.y; }
    // Coin magnet pull.
    for (const r of G.racers) {
      if (r.magnetT <= 0) continue;
      const dx = r.x - coin.x;
      const dy = r.y - coin.y;
      const d = Math.hypot(dx, dy);
      if (d < 210 && d > 1) {
        coin.x += (dx / d) * 560 * dt;
        coin.y += (dy / d) * 560 * dt;
      }
    }
    for (const r of G.racers) {
      if (Math.hypot(r.x - coin.x, r.y - coin.y) < 34) {
        coin.active = false;
        coin.respawnT = 11;
        r.coins = Math.min(20, r.coins + 1);
        if (r.def.player) sfx.coin();
        burstSparks(coin.x, coin.y, '#f5cd30', 7, 150);
        break;
      }
    }
  }
  for (const pad of G.pads) {
    for (const r of G.racers) {
      if (Math.hypot(r.x - pad.x, r.y - pad.y) < 46) {
        const align = Math.cos(r.angle) * pad.tx + Math.sin(r.angle) * pad.ty;
        if (align > 0.35 && r.boostT < 0.65) {
          r.boostT = 0.85;
          if (r.def.player) sfx.boost();
          burstSparks(pad.x, pad.y, '#54c8ff', 10, 200);
        }
      }
    }
  }
}

function updateHazards(dt) {
  for (const hz of G.hazards) {
    hz.life -= dt;
    hz.armT -= dt;
    for (const r of G.racers) {
      if (hz.armT > 0 && r.index === hz.owner) continue;
      if (r.spinT > 0 || r.starT > 0) continue;
      if (Math.hypot(r.x - hz.x, r.y - hz.y) < 38) {
        if (hz.kind === 'soap') {
          if (spinOut(r, 1.5, 'soap')) hz.life = 0;
          else hz.life = 0;
        } else if (r.shieldT > 0) {
          spinOut(r, 0, 'taffy');
          hz.life = 0;
        } else {
          r.gluedT = 1.7;
          hz.life = 0;
          burstSparks(r.x, r.y, '#fd79a8', 14, 190);
          if (r.def.player) { sfx.slip(); showMessage('TAFFY TRAP!', 'So sticky…', 1.3, '#fd79a8', 40); }
        }
        break;
      }
    }
  }
  G.hazards = G.hazards.filter((h) => h.life > 0);
}

function updateRockets(dt) {
  for (const rocket of G.rockets) {
    rocket.life -= dt;
    const target = rocket.target >= 0 ? G.racers[rocket.target] : null;
    if (target && !target.finished) {
      const desired = Math.atan2(target.y - rocket.y, target.x - rocket.x);
      const diff = angleWrap(desired - rocket.angle);
      rocket.angle += clamp(diff, -3.4 * dt, 3.4 * dt);
    } else {
      // No lock: follow the road so it still menaces the pack.
      const near = nearestOnTrack(G.built, rocket.x, rocket.y, rocket.idx, 110);
      rocket.idx = near.index;
      const aheadPt = pointAt(G.built, near.dist + 220, 0);
      const desired = Math.atan2(aheadPt.y - rocket.y, aheadPt.x - rocket.x);
      rocket.angle += clamp(angleWrap(desired - rocket.angle), -2.6 * dt, 2.6 * dt);
    }
    rocket.speed = Math.min(760, rocket.speed + 420 * dt);
    rocket.x += Math.cos(rocket.angle) * rocket.speed * dt;
    rocket.y += Math.sin(rocket.angle) * rocket.speed * dt;
    if (rng.chance(0.85)) puff(rocket.x, rocket.y, 'rgba(190,240,255,0.95)', 8, 0.5, 0.5);
    for (const r of G.racers) {
      if (r.index === rocket.owner) continue;
      if (Math.hypot(r.x - rocket.x, r.y - rocket.y) < 40) {
        rocket.life = 0;
        burstSparks(rocket.x, rocket.y, '#ffa502', 30, 380);
        spawn({ kind: 'ring', x: rocket.x, y: rocket.y, size: 30, color: '#ffa502', maxLife: 0.5 });
        if (r.def.player || rocket.owner === 0) sfx.explosion();
        spinOut(r, 1.7, 'rocket');
        break;
      }
    }
  }
  G.rockets = G.rockets.filter((r) => r.life > 0);
}

function updateCollisions() {
  for (let i = 0; i < G.racers.length; i++) {
    for (let j = i + 1; j < G.racers.length; j++) {
      const a = G.racers[i];
      const b = G.racers[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d === 0 || d >= 46) continue;
      const nx = dx / d;
      const ny = dy / d;
      const push = (46 - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.72;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
        if ((a.def.player || b.def.player) && Math.abs(rel) > 90 && G.racers[0].bumpCd <= 0) {
          sfx.bump();
          G.racers[0].bumpCd = 0.35;
        }
        burstSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffeaa7', 5, 160);
      }
      // Star power bulldozes.
      if (a.starT > 0 && b.starT <= 0) spinOut(b, 1.4, 'star');
      if (b.starT > 0 && a.starT <= 0) spinOut(a, 1.4, 'star');
    }
  }
}

function updateTimers(r, dt) {
  r.boostT = Math.max(0, r.boostT - dt);
  r.shieldT = Math.max(0, r.shieldT - dt);
  r.starT = Math.max(0, r.starT - dt);
  r.gluedT = Math.max(0, r.gluedT - dt);
  r.magnetT = Math.max(0, r.magnetT - dt);
  r.bumpCd = Math.max(0, r.bumpCd - dt);
  if (r.rouletteT > 0) {
    r.rouletteT -= dt;
    r.rouletteTickT -= dt;
    if (r.rouletteTickT <= 0) {
      r.rouletteTickT = 0.07;
      r.rouletteIcon = ITEMS[rng.int(0, ITEMS.length - 1)].id;
      if (r.def.player) sfx.rouletteTick();
    }
    if (r.rouletteT <= 0) {
      r.item = pickItem(rng, r.position);
      r.aiItemT = rng.range(0.7, 3.2) / Math.max(0.25, r.def.aggro);
      if (r.def.player) sfx.pickup();
    }
  }
  // Magnet also tugs the kart ahead, slowing it a touch.
  if (r.magnetT > 0) {
    const ahead = G.ranked[r.position - 2];
    if (ahead && ahead.progress - r.progress < 300) {
      ahead.vx *= 1 - 0.55 * dt;
      ahead.vy *= 1 - 0.55 * dt;
      if (rng.chance(0.5)) {
        spawn({
          kind: 'spark', x: (r.x + ahead.x) / 2, y: (r.y + ahead.y) / 2,
          vx: rng.range(-40, 40), vy: rng.range(-40, 40), size: 3,
          color: '#ff6b81', maxLife: 0.3,
        });
      }
    }
  }
}

// ------------------------------------------------------------- update ----
function updateCountdown(dt) {
  const input = playerInput();
  if (input.throttle > 0 && G.throttleAt === null) G.throttleAt = G.countdownT;
  if (input.throttle <= 0 && G.countdownT > 0.35) G.throttleAt = null;
  G.countdownT -= dt;
  const stage = G.countdownT > 2.2 ? 0 : G.countdownT > 1.2 ? 1 : G.countdownT > 0.2 ? 2 : 3;
  if (stage !== G.countStage) {
    G.countStage = stage;
    sfx.countBeep(stage === 3);
  }
  // Revving exhaust while waiting.
  for (const r of G.racers) {
    if (rng.chance(0.4)) {
      puff(r.x - Math.cos(r.angle) * 28, r.y - Math.sin(r.angle) * 28,
        'rgba(230,230,240,0.9)', 8, 0.35, 0.5);
    }
  }
  updateCamera(dt, true);
  if (G.countdownT <= 0) {
    setMode('race');
    G.raceTime = 0;
    for (const r of G.racers) r.lapStart = 0;
    // Rocket start / false start judgement.
    if (G.throttleAt !== null && G.throttleAt <= 0.38) {
      G.racers[0].boostT = 1.25;
      showMessage('ROCKET START!', '', 1.6, '#2ed573', 48);
      sfx.boost();
    } else if (G.throttleAt !== null && G.throttleAt > 0.9) {
      G.racers[0].spinT = 1.1;
      showMessage('FALSE START!', 'Too eager — wait for green!', 1.8, '#ff8fa3', 46);
      sfx.spin();
    } else {
      showMessage('GO!', '', 1.0, '#2ed573', 64);
    }
  }
}

function updateRace(dt) {
  G.raceTime += dt;
  if (clickQueued) {
    clickQueued = false;
    useItem(G.racers[0]);
  }
  const subSteps = 2;
  const sdt = dt / subSteps;
  for (let s = 0; s < subSteps; s++) {
    for (const r of G.racers) {
      let input;
      if (r.def.player && !r.finished) input = playerInput();
      else if (r.launchDelay > 0 && G.raceTime < r.launchDelay && !r.def.player) {
        input = { throttle: 0, steer: 0, drift: false };
      } else input = aiInput(r, sdt);
      if (r.finished && r.def.player) input = aiInput(r, sdt);
      stepRacer(r, input, sdt);
    }
    updateCollisions();
  }
  for (const r of G.racers) {
    updateTimers(r, dt);
    if (!r.def.player) aiItemLogic(r, dt);
  }
  updatePickups(dt);
  updateHazards(dt);
  updateRockets(dt);
  updateRankings();

  // Wrong-way detection for the player.
  const p = G.racers[0];
  const sample = G.built.samples[p.idx];
  const headingDot = Math.cos(p.angle) * sample.tx + Math.sin(p.angle) * sample.ty;
  G.wrongWay = !p.finished && p.speed > 70 && headingDot < -0.45;

  if (G.finishTimer > 0) {
    G.finishTimer -= dt;
    if (G.finishTimer <= 0) finishRace();
  }
  if (G.raceTime > 420 && G.mode === 'race') finishRace(); // hard cap
  updateCamera(dt, false);
  sfx.engineUpdate(clamp(p.speed / 640, -0.2, 1), true);
}

function updateCamera(dt, gentle) {
  const p = G.racers[0];
  const lookX = p.x + p.vx * 0.32;
  const lookY = p.y + p.vy * 0.32;
  const k = gentle ? 1 - Math.exp(-3 * dt) : 1 - Math.exp(-5.2 * dt);
  G.cam.x = lerp(G.cam.x, lookX, k);
  G.cam.y = lerp(G.cam.y, lookY, k);
  const targetZoom = p.boostT > 0 || p.starT > 0 ? 0.8 : 0.92;
  G.cam.zoom = lerp(G.cam.zoom, targetZoom, 1 - Math.exp(-2.4 * dt));
}

// -------------------------------------------------------- staged shots ---
// Deterministic paused scenes for screenshots: real game state, arranged.
// They double as a visual QA harness for every headline number.
function placeAt(r, progress, lateral, speed = 0) {
  const p = pointAt(G.built, progress, lateral);
  r.x = p.x;
  r.y = p.y;
  r.angle = p.angle;
  r.vx = p.tx * speed;
  r.vy = p.ty * speed;
  r.speed = speed;
  r.progress = progress;
  r.distAlong = ((progress % G.built.length) + G.built.length) % G.built.length;
  r.lateral = lateral;
  r.idx = p.index;
  r.lap = lapFromProgress(progress, G.built.length);
  r.offRoad = Math.abs(lateral) > G.built.roadHalf;
}

function stageShot(name) {
  G.shotPaused = true;
  if (name === 'cover') {
    G.cup.active = true;
    G.cup.index = 0;
    setupRace(0);
    G.raceTime = 0;
    fitOverview(150);
    setMode('race');
    showMessage('', '', 0);
  } else if (name === 'race') {
    G.cup.active = true;
    G.cup.index = 1;
    setupRace(1);
    const L = G.built.length;
    const base = L + L * 0.4;
    const offsets = [0, 130, 84, -70, 210, -150, 300, -240, 390, -330, 480, -430];
    const lanes = [-16, 30, -42, 18, -8, 44, -30, 8, 36, -46, 14, -20];
    G.racers.forEach((r, i) => placeAt(r, base + offsets[i], lanes[i], 400));
    const p = G.racers[0];
    p.coins = 7;
    p.item = 'chili';
    p.bestLap = 48.214;
    p.driftCharge = 0.72;
    p.drifting = true;
    G.racers[1].boostT = 1;
    G.racers[2].shieldT = 5;
    G.racers[4].item = 'rocket';
    G.raceTime = 74.318;
    updateRankings();
    G.cam.x = p.x + p.vx * 0.3;
    G.cam.y = p.y + p.vy * 0.3;
    G.cam.zoom = 0.9;
    setMode('race');
    showMessage('LAP 2/3', '', 999, '#ffe9a8', 46);
  } else if (name === 'items') {
    G.cup.active = false;
    setupRace(2);
    const L = G.built.length;
    const base = L * 2 + L * 0.585;
    const offsets = [0, 150, 90, -95, 260, -190, 370, -290, 480, -400, 590, -520];
    const lanes = [0, -34, 38, -14, 22, -44, 8, 42, -26, 16, -38, 30];
    G.racers.forEach((r, i) => placeAt(r, base + offsets[i], lanes[i], 420));
    const p = G.racers[0];
    p.coins = 11;
    p.rouletteT = 999;
    p.rouletteIcon = 'rocket';
    p.bestLap = 51.077;
    G.racers[1].shieldT = 6;
    G.racers[2].boostT = 1.2;
    G.racers[2].item = 'chili';
    G.racers[3].starT = 3;
    G.racers[3].boostT = 3;
    G.racers[4].item = 'soap';
    // Soap + taffy hazards and a soda rocket mid-flight.
    const soapAt = pointAt(G.built, base - 88, 30);
    G.hazards.push({ kind: 'soap', x: soapAt.x, y: soapAt.y, owner: 4, armT: 0, life: 99, rot: 0.6, phase: 2 });
    const taffyAt = pointAt(G.built, base + 185, -24);
    G.hazards.push({ kind: 'taffy', x: taffyAt.x, y: taffyAt.y, owner: 2, armT: 0, life: 99, rot: 1.2, phase: 4 });
    const rocketAt = pointAt(G.built, base + 58, -34);
    G.rockets.push({
      x: rocketAt.x, y: rocketAt.y, angle: rocketAt.angle, speed: 700,
      owner: 0, target: 2, life: 99, phase: 1, idx: rocketAt.index,
    });
    G.raceTime = 128.442;
    updateRankings();
    G.cam.x = p.x + p.vx * 0.34;
    G.cam.y = p.y + p.vy * 0.34 - 150;
    G.cam.zoom = 0.9;
    setMode('race');
    showMessage('ITEM CHAOS!', 'Rockets, bubbles, soap and star sprinkles', 999, '#fd79a8', 48);
  } else if (name === 'finish') {
    G.cup.active = true;
    G.cup.index = 7;
    setupRace(7);
    const L = G.built.length;
    const offsets = [64, -260, -410, -560, -730, -900, -1080, -1270, -1470, -1680, -1900, -2150];
    const lanes = [0, -30, 32, -14, 40, -42, 12, -24, 36, -8, 26, -36];
    G.racers.forEach((r, i) => {
      placeAt(r, L * LAPS + offsets[i], lanes[i], 430);
      r.lap = LAPS;
      if (i === 0) {
        r.finished = true;
        r.finishTime = 146.823;
        r.bestLap = 47.512;
        r.coins = 14;
        r.boostT = 1;
      }
    });
    G.raceTime = 146.823;
    updateRankings();
    G.results = G.ranked.map((racer) => ({ racer }));
    const p = G.racers[0];
    burstConfetti(p.x, p.y, 150);
    G.cam.x = p.x + 60;
    G.cam.y = p.y;
    G.cam.zoom = 0.88;
    setMode('race');
    showMessage('', '', 0);
  }
  refreshButtons();
}

// --------------------------------------------------------------- loop ----
let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  dt = clamp(dt, 0, 1 / 20);
  G.time += dt;

  if (G.shotPaused) {
    // Staged scenes: particles and roulette icons animate, physics rests.
    updateParticles(dt);
    const p = G.racers[0];
    if (p.rouletteT > 0) {
      p.rouletteTickT -= dt;
      if (p.rouletteTickT <= 0) {
        p.rouletteTickT = 0.09;
        p.rouletteIcon = ITEMS[Math.floor(G.time * 11) % ITEMS.length].id;
      }
    }
    if (G.shot === 'finish' && rng.chance(0.12)) {
      burstConfetti(p.x + rng.range(-260, 260), p.y + rng.range(-180, 60), 6);
    }
  } else if (G.mode === 'countdown') {
    updateCountdown(dt);
    updateParticles(dt);
  } else if (G.mode === 'race') {
    updateRace(dt);
    updateParticles(dt);
  } else if (['results', 'podium', 'standings'].includes(G.mode)) {
    updateParticles(dt);
    // Slow celebratory orbit around the player kart.
    const p = G.racers[0];
    G.cam.x = lerp(G.cam.x, p.x + Math.cos(G.time * 0.25) * 130, 1 - Math.exp(-1.6 * dt));
    G.cam.y = lerp(G.cam.y, p.y + Math.sin(G.time * 0.25) * 90, 1 - Math.exp(-1.6 * dt));
    G.cam.zoom = lerp(G.cam.zoom, 0.72, 1 - Math.exp(-1.6 * dt));
  } else {
    updateParticles(dt);
    if (G.mode === 'title' || G.mode === 'select' || G.mode === 'howto') {
      // Gentle breathing zoom over the whole circuit.
      const base = G.mode === 'title' ? 40 : 30;
      fitOverview(base + Math.sin(G.time * 0.35) * 14);
    }
  }
  draw(ctx, G);
}

// ---------------------------------------------------------------- init ---
setupRace(0);
fitOverview(40);
setMode('title');
if (shot && ['cover', 'race', 'items', 'finish'].includes(shot)) stageShot(shot);
requestAnimationFrame(frame);

// Debug/testing hook: lets the headless playtest read real game state.
window.__game = G;
G.debug = {
  startCup, startSingle, useItem: () => useItem(G.racers[0]),
  state: () => ({
    mode: G.mode,
    track: G.track.name,
    raceTime: G.raceTime,
    player: {
      lap: G.racers[0].lap,
      position: G.racers[0].position,
      progress: G.racers[0].progress,
      speed: G.racers[0].speed,
      item: G.racers[0].item,
      coins: G.racers[0].coins,
      finished: G.racers[0].finished,
    },
    racers: G.racers.length,
    boxes: G.boxes.length,
    headline: HEADLINE,
    boxesPerTrack: BOXES_PER_TRACK,
  }),
};
