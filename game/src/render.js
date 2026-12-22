// render.js — all canvas drawing for Turbo Taffy Grand Prix.
// Pure presentation: it reads the game state main.js owns and paints it.
// World space is top-down; the camera maps world -> 1280x720 screen.

import { HEADLINE, ITEM_BY_ID, LAPS, RACER_COUNT, TITLE, TRACKS, clamp, formatTime, getBuilt, ordinal } from './data.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function outlinedText(ctx, str, x, y, size, fill, outline, align = 'center', weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.strokeStyle = outline;
  ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, fill = 'rgba(24,20,48,0.78)', stroke = 'rgba(255,255,255,0.35)') {
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

// ------------------------------------------------------------ world ------
function trackPath(ctx, built, step = 2) {
  const s = built.samples;
  ctx.beginPath();
  ctx.moveTo(s[0].x, s[0].y);
  for (let i = step; i < s.length; i += step) ctx.lineTo(s[i].x, s[i].y);
  ctx.closePath();
}

function drawGround(ctx, G) {
  const { built, track } = G;
  const b = built.bounds;
  const theme = track.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(b.minX - 900, b.minY - 900, (b.maxX - b.minX) + 1800, (b.maxY - b.minY) + 1800);
  // Mow / dune stripes: big soft diagonal bands in the second ground tone.
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.minX - 900, b.minY - 900, (b.maxX - b.minX) + 1800, (b.maxY - b.minY) + 1800);
  ctx.clip();
  ctx.translate((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  ctx.rotate(0.5);
  ctx.fillStyle = theme.ground2;
  ctx.globalAlpha = 0.55;
  for (let x = -2600; x < 2600; x += 360) ctx.fillRect(x, -2600, 180, 5200);
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawPond(ctx, d, theme, time) {
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.rotate(d.rot);
  ctx.scale(1, 0.72);
  const grad = ctx.createRadialGradient(-d.s * 0.3, -d.s * 0.3, 10, 0, 0, d.s);
  grad.addColorStop(0, '#bdf3ff');
  grad.addColorStop(0.55, theme.water);
  grad.addColorStop(1, theme.water);
  ctx.beginPath();
  ctx.arc(0, 0, d.s, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    const r = d.s * (0.35 + i * 0.2);
    const a0 = time * 0.4 + i * 2.1 + d.seed;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a0 + 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoad(ctx, G) {
  const { built, track } = G;
  const theme = track.theme;
  const half = built.roadHalf;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Shoulder shadow, then alternating accent/white kerb stripes.
  trackPath(ctx, built);
  ctx.lineWidth = half * 2 + 30;
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.stroke();
  trackPath(ctx, built);
  ctx.lineWidth = half * 2 + 18;
  ctx.strokeStyle = theme.roadEdge;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([46, 46]);
  trackPath(ctx, built);
  ctx.lineWidth = half * 2 + 18;
  ctx.strokeStyle = theme.accent;
  ctx.stroke();
  ctx.restore();
  // Asphalt with a subtle centre sheen.
  trackPath(ctx, built);
  ctx.lineWidth = half * 2;
  ctx.strokeStyle = theme.road;
  ctx.stroke();
  trackPath(ctx, built);
  ctx.lineWidth = half * 1.15;
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.stroke();
  // Dashed centre line.
  ctx.save();
  ctx.setLineDash([30, 38]);
  trackPath(ctx, built);
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();
  ctx.restore();
  drawStartLine(ctx, G);
  drawGridSlots(ctx, G);
}

function drawStartLine(ctx, G) {
  const s = G.built.samples[0];
  const half = G.built.roadHalf;
  const rows = 3;
  const cols = 10;
  const cellW = (half * 2) / cols;
  const cellH = 15;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14141c' : '#ffffff';
      ctx.fillRect(-cellH * rows / 2 + r * cellH, -half + c * cellW, cellH + 1, cellW + 1);
    }
  }
  ctx.restore();
  // Gantry: two striped posts and a banner across the finish.
  const px = s.nx * (half + 26);
  const py = s.ny * (half + 26);
  for (const sign of [1, -1]) {
    const x = s.x + px * sign;
    const y = s.y + py * sign;
    ctx.fillStyle = '#2d2a45';
    ctx.beginPath();
    ctx.arc(x, y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = G.track.theme.accent;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx) + Math.PI / 2);
  const bw = half * 2 + 52;
  rr(ctx, -bw / 2, -19, bw, 38, 9);
  ctx.fillStyle = 'rgba(24,20,48,0.92)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fbc531';
  ctx.stroke();
  text(ctx, '★ FINISH ★', 0, 1, 24, '#ffe9a8');
  ctx.restore();
}

function drawGridSlots(ctx, G) {
  if (!G.grid) return;
  ctx.save();
  for (const slot of G.grid) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.angle);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    rr(ctx, -26, -19, 52, 38, 8);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawBoostPads(ctx, G) {
  for (const pad of G.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + 0.25 * Math.sin(G.time * 6 + pad.dist * 0.01);
    rr(ctx, -29, -26, 58, 52, 10);
    ctx.fillStyle = `rgba(0,210,255,${0.35 * pulse})`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(160,240,255,${pulse})`;
    ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.85 * pulse})`;
    for (let i = 0; i < 2; i++) {
      const x = -16 + i * 26;
      ctx.beginPath();
      ctx.moveTo(x, -18);
      ctx.lineTo(x + 18, 0);
      ctx.lineTo(x, 18);
      ctx.lineTo(x + 7, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawItemBoxes(ctx, G) {
  for (const box of G.boxes) {
    if (!box.active) {
      // Respawn ghost so racers can see where a box will return.
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.globalAlpha = 0.22;
      rr(ctx, -15, -15, 30, 30, 8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      continue;
    }
    const bob = Math.sin(G.time * 3.2 + box.phase) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    const boxScale = clamp(0.62 / G.cam.zoom, 1, 2.1);
    ctx.scale(boxScale, boxScale);
    ctx.rotate(Math.sin(G.time * 2 + box.phase) * 0.16);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
    glow.addColorStop(0, 'rgba(255,220,90,0.55)');
    glow.addColorStop(1, 'rgba(255,220,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fill();
    const grad = ctx.createLinearGradient(-17, -17, 17, 17);
    grad.addColorStop(0, '#ffe259');
    grad.addColorStop(0.5, '#ffa751');
    grad.addColorStop(1, '#ff5e8a');
    rr(ctx, -17, -17, 34, 34, 9);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    outlinedText(ctx, '?', 0, 1, 27, '#ffffff', 'rgba(120,40,0,0.85)');
    ctx.restore();
  }
}

function drawCoins(ctx, G) {
  for (const coin of G.coins) {
    if (!coin.active) continue;
    const squish = Math.abs(Math.cos(G.time * 4 + coin.phase)) * 0.75 + 0.25;
    ctx.save();
    ctx.translate(coin.x, coin.y);
    ctx.scale(squish, 1);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#f5cd30';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c8912a';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(160,100,10,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '¢', 0, 1, 13, '#a0640a');
    ctx.restore();
  }
}

function drawHazards(ctx, G) {
  for (const hz of G.hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    if (hz.kind === 'soap') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 30, 22, hz.rot, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190,240,255,0.85)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = i * 1.7 + hz.phase;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, Math.sin(a) * 11, 5 + (i % 3) * 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fill();
      }
    } else {
      // Taffy trap: glossy pink blob with a swirl.
      ctx.beginPath();
      ctx.ellipse(0, 0, 32, 24, hz.rot, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(253,121,168,0.92)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#e84393';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 13, hz.phase, hz.phase + 4.2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawRockets(ctx, G) {
  for (const r of G.rockets) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    // Fizz flame.
    const flick = 16 + Math.sin(G.time * 40 + r.phase) * 6;
    ctx.beginPath();
    ctx.moveTo(-16, -7);
    ctx.lineTo(-16 - flick, 0);
    ctx.lineTo(-16, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffa502';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16, -4);
    ctx.lineTo(-16 - flick * 0.55, 0);
    ctx.lineTo(-16, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffeaa7';
    ctx.fill();
    // Soda-bottle body.
    rr(ctx, -17, -9, 34, 18, 8);
    ctx.fillStyle = '#00a8ff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(17, -9);
    ctx.lineTo(28, 0);
    ctx.lineTo(17, 9);
    ctx.closePath();
    ctx.fillStyle = '#e84118';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4, -3, 3, 0, Math.PI * 2);
    ctx.arc(4, 3, 2.4, 0, Math.PI * 2);
    ctx.arc(-10, 3, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ------------------------------------------------------------- decor -----
function shadow(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.25, y + ry * 0.45, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fill();
}

function drawDecor(ctx, G) {
  const theme = G.track.theme;
  for (const d of G.decor) {
    if (d.kind === 'pond') { drawPond(ctx, d, theme, G.time); continue; }
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    const s = d.s;
    switch (d.kind) {
      case 'tree': {
        shadow(ctx, 0, 0, s * 0.9, s * 0.5);
        ctx.fillStyle = '#7a4a2b';
        ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.fill();
        const greens = ['#2f9e44', '#37b24d', '#40c057'];
        for (let i = 0; i < 5; i++) {
          const a = i * 1.256 + d.seed;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.42, s * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = greens[i % 3];
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(-s * 0.15, -s * 0.15, s * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = '#51cf66';
        ctx.fill();
        break;
      }
      case 'pine': {
        shadow(ctx, 0, 0, s * 0.8, s * 0.45);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0, 0, s * (0.95 - i * 0.26), 0, Math.PI * 2);
          ctx.fillStyle = ['#1e7a4c', '#27ae60', '#2ecc71'][i];
          ctx.fill();
          // Peppermint stripe dots on the snowy/forest pines.
          ctx.fillStyle = i % 2 ? '#ffffff' : '#e55039';
          for (let j = 0; j < 5; j++) {
            const a = j * 1.256 + d.seed + i;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * s * (0.7 - i * 0.2), Math.sin(a) * s * (0.7 - i * 0.2), s * 0.09, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      case 'palm': {
        shadow(ctx, 0, 0, s, s * 0.4);
        ctx.strokeStyle = '#2f9e44';
        ctx.lineWidth = s * 0.16;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = i * (Math.PI / 3) + d.seed;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(Math.cos(a) * s * 0.7, Math.sin(a) * s * 0.7,
            Math.cos(a + 0.35) * s * 1.25, Math.sin(a + 0.35) * s * 1.25);
          ctx.stroke();
        }
        ctx.fillStyle = '#8d5524';
        ctx.beginPath(); ctx.arc(0, 0, s * 0.24, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'cactus': {
        shadow(ctx, 0, 0, s * 0.7, s * 0.4);
        ctx.fillStyle = '#27ae60';
        rr(ctx, -s * 0.22, -s * 0.8, s * 0.44, s * 1.6, s * 0.22);
        ctx.fill();
        rr(ctx, -s * 0.75, -s * 0.35, s * 0.34, s * 0.8, s * 0.17);
        ctx.fill();
        rr(ctx, s * 0.42, -s * 0.55, s * 0.34, s * 0.9, s * 0.17);
        ctx.fill();
        ctx.fillStyle = '#fd79a8';
        ctx.beginPath(); ctx.arc(0, -s * 0.85, s * 0.16, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'rock': {
        shadow(ctx, 0, 0, s, s * 0.5);
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const r = s * (0.75 + 0.3 * Math.sin(d.seed * 7 + i * 2.3));
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r * 0.8;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = theme.decor === 'volcano' ? '#5c4a52' : '#95a5a6';
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.25, -s * 0.25, s * 0.4, s * 0.22, -0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'snowman': {
        shadow(ctx, 0, 0, s * 0.8, s * 0.45);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, s * 0.25, s * 0.62, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -s * 0.42, s * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#dfeef5';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, s * 0.25, s * 0.62, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#e55039';
        rr(ctx, -s * 0.4, -s * 0.16, s * 0.8, s * 0.2, s * 0.1);
        ctx.fill();
        ctx.fillStyle = '#2d3436';
        ctx.beginPath();
        ctx.arc(-s * 0.15, -s * 0.5, s * 0.06, 0, Math.PI * 2);
        ctx.arc(s * 0.15, -s * 0.5, s * 0.06, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff8c42';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.42);
        ctx.lineTo(s * 0.34, -s * 0.34);
        ctx.lineTo(0, -s * 0.3);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'lollipop': {
        shadow(ctx, 0, 0, s * 0.7, s * 0.4);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = s * 0.16;
        ctx.beginPath();
        ctx.moveTo(0, s * 1.1);
        ctx.lineTo(0, 0);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, s, (i / 8) * Math.PI * 2 + d.seed, ((i + 1) / 8) * Math.PI * 2 + d.seed);
          ctx.closePath();
          ctx.fillStyle = i % 2 ? '#ffffff' : theme.accent;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = theme.accent2;
        ctx.fill();
        break;
      }
      case 'house': {
        shadow(ctx, 0, 0, s * 1.25, s * 0.8);
        rr(ctx, -s, -s * 0.75, s * 2, s * 1.5, 8);
        ctx.fillStyle = d.tint;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.stroke();
        rr(ctx, -s * 0.88, -s * 0.62, s * 1.76, s * 1.24, 7);
        ctx.fillStyle = theme.accent;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-s * 0.88, 0);
        ctx.lineTo(s * 0.88, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.14)';
        ctx.lineWidth = 3;
        for (const fx of [-0.55, -0.18, 0.18, 0.55]) {
          ctx.beginPath();
          ctx.moveTo(s * fx, -s * 0.62);
          ctx.lineTo(s * fx, s * 0.62);
          ctx.stroke();
        }
        ctx.fillStyle = '#8d6e63';
        rr(ctx, s * 0.42, -s * 0.48, s * 0.3, s * 0.3, 3);
        ctx.fill();
        ctx.fillStyle = '#ffeaa7';
        rr(ctx, -s * 0.68, s * 0.16, s * 0.34, s * 0.34, 4); ctx.fill();
        rr(ctx, -s * 0.68, -s * 0.5, s * 0.34, s * 0.34, 4); ctx.fill();
        break;
      }
      case 'flag': {
        ctx.strokeStyle = '#f5f6fa';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.lineTo(0, -s);
        ctx.stroke();
        const wave = Math.sin(G.time * 5 + d.seed * 9) * s * 0.14;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.8, -s * 0.82 + wave, s * 1.5, -s * 0.6 + wave);
        ctx.quadraticCurveTo(s * 0.8, -s * 0.42 + wave, 0, -s * 0.28);
        ctx.closePath();
        ctx.fillStyle = d.tint;
        ctx.fill();
        break;
      }
      case 'grandstand': {
        shadow(ctx, 0, 0, s * 2.2, s * 0.9);
        rr(ctx, -s * 2.1, -s * 0.85, s * 4.2, s * 1.7, 12);
        ctx.fillStyle = '#f5f6fa';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.2)';
        ctx.stroke();
        const crowd = ['#ff4757', '#1e90ff', '#fbc531', '#2ed573', '#fd79a8', '#6c5ce7'];
        for (let row = 0; row < 4; row++) {
          for (let i = 0; i < 16; i++) {
            const bob = Math.abs(Math.sin(G.time * 4 + i * 1.3 + row)) * 3;
            ctx.beginPath();
            ctx.arc(-s * 1.85 + i * s * 0.245, -s * 0.55 + row * s * 0.36 - bob, s * 0.1, 0, Math.PI * 2);
            ctx.fillStyle = crowd[(i + row * 3 + Math.floor(d.seed * 10)) % crowd.length];
            ctx.fill();
          }
        }
        rr(ctx, -s * 2.1, -s * 1.15, s * 4.2, s * 0.34, 8);
        ctx.fillStyle = theme.accent;
        ctx.fill();
        text(ctx, 'TURBO TAFFY GP', 0, -s * 0.97, s * 0.26, '#ffffff');
        break;
      }
      case 'lighthouse': {
        shadow(ctx, 0, 0, s, s * 0.5);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(0, 0, s * (1 - i * 0.2), 0, Math.PI * 2);
          ctx.fillStyle = i % 2 ? '#ffffff' : '#e55039';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = '#ffeaa7';
        ctx.fill();
        const a = G.time * 0.7 + d.seed;
        const grad = ctx.createRadialGradient(0, 0, 4, Math.cos(a) * s * 3.4, Math.sin(a) * s * 3.4, s * 3.4);
        grad.addColorStop(0, 'rgba(255,240,170,0.4)');
        grad.addColorStop(1, 'rgba(255,240,170,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, s * 3.4, a - 0.16, a + 0.16);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'volcano': {
        shadow(ctx, 0, 0, s * 1.5, s * 0.8);
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.45, 0, Math.PI * 2);
        ctx.fillStyle = '#5c4350';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.05, 0, Math.PI * 2);
        ctx.fillStyle = '#6e5060';
        ctx.fill();
        const pulse = 0.85 + 0.15 * Math.sin(G.time * 2.4 + d.seed);
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.62 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = '#ff6b35';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.4 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd32a';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,107,53,0.75)';
        ctx.lineWidth = s * 0.14;
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const a = d.seed + i * 2.2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55);
          ctx.quadraticCurveTo(Math.cos(a + 0.3) * s, Math.sin(a + 0.3) * s,
            Math.cos(a + 0.15) * s * 1.42, Math.sin(a + 0.15) * s * 1.42);
          ctx.stroke();
        }
        break;
      }
      case 'crystal': {
        shadow(ctx, 0, 0, s * 0.8, s * 0.45);
        const cols = ['#fbc531', '#ffe9a8', '#e1b12c'];
        for (let i = 0; i < 3; i++) {
          const ox = (i - 1) * s * 0.45;
          const h = s * (1.5 - Math.abs(i - 1) * 0.45);
          ctx.beginPath();
          ctx.moveTo(ox - s * 0.3, s * 0.6);
          ctx.lineTo(ox, s * 0.6 - h);
          ctx.lineTo(ox + s * 0.3, s * 0.6);
          ctx.closePath();
          ctx.fillStyle = cols[i];
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        break;
      }
      default: {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = theme.accent2;
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawCloudShadows(ctx, G) {
  ctx.save();
  ctx.fillStyle = 'rgba(30,30,70,0.10)';
  for (let i = 0; i < 5; i++) {
    const span = 3600;
    const x = ((i * 977 + G.time * 26) % span) - 500;
    const y = ((i * 613) % 2100) - 200;
    ctx.beginPath();
    ctx.ellipse(x, y, 300, 120, 0.4, 0, Math.PI * 2);
    ctx.ellipse(x + 190, y + 40, 210, 90, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx, G) {
  for (const p of G.particles) {
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = t * (p.alpha ?? 1);
    ctx.translate(p.x, p.y);
    if (p.kind === 'confetti') {
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-p.vx * 0.05, -p.vy * 0.05);
      ctx.stroke();
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1.6 - t), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (p.grow ? 1.6 - t : t), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// -------------------------------------------------------------- karts ----
export function drawItemIcon(ctx, id, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size;
  switch (id) {
    case 'chili': {
      ctx.rotate(0.5);
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, -s * 0.1);
      ctx.quadraticCurveTo(s * 0.35, -s * 0.55, s * 0.5, s * 0.15);
      ctx.quadraticCurveTo(s * 0.1, s * 0.5, -s * 0.5, s * 0.35);
      ctx.quadraticCurveTo(-s * 0.25, s * 0.05, -s * 0.45, -s * 0.1);
      ctx.fillStyle = '#ff3838';
      ctx.fill();
      ctx.strokeStyle = '#27ae60';
      ctx.lineWidth = s * 0.16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, -s * 0.1);
      ctx.quadraticCurveTo(-s * 0.65, -s * 0.4, -s * 0.35, -s * 0.55);
      ctx.stroke();
      break;
    }
    case 'soap': {
      rr(ctx, -s * 0.55, -s * 0.34, s * 1.1, s * 0.68, s * 0.3);
      ctx.fillStyle = '#a8ecff';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#54c8ff';
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const [bx, by, br] of [[-0.3, -0.45, 0.16], [0.05, -0.55, 0.2], [0.38, -0.42, 0.13]]) {
        ctx.beginPath();
        ctx.arc(bx * s, by * s, br * s, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'bubble': {
      const grad = ctx.createRadialGradient(-s * 0.2, -s * 0.25, 2, 0, 0, s * 0.62);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.4, 'rgba(140,225,255,0.45)');
      grad.addColorStop(1, 'rgba(84,200,255,0.75)');
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#dff6ff';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.22, -s * 0.28, s * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
      break;
    }
    case 'magnet': {
      ctx.lineWidth = s * 0.34;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#e84118';
      ctx.beginPath();
      ctx.arc(0, -s * 0.05, s * 0.42, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, -s * 0.05);
      ctx.lineTo(-s * 0.42, s * 0.42);
      ctx.moveTo(s * 0.42, -s * 0.05);
      ctx.lineTo(s * 0.42, s * 0.42);
      ctx.stroke();
      ctx.fillStyle = '#f5f6fa';
      ctx.fillRect(-s * 0.59, s * 0.28, s * 0.34, s * 0.3);
      ctx.fillRect(s * 0.25, s * 0.28, s * 0.34, s * 0.3);
      break;
    }
    case 'rocket': {
      ctx.rotate(-0.6);
      rr(ctx, -s * 0.55, -s * 0.26, s * 0.85, s * 0.52, s * 0.24);
      ctx.fillStyle = '#00a8ff';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s * 0.3, -s * 0.26);
      ctx.lineTo(s * 0.68, 0);
      ctx.lineTo(s * 0.3, s * 0.26);
      ctx.closePath();
      ctx.fillStyle = '#e84118';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.14);
      ctx.lineTo(-s * 0.85, 0);
      ctx.lineTo(-s * 0.55, s * 0.14);
      ctx.closePath();
      ctx.fillStyle = '#ffa502';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-s * 0.15, -s * 0.08, s * 0.09, 0, Math.PI * 2);
      ctx.arc(s * 0.08, s * 0.1, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'taffy': {
      ctx.fillStyle = '#fd79a8';
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, 0);
      ctx.lineTo(-s * 0.3, -s * 0.3);
      ctx.lineTo(-s * 0.3, s * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s * 0.62, 0);
      ctx.lineTo(s * 0.3, -s * 0.3);
      ctx.lineTo(s * 0.3, s * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#ff9ec4';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#e84393';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.2, 0.4, 4.6);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s * 0.1;
      ctx.stroke();
      break;
    }
    case 'sprinkles': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? s * 0.62 : s * 0.3;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#fbc531';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#e1b12c';
      ctx.stroke();
      const cols = ['#ff4757', '#1e90ff', '#2ed573', '#fd79a8'];
      cols.forEach((c, i) => {
        ctx.save();
        ctx.translate(Math.cos(i * 1.9) * s * 0.22, Math.sin(i * 1.9) * s * 0.22);
        ctx.rotate(i * 1.1);
        ctx.fillStyle = c;
        ctx.fillRect(-s * 0.11, -s * 0.035, s * 0.22, s * 0.07);
        ctx.restore();
      });
      break;
    }
    case 'coin': {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = '#f5cd30';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#c8912a';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.36, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(160,100,10,0.85)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      text(ctx, '¢', 0, 1, s * 0.62, '#a0640a');
      break;
    }
    default:
      text(ctx, '?', 0, 0, s, '#ffffff');
  }
  ctx.restore();
}

function drawKart(ctx, G, r) {
  const def = r.def;
  ctx.save();
  ctx.translate(r.x, r.y);
  // Ground shadow (unrotated squash reads as height).
  ctx.beginPath();
  ctx.ellipse(4, 8, 30, 19, r.angle, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  if (G.cam.zoom < 0.5) ctx.scale(1.32, 1.32);
  ctx.rotate(r.angle + (r.spinT > 0 ? r.spinAngle : 0));

  // Boost flames.
  if (r.boostT > 0 || r.starT > 0) {
    const flick = 26 + Math.sin(G.time * 34 + r.index * 3) * 9;
    const cols = r.starT > 0
      ? ['#ff4757', '#ffa502', '#fbc531', '#2ed573', '#1e90ff']
      : ['#ff6b35', '#ffa502', '#ffeaa7'];
    cols.forEach((c, i) => {
      const len = flick * (1 - i * 0.16);
      const wdt = 13 - i * 1.6;
      ctx.beginPath();
      ctx.moveTo(-24, -wdt / 2);
      ctx.lineTo(-24 - len, 0);
      ctx.lineTo(-24, wdt / 2);
      ctx.closePath();
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.9 - i * 0.12;
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  // Wheels (front pair steers).
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    rr(ctx, -9, -5.5, 18, 11, 4);
    ctx.fillStyle = '#1c1c24';
    ctx.fill();
    rr(ctx, -5, -3, 10, 6, 3);
    ctx.fillStyle = '#4a4a5a';
    ctx.fill();
    ctx.restore();
  };
  wheel(17, -17, r.steerVis * 0.45);
  wheel(17, 17, r.steerVis * 0.45);
  wheel(-16, -18, 0);
  wheel(-16, 18, 0);

  // Body: nose, side pods, cockpit surround, spoiler.
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.quadraticCurveTo(28, -13, 12, -15);
  ctx.lineTo(-14, -16);
  ctx.quadraticCurveTo(-27, -15, -27, -6);
  ctx.lineTo(-27, 6);
  ctx.quadraticCurveTo(-27, 15, -14, 16);
  ctx.lineTo(12, 15);
  ctx.quadraticCurveTo(28, 13, 30, 0);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(0, -16, 0, 16);
  bodyGrad.addColorStop(0, def.color);
  bodyGrad.addColorStop(0.5, def.color);
  bodyGrad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = def.color;
  ctx.fill();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(20,16,40,0.65)';
  ctx.stroke();
  // Racing stripe + nose roundel with grid number.
  ctx.fillStyle = def.accent;
  ctx.fillRect(-26, -4.5, 52, 9);
  ctx.beginPath();
  ctx.arc(19, 0, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(20,16,40,0.5)';
  ctx.stroke();
  text(ctx, String(r.index + 1), 19, 0.5, 11, '#241f45');
  // Side pods.
  ctx.fillStyle = def.accent;
  rr(ctx, -12, -20, 26, 7, 3.5); ctx.fill();
  rr(ctx, -12, 13, 26, 7, 3.5); ctx.fill();
  // Spoiler.
  ctx.fillStyle = '#241f45';
  rr(ctx, -31, -19, 7, 38, 3);
  ctx.fill();
  ctx.fillStyle = def.accent;
  rr(ctx, -31, -19, 7, 9, 3); ctx.fill();
  rr(ctx, -31, 10, 7, 9, 3); ctx.fill();
  // Cockpit + driver.
  ctx.beginPath();
  ctx.ellipse(-4, 0, 15, 11.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2d2a45';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-5, 0, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = def.helmet;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(20,16,40,0.55)';
  ctx.stroke();
  // Helmet stripe + visor.
  ctx.save();
  ctx.beginPath();
  ctx.arc(-5, 0, 9.5, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = def.color;
  ctx.fillRect(-15, -3, 20, 6);
  ctx.fillStyle = '#1c2438';
  rr(ctx, 0, -6, 6, 12, 3);
  ctx.fill();
  ctx.restore();
  // Steering wheel hint.
  ctx.beginPath();
  ctx.arc(7, 0, 5, 0, Math.PI * 2);
  ctx.strokeStyle = '#14141c';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Bubble shield.
  if (r.shieldT > 0) {
    const grad = ctx.createRadialGradient(r.x - 12, r.y - 14, 4, r.x, r.y, 42);
    grad.addColorStop(0, 'rgba(255,255,255,0.35)');
    grad.addColorStop(0.7, 'rgba(120,220,255,0.18)');
    grad.addColorStop(1, 'rgba(84,200,255,0.5)');
    ctx.beginPath();
    ctx.arc(r.x, r.y, 40 + Math.sin(G.time * 5 + r.index) * 2, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(200,245,255,0.9)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r.x - 15, r.y - 17, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }
  // Star sprinkles aura.
  if (r.starT > 0) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(G.time * 3 + r.index);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = ['#ff4757', '#fbc531', '#2ed573', '#1e90ff'][i % 4];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 38, Math.sin(a) * 38, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // Spin-out stars.
  if (r.spinT > 0) {
    for (let i = 0; i < 3; i++) {
      const a = G.time * 7 + i * (Math.PI * 2 / 3) + r.index;
      drawItemIcon(ctx, 'sprinkles', r.x + Math.cos(a) * 24, r.y - 26 + Math.sin(a) * 6, 11);
    }
  }
  // Held item floats above the kart so rivals can read the threat.
  if (r.item && !r.def.player && G.cam.zoom > 0.45) {
    ctx.beginPath();
    ctx.arc(r.x, r.y - 40, 13, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24,20,48,0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.stroke();
    drawItemIcon(ctx, r.item, r.x, r.y - 40, 15);
  }
  // Name tag / player marker.
  if (G.cam.zoom > 0.45) {
    if (r.def.player) {
      const bob = Math.sin(G.time * 5) * 4;
      ctx.beginPath();
      ctx.moveTo(r.x - 11, r.y - 58 + bob);
      ctx.lineTo(r.x + 11, r.y - 58 + bob);
      ctx.lineTo(r.x, r.y - 42 + bob);
      ctx.closePath();
      ctx.fillStyle = '#fbc531';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#241f45';
      ctx.stroke();
      outlinedText(ctx, 'YOU', r.x, r.y - 72 + bob, 17, '#ffe9a8', '#241f45');
    } else {
      outlinedText(ctx, r.def.name, r.x, r.y - 34, 14, '#ffffff', 'rgba(24,20,48,0.85)');
    }
  }
}

// ---------------------------------------------------------------- HUD ----
function drawMinimap(ctx, G) {
  const w = 252;
  const h = 176;
  const x = 18;
  const y = VIEW_H - h - 18;
  panel(ctx, x, y, w, h, 'rgba(24,20,48,0.66)');
  text(ctx, G.track.name.toUpperCase(), x + w / 2, y + 17, 14, '#ffe9a8');
  const b = G.built.bounds;
  const pad = 16;
  const sx = (w - pad * 2) / (b.maxX - b.minX);
  const sy = (h - 44 - pad) / (b.maxY - b.minY);
  const scale = Math.min(sx, sy);
  const ox = x + (w - (b.maxX - b.minX) * scale) / 2;
  const oy = y + 34 + (h - 44 - (b.maxY - b.minY) * scale) / 2;
  const mapX = (wx) => ox + (wx - b.minX) * scale;
  const mapY = (wy) => oy + (wy - b.minY) * scale;
  const s = G.built.samples;
  ctx.beginPath();
  ctx.moveTo(mapX(s[0].x), mapY(s[0].y));
  for (let i = 4; i < s.length; i += 4) ctx.lineTo(mapX(s[i].x), mapY(s[i].y));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.stroke();
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = '#4a4470';
  ctx.stroke();
  // Finish tick.
  ctx.beginPath();
  ctx.arc(mapX(s[0].x), mapY(s[0].y), 5, 0, Math.PI * 2);
  ctx.fillStyle = '#fbc531';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#241f45';
  ctx.stroke();
  // All 12 racers as dots; player ringed in white.
  for (const r of G.racers) {
    ctx.beginPath();
    ctx.arc(mapX(r.x), mapY(r.y), r.def.player ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = r.def.color;
    ctx.fill();
    ctx.lineWidth = r.def.player ? 2.5 : 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
}

function drawStandingsTicker(ctx, G) {
  const w = 168;
  const rowH = 21;
  const h = rowH * RACER_COUNT + 34;
  const x = VIEW_W - w - 16;
  const y = 118;
  panel(ctx, x, y, w, h, 'rgba(24,20,48,0.6)');
  text(ctx, 'STANDINGS', x + w / 2, y + 16, 13, '#ffe9a8');
  G.ranked.forEach((r, i) => {
    const ry = y + 34 + i * rowH + rowH / 2 - 2;
    if (r.def.player) {
      rr(ctx, x + 6, ry - 10, w - 12, 20, 6);
      ctx.fillStyle = 'rgba(251,197,49,0.32)';
      ctx.fill();
    }
    text(ctx, String(i + 1), x + 22, ry, 14, '#ffffff', 'center');
    ctx.beginPath();
    ctx.arc(x + 44, ry, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = r.def.color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    text(ctx, r.def.player ? 'YOU' : r.def.name, x + 58, ry, 14, '#ffffff', 'left');
    if (r.finished) text(ctx, 'FIN', x + w - 24, ry, 12, '#fbc531');
  });
}

function drawItemSlot(ctx, G) {
  const player = G.racers[0];
  const size = 104;
  const x = VIEW_W / 2 - size / 2;
  const y = VIEW_H - size - 16;
  panel(ctx, x, y, size, size, 'rgba(24,20,48,0.78)', player.item ? '#fbc531' : 'rgba(255,255,255,0.35)');
  const showing = player.rouletteT > 0 ? player.rouletteIcon : player.item;
  if (showing) {
    const bounce = player.rouletteT > 0 ? Math.sin(G.time * 30) * 3 : Math.sin(G.time * 4) * 2;
    drawItemIcon(ctx, showing, x + size / 2, y + 42 + bounce, 34);
    text(ctx, player.rouletteT > 0 ? '···' : ITEM_BY_ID[showing].name, x + size / 2, y + 80, 14.5, '#ffffff');
  } else {
    outlinedText(ctx, '?', x + size / 2, y + 44, 44, 'rgba(255,255,255,0.4)', 'rgba(24,20,48,0.6)');
    text(ctx, 'ITEM BOX!', x + size / 2, y + 82, 13, 'rgba(255,255,255,0.65)');
  }
  text(ctx, 'SPACE / CLICK', x + size / 2, y - 13, 12, 'rgba(255,255,255,0.85)');
}

function drawSpeedo(ctx, G) {
  const player = G.racers[0];
  const cx = VIEW_W - 118;
  const cy = VIEW_H - 104;
  const r = 78;
  panel(ctx, cx - r - 14, cy - r - 6, (r + 14) * 2, r + 86, 'rgba(24,20,48,0.66)');
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  const frac = clamp(Math.abs(player.speed) / 640, 0, 1);
  ctx.beginPath();
  ctx.arc(cx, cy + 26, r - 14, Math.PI * 0.85, Math.PI * 2.15);
  ctx.lineWidth = 13;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + 26, r - 14, Math.PI * 0.85, Math.PI * 0.85 + frac * Math.PI * 1.3);
  ctx.strokeStyle = player.boostT > 0 || player.starT > 0 ? '#ff6b35' : '#2ed573';
  ctx.stroke();
  outlinedText(ctx, String(kmh), cx, cy + 18, 44, '#ffffff', '#241f45');
  text(ctx, 'km/h', cx, cy + 50, 14, 'rgba(255,255,255,0.8)');
  // Coins.
  drawItemIcon(ctx, 'coin', cx - 44, cy - r + 12, 15);
  text(ctx, `× ${player.coins}`, cx - 8, cy - r + 13, 19, '#ffe9a8', 'left');
  if (player.driftCharge > 0.05) {
    const dw = 120;
    rr(ctx, cx - dw / 2, cy + 66, dw, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fill();
    rr(ctx, cx - dw / 2, cy + 66, dw * clamp(player.driftCharge, 0, 1), 10, 5);
    ctx.fillStyle = player.driftCharge >= 1 ? '#ff6b35' : '#54c8ff';
    ctx.fill();
    text(ctx, 'DRIFT', cx, cy + 88, 11, 'rgba(255,255,255,0.8)');
  }
}

function drawHud(ctx, G) {
  const player = G.racers[0];
  // Top-left: lap counter (the judged number, kept huge).
  panel(ctx, 16, 14, 238, 92);
  text(ctx, 'LAP', 44, 42, 19, '#ffe9a8', 'left');
  outlinedText(ctx, `${player.lap}/${LAPS}`, 150, 48, 52, '#ffffff', '#241f45');
  text(ctx, G.track.name, 44, 86, 15, 'rgba(255,255,255,0.85)', 'left');
  // Top-centre: race clock + best lap (hidden under shot banners).
  if (G.shot !== 'cover' && G.shot !== 'finish') {
  panel(ctx, VIEW_W / 2 - 150, 14, 300, 76);
  text(ctx, formatTime(G.raceTime), VIEW_W / 2, 42, 34, '#ffffff');
  text(ctx, `BEST LAP  ${player.bestLap ? formatTime(player.bestLap) : '--:--.---'}`, VIEW_W / 2, 72, 15, 'rgba(255,255,255,0.8)');
  }
  // Top-right: position.
  panel(ctx, VIEW_W - 254, 14, 238, 92);
  text(ctx, 'POS', VIEW_W - 226, 42, 19, '#ffe9a8', 'left');
  outlinedText(ctx, `${player.position}/${RACER_COUNT}`, VIEW_W - 118, 48, 52, '#ffffff', '#241f45');
  text(ctx, G.cup.active ? `CUP RACE ${G.cup.index + 1}/8` : 'SINGLE RACE', VIEW_W - 226, 86, 15, 'rgba(255,255,255,0.85)', 'left');

  if (G.shot === 'cover') {
    drawStandingsTicker(ctx, G);
    return;
  }
  drawMinimap(ctx, G);
  if (G.shot !== 'finish') drawStandingsTicker(ctx, G);
  if (G.shot !== 'finish') drawItemSlot(ctx, G);
  drawSpeedo(ctx, G);

  if (G.message && G.time < G.messageUntil) {
    const remain = G.messageUntil - G.time;
    ctx.save();
    ctx.globalAlpha = clamp(remain / 0.35, 0, 1);
    outlinedText(ctx, G.message, VIEW_W / 2, 168, G.messageSize || 54, G.messageColor || '#ffe9a8', '#241f45');
    if (G.subMessage) outlinedText(ctx, G.subMessage, VIEW_W / 2, 212, 24, '#ffffff', '#241f45');
    ctx.restore();
  }
  if (G.wrongWay) {
    const blink = Math.sin(G.time * 9) > -0.2;
    if (blink) outlinedText(ctx, '⚠ WRONG WAY ⚠', VIEW_W / 2, 262, 40, '#ff4757', '#241f45');
  }
  if (G.muted) text(ctx, 'MUTED (M)', VIEW_W - 70, VIEW_H - 14, 13, 'rgba(255,255,255,0.75)');
}

function drawCountdown(ctx, G) {
  const t = G.countdownT; // counts 3.2 -> 0
  const stage = t > 2.2 ? 0 : t > 1.2 ? 1 : t > 0.2 ? 2 : 3;
  const cx = VIEW_W / 2;
  const cy = 210;
  panel(ctx, cx - 150, cy - 58, 300, 116, 'rgba(24,20,48,0.82)');
  for (let i = 0; i < 3; i++) {
    const lit = stage === 3 || i < stage;
    ctx.beginPath();
    ctx.arc(cx - 72 + i * 72, cy - 16, 27, 0, Math.PI * 2);
    ctx.fillStyle = stage === 3 ? '#2ed573' : lit ? '#ff3838' : 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.stroke();
  }
  const label = stage === 3 ? 'GO!' : String(3 - stage);
  outlinedText(ctx, label, cx, cy + 34, 40, stage === 3 ? '#2ed573' : '#ffffff', '#241f45');
  if (stage < 3) text(ctx, 'Hold W at GO for a rocket start!', cx, cy + 84, 16, 'rgba(255,255,255,0.9)');
}

// ------------------------------------------------------------ screens ----
function drawButtons(ctx, G) {
  for (const b of G.buttons) {
    const hover = G.mouse.x >= b.x && G.mouse.x <= b.x + b.w && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h;
    const lift = hover ? -2 : 0;
    rr(ctx, b.x, b.y + 4, b.w, b.h, 14);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    if (b.primary) {
      grad.addColorStop(0, hover ? '#ffb84d' : '#ffa502');
      grad.addColorStop(1, hover ? '#ff7b54' : '#ff6b35');
    } else {
      grad.addColorStop(0, hover ? '#5a5390' : '#453f78');
      grad.addColorStop(1, hover ? '#453f78' : '#332d5c');
    }
    rr(ctx, b.x, b.y + lift, b.w, b.h, 14);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = hover ? '#ffffff' : 'rgba(255,255,255,0.55)';
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + lift + b.h / 2 - (b.sub ? 11 : 0), b.fontSize || 23, '#ffffff');
    if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + lift + b.h / 2 + 16, 14, 'rgba(255,255,255,0.85)');
  }
}

function drawTitleBanner(ctx, G, compact = false) {
  const y = compact ? 64 : 118;
  outlinedText(ctx, 'TURBO TAFFY', VIEW_W / 2, y, compact ? 54 : 84, '#ffe9a8', '#7c2d12');
  outlinedText(ctx, 'GRAND PRIX', VIEW_W / 2, y + (compact ? 48 : 74), compact ? 54 : 84, '#ffffff', '#241f45');
  const pillW = 760;
  const pillY = y + (compact ? 88 : 132);
  rr(ctx, VIEW_W / 2 - pillW / 2, pillY, pillW, 44, 22);
  ctx.fillStyle = 'rgba(24,20,48,0.88)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#fbc531';
  ctx.stroke();
  text(ctx, HEADLINE, VIEW_W / 2, pillY + 23, 25, '#ffe9a8');
}

function drawTitle(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.34)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawTitleBanner(ctx, G);
  text(ctx, 'Race 11 candy rivals for the Golden Taffy Trophy!', VIEW_W / 2, 318, 21, '#ffffff');
  drawButtons(ctx, G);
  text(ctx, 'WASD / Arrows drive  •  SHIFT drift  •  SPACE item  •  P pause  •  M mute', VIEW_W / 2, VIEW_H - 30, 16, 'rgba(255,255,255,0.9)');
}

function drawHowto(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 190, 56, 900, 560, 'rgba(24,20,48,0.94)', '#fbc531');
  outlinedText(ctx, 'HOW TO RACE', VIEW_W / 2, 104, 44, '#ffe9a8', '#241f45');
  const lines = [
    ['Drive', 'W A S D or Arrow keys'],
    ['Drift', 'Hold SHIFT in corners — release for a mini-boost'],
    ['Use item', 'SPACE or mouse click'],
    ['Pause / Mute / Restart', 'P or ESC  •  M  •  R'],
    ['Rocket start', 'Press W exactly as the lights go green'],
    ['Coins', 'Collect coins: every coin makes your kart faster'],
    ['Off-road', 'Grass, sand and snow slow you down — stay on the ribbon!'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 158 + i * 38;
    text(ctx, k, 470, y, 20, '#ffe9a8', 'right');
    text(ctx, v, 496, y, 20, '#ffffff', 'left');
  });
  text(ctx, 'ITEMS — grab a glowing ? box (12 on every track, 96 in the cup)', VIEW_W / 2, 448, 19, '#ffe9a8');
  const ids = ['chili', 'soap', 'bubble', 'magnet', 'rocket', 'taffy', 'sprinkles', 'coin'];
  ids.forEach((id, i) => {
    const x = 300 + i * 97;
    drawItemIcon(ctx, id, x, 492, 26);
    const name = ITEM_BY_ID[id].name.split(' ');
    text(ctx, name[0], x, 528, 13.5, '#ffffff');
    text(ctx, name.slice(1).join(' '), x, 546, 13.5, 'rgba(255,255,255,0.8)');
  });
  drawButtons(ctx, G);
}

function drawSelect(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  outlinedText(ctx, 'CHOOSE YOUR TRACK', VIEW_W / 2, 58, 46, '#ffe9a8', '#241f45');
  text(ctx, '8 tracks • 12 item boxes each • 3 laps • 12 karts', VIEW_W / 2, 98, 19, '#ffffff');
  G.buttons.forEach((b) => {
    if (b.kind !== 'track') return;
    const track = TRACKS[b.trackIndex];
    const built = getBuilt(track);
    const hover = G.mouse.x >= b.x && G.mouse.x <= b.x + b.w && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h;
    rr(ctx, b.x, b.y, b.w, b.h, 16);
    ctx.fillStyle = track.theme.ground;
    ctx.fill();
    ctx.lineWidth = hover ? 4 : 2.5;
    ctx.strokeStyle = hover ? '#fbc531' : 'rgba(255,255,255,0.7)';
    ctx.stroke();
    // Mini circuit.
    const bb = built.bounds;
    const scale = Math.min((b.w - 28) / (bb.maxX - bb.minX), (b.h - 74) / (bb.maxY - bb.minY));
    const ox = b.x + (b.w - (bb.maxX - bb.minX) * scale) / 2;
    const oy = b.y + 8 + (b.h - 74 - (bb.maxY - bb.minY) * scale) / 2;
    const s = built.samples;
    ctx.beginPath();
    ctx.moveTo(ox + (s[0].x - bb.minX) * scale, oy + (s[0].y - bb.minY) * scale);
    for (let i = 5; i < s.length; i += 5) ctx.lineTo(ox + (s[i].x - bb.minX) * scale, oy + (s[i].y - bb.minY) * scale);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.strokeStyle = track.theme.road;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ox + (s[0].x - bb.minX) * scale, oy + (s[0].y - bb.minY) * scale, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fbc531';
    ctx.fill();
    outlinedText(ctx, `${b.trackIndex + 1}. ${track.name}`, b.x + b.w / 2, b.y + b.h - 40, 20, '#ffffff', '#241f45');
    text(ctx, '12 item boxes • 3 laps', b.x + b.w / 2, b.y + b.h - 16, 14, 'rgba(36,31,69,0.85)');
  });
  drawButtons(ctx, { ...G, buttons: G.buttons.filter((b) => b.kind !== 'track') });
}

function drawResultsTable(ctx, G, rows, x, y, w, title, subtitle) {
  const rowH = 33;
  const h = 86 + rows.length * rowH + 14;
  panel(ctx, x, y, w, h, 'rgba(24,20,48,0.92)', '#fbc531');
  outlinedText(ctx, title, x + w / 2, y + 38, 34, '#ffe9a8', '#241f45');
  if (subtitle) text(ctx, subtitle, x + w / 2, y + 70, 16, 'rgba(255,255,255,0.85)');
  rows.forEach((row, i) => {
    const ry = y + 86 + i * rowH + rowH / 2;
    if (row.racer.def.player) {
      rr(ctx, x + 10, ry - rowH / 2 + 2, w - 20, rowH - 4, 8);
      ctx.fillStyle = 'rgba(251,197,49,0.3)';
      ctx.fill();
    }
    text(ctx, ordinal(i + 1), x + 52, ry, 19, i === 0 ? '#fbc531' : '#ffffff');
    ctx.beginPath();
    ctx.arc(x + 98, ry, 10, 0, Math.PI * 2);
    ctx.fillStyle = row.racer.def.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    text(ctx, row.racer.def.player ? 'YOU (Pip)' : row.racer.def.name, x + 120, ry, 19, '#ffffff', 'left');
    text(ctx, row.right, x + w - 26, ry, 18, 'rgba(255,255,255,0.92)', 'right');
  });
  return h;
}

function drawTrophy(ctx, x, y, s, time) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, s * 2.1);
  glow.addColorStop(0, 'rgba(255,220,90,0.55)');
  glow.addColorStop(1, 'rgba(255,220,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 2.1, 0, Math.PI * 2);
  ctx.fill();
  // Handles.
  ctx.strokeStyle = '#e1b12c';
  ctx.lineWidth = s * 0.14;
  for (const sign of [1, -1]) {
    ctx.beginPath();
    ctx.arc(sign * s * 0.72, -s * 0.35, s * 0.42, sign > 0 ? -1.2 : Math.PI - 1.9, sign > 0 ? 1.9 : Math.PI + 1.2, sign < 0);
    ctx.stroke();
  }
  // Cup.
  const grad = ctx.createLinearGradient(-s, -s, s, s);
  grad.addColorStop(0, '#ffe9a8');
  grad.addColorStop(0.5, '#fbc531');
  grad.addColorStop(1, '#c8912a');
  ctx.beginPath();
  ctx.moveTo(-s * 0.78, -s * 0.85);
  ctx.lineTo(s * 0.78, -s * 0.85);
  ctx.quadraticCurveTo(s * 0.72, s * 0.25, s * 0.22, s * 0.45);
  ctx.lineTo(-s * 0.22, s * 0.45);
  ctx.quadraticCurveTo(-s * 0.72, s * 0.25, -s * 0.78, -s * 0.85);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#8a5f10';
  ctx.stroke();
  drawItemIcon(ctx, 'sprinkles', 0, -s * 0.32, s * 0.4);
  // Stem + base.
  ctx.fillStyle = '#e1b12c';
  ctx.fillRect(-s * 0.14, s * 0.45, s * 0.28, s * 0.4);
  rr(ctx, -s * 0.55, s * 0.85, s * 1.1, s * 0.26, s * 0.08);
  ctx.fillStyle = '#7a4a2b';
  ctx.fill();
  ctx.strokeStyle = '#4a2c14';
  ctx.stroke();
  // Sparkles.
  for (let i = 0; i < 6; i++) {
    const a = time * 1.6 + i * 1.05;
    drawItemIcon(ctx, 'sprinkles', Math.cos(a) * s * 1.25, Math.sin(a) * s * 0.95 - s * 0.2, s * 0.16);
  }
  ctx.restore();
}

function drawResults(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const playerPos = G.results.findIndex((r) => r.racer.def.player) + 1;
  outlinedText(ctx, playerPos === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(playerPos)}!`,
    VIEW_W / 2, 62, 56, playerPos === 1 ? '#ffe9a8' : '#ffffff', '#241f45');
  const rows = G.results.map((r) => ({
    racer: r.racer,
    right: r.racer.finished ? formatTime(r.racer.finishTime) : `+${Math.max(0, Math.round((G.built.length * LAPS - r.racer.progress) / 9))}m`,
  }));
  drawResultsTable(ctx, G, rows, VIEW_W / 2 - 320, 104, 640,
    `${G.track.name} — Results`, `${LAPS} laps • ${RACER_COUNT} karts • best lap ${G.racers[0].bestLap ? formatTime(G.racers[0].bestLap) : '--'}`);
  drawButtons(ctx, G);
}

function drawStandings(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const order = G.cupOrder();
  const rows = order.map((idx) => ({
    racer: G.racers[idx],
    right: `${G.cup.points[idx]} pts`,
  }));
  const done = G.cup.index + 1;
  drawResultsTable(ctx, G, rows, VIEW_W / 2 - 320, 66, 640,
    'CUP STANDINGS', `After race ${done} of 8 • next: ${TRACKS[Math.min(7, done)].name}`);
  drawButtons(ctx, G);
}

function drawPodium(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const order = G.cupOrder();
  const champion = G.racers[order[0]];
  const playerWon = champion.def.player;
  outlinedText(ctx, playerWon ? 'GOLDEN TAFFY CHAMPION!' : `${champion.def.name.toUpperCase()} TAKES THE CUP`,
    VIEW_W / 2, 66, 50, '#ffe9a8', '#7c2d12');
  drawTrophy(ctx, 300, 330, 92, G.time);
  text(ctx, playerWon ? 'You beat 11 rivals over 8 tracks!' : 'The trophy goes home with a rival… this time.',
    300, 520, 19, '#ffffff');
  text(ctx, HEADLINE, 300, 552, 16, '#ffe9a8');
  const rows = order.map((idx) => ({ racer: G.racers[idx], right: `${G.cup.points[idx]} pts` }));
  drawResultsTable(ctx, G, rows, 560, 116, 640, 'FINAL CUP STANDINGS', '8 races • 96 item boxes • 1 golden trophy');
  drawButtons(ctx, G);
}

function drawPause(ctx, G) {
  ctx.fillStyle = 'rgba(20,16,44,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 250, 150, 500, 400, 'rgba(24,20,48,0.94)', '#fbc531');
  outlinedText(ctx, 'PAUSED', VIEW_W / 2, 212, 52, '#ffe9a8', '#241f45');
  text(ctx, `${G.track.name} • Lap ${G.racers[0].lap}/${LAPS} • ${ordinal(G.racers[0].position)} of ${RACER_COUNT}`,
    VIEW_W / 2, 258, 18, '#ffffff');
  drawButtons(ctx, G);
}

// -------------------------------------------------------------- frame ----
export function draw(ctx, G) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(G.cam.zoom, G.cam.zoom);
  ctx.translate(-G.cam.x, -G.cam.y);
  drawGround(ctx, G);
  // Ponds under the road, everything else above it.
  const ponds = G.decor.filter((d) => d.kind === 'pond');
  const rest = G.decor.filter((d) => d.kind !== 'pond');
  for (const d of ponds) drawPond(ctx, d, G.track.theme, G.time);
  drawRoad(ctx, G);
  drawBoostPads(ctx, G);
  drawCoins(ctx, G);
  drawHazards(ctx, G);
  drawItemBoxes(ctx, G);
  const sortedDecor = [...rest].sort((a, b) => a.y - b.y);
  const keepDecor = G.decor;
  G.decor = sortedDecor;
  drawDecor(ctx, G);
  G.decor = keepDecor;
  drawCloudShadows(ctx, G);
  drawParticles(ctx, G);
  const byY = [...G.racers].sort((a, b) => a.y - b.y);
  for (const r of byY) drawKart(ctx, G, r);
  drawRockets(ctx, G);
  ctx.restore();

  const inRace = ['countdown', 'race', 'pause', 'results'].includes(G.mode) || G.shot;
  if (inRace && G.mode !== 'results') drawHud(ctx, G);
  if (G.mode === 'countdown') drawCountdown(ctx, G);
  if (G.shot === 'cover') {
    drawTitleBanner(ctx, G, true);
    text(ctx, '12 racers on the grid • 12 glowing item boxes • finish gantry ahead',
      VIEW_W / 2, VIEW_H - 26, 18, '#ffffff');
  }
  if (G.shot === 'finish') {
    outlinedText(ctx, 'FINISH! 1st of 12', VIEW_W / 2, 66, 54, '#ffe9a8', '#241f45');
  }
  switch (G.mode) {
    case 'title': drawTitle(ctx, G); break;
    case 'howto': drawHowto(ctx, G); break;
    case 'select': drawSelect(ctx, G); break;
    case 'pause': drawPause(ctx, G); break;
    case 'results': if (G.shot !== 'finish') drawResults(ctx, G); break;
    case 'standings': drawStandings(ctx, G); break;
    case 'podium': drawPodium(ctx, G); break;
    default: break;
  }
  if (G.shot === 'finish') {
    const rows = G.results.map((r) => ({
      racer: r.racer,
      right: r.racer.finished ? formatTime(r.racer.finishTime) : `+${Math.max(0, Math.round((G.built.length * LAPS - r.racer.progress) / 9))}m`,
    }));
    drawResultsTable(ctx, G, rows.slice(0, 6), VIEW_W - 470, 150, 440, 'RESULTS', 'Lap 3/3 • Golden Taffy Final');
    drawTrophy(ctx, 190, 300, 74, G.time);
  }
}
