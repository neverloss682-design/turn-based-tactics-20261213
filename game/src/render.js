// Banner of Cinders — canvas renderer. Terrain, unit figures and effects are all drawn
// procedurally with paths and gradients; the game ships no image assets at all.

import { COLS, ROWS, TILE, CLASSES, terrainAt, terrainCodeAt, key } from './data.js';
import { reachableTiles, attackTargets, abilityTiles, unitAt } from './engine.js';

// Small deterministic hash so tile texture speckles never shimmer between frames.
function hash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTerrainTile(ctx, state, x, y, time) {
  const code = terrainCodeAt(state.mission, x, y);
  const terrain = terrainAt(state.mission, x, y);
  const px = x * TILE;
  const py = y * TILE;
  const checker = (x + y) % 2 === 0;
  ctx.fillStyle = checker ? terrain.base : terrain.dark;
  ctx.fillRect(px, py, TILE, TILE);

  // Procedural ground texture: speckles, grass strokes, stone flecks.
  for (let i = 0; i < 9; i++) {
    const sx = px + 5 + hash(x, y, i) * (TILE - 10);
    const sy = py + 5 + hash(x, y, i + 40) * (TILE - 10);
    ctx.fillStyle = hash(x, y, i + 80) > 0.5 ? terrain.light : terrain.dark;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(sx, sy, 3.5, 2.2);
  }
  ctx.globalAlpha = 1;

  if (code === 'f') {
    // Layered pine canopy: three triangles + trunk, slight per-tile variation.
    for (let i = 0; i < 3; i++) {
      const tx = px + 15 + hash(x, y, i + 7) * 40;
      const ty = py + 14 + hash(x, y, i + 21) * 34;
      const s = 0.82 + hash(x, y, i + 33) * 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(tx + 3, ty + 17 * s, 12 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3419';
      ctx.fillRect(tx - 2.4 * s, ty + 8 * s, 4.8 * s, 9 * s);
      const greens = ['#173d20', '#1f5229', '#2a6b36'];
      for (let layer = 0; layer < 3; layer++) {
        const w = (15 - layer * 3.6) * s;
        const top = ty - 15 * s + layer * 8.5 * s;
        ctx.fillStyle = greens[layer];
        ctx.beginPath();
        ctx.moveTo(tx - w, top + 15 * s);
        ctx.lineTo(tx, top);
        ctx.lineTo(tx + w, top + 15 * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(190,255,190,0.5)';
      ctx.beginPath(); ctx.arc(tx - 4 * s, ty - 6 * s, 2.2 * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (code === 'h') {
    // Hill: contour arcs and a summit marker.
    ctx.strokeStyle = 'rgba(70,48,20,0.55)';
    ctx.lineWidth = 2.4;
    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      ctx.ellipse(px + TILE / 2, py + TILE / 2 + 7, 27 - ring * 7.5, 17 - ring * 4.6, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }
    ctx.fillStyle = '#d9bc7f';
    ctx.beginPath();
    ctx.moveTo(px + 27, py + 40); ctx.lineTo(px + 36, py + 20); ctx.lineTo(px + 45, py + 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.moveTo(px + 32.5, py + 29); ctx.lineTo(px + 36, py + 20); ctx.lineTo(px + 39.5, py + 29);
    ctx.closePath(); ctx.fill();
  } else if (code === '~') {
    // Animated water: drifting wave strokes.
    ctx.strokeStyle = 'rgba(190,228,255,0.65)';
    ctx.lineWidth = 2.2;
    for (let row = 0; row < 3; row++) {
      const wy = py + 16 + row * 20;
      const drift = Math.sin(time * 1.6 + x * 1.3 + row * 2.1) * 4;
      ctx.beginPath();
      for (let seg = 0; seg <= 4; seg++) {
        const wx = px + 8 + seg * 14 + drift;
        const yy = wy + Math.sin(seg * 1.7 + time * 2.2) * 2.6;
        if (seg === 0) ctx.moveTo(wx, yy); else ctx.lineTo(wx, yy);
      }
      ctx.stroke();
    }
  } else if (code === '#') {
    // Stone wall block with brick seams and a lit top face.
    ctx.fillStyle = '#7f766b';
    ctx.fillRect(px + 3, py + 8, TILE - 6, TILE - 13);
    ctx.fillStyle = '#948a7d';
    ctx.fillRect(px + 3, py + 8, TILE - 6, 12);
    ctx.strokeStyle = 'rgba(40,34,28,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 3, py + 8, TILE - 6, TILE - 13);
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 32); ctx.lineTo(px + TILE - 3, py + 32);
    ctx.moveTo(px + 3, py + 52); ctx.lineTo(px + TILE - 3, py + 52);
    ctx.moveTo(px + 24, py + 20); ctx.lineTo(px + 24, py + 32);
    ctx.moveTo(px + 48, py + 32); ctx.lineTo(px + 48, py + 52);
    ctx.moveTo(px + 24, py + 52); ctx.lineTo(px + 24, py + 67);
    ctx.stroke();
  } else if (code === 'r' || code === 'B') {
    // Road / bridge planks with wheel ruts.
    ctx.fillStyle = 'rgba(90,66,36,0.4)';
    ctx.fillRect(px, py + 18, TILE, 5);
    ctx.fillRect(px, py + TILE - 23, TILE, 5);
    if (code === 'B') {
      ctx.strokeStyle = 'rgba(60,40,18,0.8)';
      ctx.lineWidth = 2.4;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(px + i * (TILE / 5), py + 3);
        ctx.lineTo(px + i * (TILE / 5), py + TILE - 3);
        ctx.stroke();
      }
      ctx.fillStyle = '#5d4126';
      ctx.fillRect(px, py + 1, TILE, 6);
      ctx.fillRect(px, py + TILE - 7, TILE, 6);
    }
  } else if (code === 'e') {
    // Ember field: dark ash, glowing cracks, rising sparks.
    ctx.fillStyle = 'rgba(20,8,4,0.45)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 12 + hash(x, y, i + 3) * 48, py + 12 + hash(x, y, i + 9) * 48, 9, 5.5, hash(x, y, i), 0, Math.PI * 2);
      ctx.fill();
    }
    const glow = 0.65 + Math.sin(time * 3.4 + x * 2 + y) * 0.3;
    ctx.strokeStyle = `rgba(255,${Math.floor(120 + glow * 70)},40,${0.75})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(px + 10, py + 50);
    ctx.lineTo(px + 26, py + 36);
    ctx.lineTo(px + 40, py + 44);
    ctx.lineTo(px + 58, py + 26);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const phase = (time * 0.55 + hash(x, y, i + 60)) % 1;
      ctx.fillStyle = `rgba(255,${180 - phase * 90},60,${1 - phase})`;
      ctx.beginPath();
      ctx.arc(px + 14 + hash(x, y, i + 61) * 44, py + TILE - 8 - phase * 52, 2.4 - phase * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Plain: a few grass tufts.
    ctx.strokeStyle = 'rgba(30,48,20,0.7)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      const gx = px + 10 + hash(x, y, i + 11) * 52;
      const gy = py + 14 + hash(x, y, i + 17) * 46;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 9);
      ctx.moveTo(gx + 6, gy); ctx.lineTo(gx + 9, gy - 7);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = 'rgba(24,16,8,0.42)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// A little hooded figure per class, drawn from shapes: cloak, head, weapon, banner trim.
function drawFigure(ctx, unit, cx, cy, time) {
  const cls = CLASSES[unit.cls];
  const bob = Math.sin(time * 2.4 + unit.uid * 1.7) * 1.6;
  const y = cy + bob;
  const scale = unit.cls === 'brute' || unit.cls === 'warlord' ? 1.18 : 1;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 19 * scale, 6.5, 0, 0, Math.PI * 2); ctx.fill();

  // Cloak / body
  const bodyGrad = ctx.createLinearGradient(cx, y - 18 * scale, cx, y + 24 * scale);
  bodyGrad.addColorStop(0, cls.color);
  bodyGrad.addColorStop(1, shade(cls.color, -0.42));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 15 * scale, y + 23 * scale);
  ctx.quadraticCurveTo(cx - 16 * scale, y - 4 * scale, cx - 8 * scale, y - 13 * scale);
  ctx.lineTo(cx + 8 * scale, y - 13 * scale);
  ctx.quadraticCurveTo(cx + 16 * scale, y - 4 * scale, cx + 15 * scale, y + 23 * scale);
  ctx.quadraticCurveTo(cx, y + 27 * scale, cx - 15 * scale, y + 23 * scale);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(15,8,3,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Trim sash
  ctx.strokeStyle = cls.trim;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - 10 * scale, y + 8 * scale);
  ctx.lineTo(cx + 10 * scale, y + 16 * scale);
  ctx.stroke();

  // Head + hood/helm
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath(); ctx.arc(cx, y - 19 * scale, 9.5 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(15,8,3,0.7)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = shade(cls.color, 0.12);
  ctx.beginPath();
  ctx.arc(cx, y - 21 * scale, 10.5 * scale, Math.PI * 0.95, Math.PI * 2.05);
  ctx.lineTo(cx + 10.5 * scale, y - 15 * scale);
  ctx.lineTo(cx - 10.5 * scale, y - 15 * scale);
  ctx.closePath(); ctx.fill();
  // Eyes
  ctx.fillStyle = '#241505';
  ctx.beginPath(); ctx.arc(cx - 3.4 * scale, y - 18.5 * scale, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 3.4 * scale, y - 18.5 * scale, 1.5, 0, Math.PI * 2); ctx.fill();

  // Class weapon / emblem
  ctx.lineCap = 'round';
  if (unit.cls === 'knight' || unit.cls === 'warlord') {
    // Sword + shield
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(cx + 13 * scale, y + 6 * scale); ctx.lineTo(cx + 24 * scale, y - 18 * scale); ctx.stroke();
    ctx.strokeStyle = '#8a5f2c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + 10 * scale, y + 10 * scale); ctx.lineTo(cx + 14 * scale, y + 4 * scale); ctx.stroke();
    ctx.fillStyle = unit.side === 'hero' ? '#274a75' : '#4a1430';
    ctx.beginPath();
    ctx.moveTo(cx - 20 * scale, y - 8 * scale);
    ctx.lineTo(cx - 7 * scale, y - 8 * scale);
    ctx.lineTo(cx - 7 * scale, y + 8 * scale);
    ctx.quadraticCurveTo(cx - 13.5 * scale, y + 17 * scale, cx - 20 * scale, y + 8 * scale);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = cls.trim; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = cls.trim;
    ctx.beginPath(); ctx.arc(cx - 13.5 * scale, y + 1 * scale, 3.2, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'archer' || unit.cls === 'crossbow') {
    // Bow arc + string + arrow
    ctx.strokeStyle = '#6d4a22'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(cx + 14 * scale, y - 2 * scale, 17 * scale, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.4;
    const topX = cx + 14 * scale + Math.cos(-1.25) * 17 * scale;
    const topY = y - 2 * scale + Math.sin(-1.25) * 17 * scale;
    const botY = y - 2 * scale + Math.sin(1.25) * 17 * scale;
    ctx.beginPath(); ctx.moveTo(topX, topY); ctx.lineTo(topX, botY); ctx.stroke();
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx + 6 * scale, y - 2 * scale); ctx.lineTo(cx + 30 * scale, y - 2 * scale); ctx.stroke();
  } else if (unit.cls === 'pyromancer') {
    // Staff with ember orb
    ctx.strokeStyle = '#4a3419'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(cx + 15 * scale, y + 20 * scale); ctx.lineTo(cx + 19 * scale, y - 24 * scale); ctx.stroke();
    const pulse = 6.5 + Math.sin(time * 5 + unit.uid) * 1.6;
    const orb = ctx.createRadialGradient(cx + 19 * scale, y - 28 * scale, 1, cx + 19 * scale, y - 28 * scale, pulse + 5);
    orb.addColorStop(0, '#fff3c0');
    orb.addColorStop(0.45, '#ff9a3f');
    orb.addColorStop(1, 'rgba(200,60,20,0)');
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(cx + 19 * scale, y - 28 * scale, pulse + 5, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'cleric') {
    // Mace + sun emblem
    ctx.strokeStyle = '#6d4a22'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx + 12 * scale, y + 12 * scale); ctx.lineTo(cx + 22 * scale, y - 10 * scale); ctx.stroke();
    ctx.fillStyle = '#c9cfd8';
    ctx.beginPath(); ctx.arc(cx + 23 * scale, y - 13 * scale, 6 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a626e'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#e8a91c';
    ctx.beginPath(); ctx.arc(cx, y + 2 * scale, 5, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'brute') {
    // Huge axe
    ctx.strokeStyle = '#4a3419'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(cx + 12 * scale, y + 18 * scale); ctx.lineTo(cx + 26 * scale, y - 20 * scale); ctx.stroke();
    ctx.fillStyle = '#aeb8c4';
    ctx.beginPath();
    ctx.moveTo(cx + 26 * scale, y - 26 * scale);
    ctx.quadraticCurveTo(cx + 40 * scale, y - 14 * scale, cx + 27 * scale, y - 2 * scale);
    ctx.quadraticCurveTo(cx + 30 * scale, y - 14 * scale, cx + 26 * scale, y - 26 * scale);
    ctx.fill();
    ctx.strokeStyle = '#5a626e'; ctx.lineWidth = 1.8; ctx.stroke();
  } else {
    // Raider twin blades
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(cx + 12 * scale, y + 8 * scale); ctx.lineTo(cx + 25 * scale, y - 8 * scale); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 12 * scale, y + 8 * scale); ctx.lineTo(cx - 25 * scale, y - 8 * scale); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * (1 + amount))));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * (1 + amount))));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * (1 + amount))));
  return `rgb(${r},${g},${b})`;
}

function drawUnit(ctx, state, unit, time, selected) {
  const cx = (unit.px + 0.5) * TILE;
  const cy = (unit.py + 0.5) * TILE;
  const spent = unit.side === 'hero' && state.phase === 'player' && unit.acted;

  // Team base ring
  ctx.beginPath();
  ctx.ellipse(cx, cy + 24, 24, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = unit.side === 'hero' ? 'rgba(58,109,176,0.85)' : 'rgba(168,52,32,0.88)';
  ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? '#bcd8ff' : '#ffc4a8';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (selected) {
    const pulse = 27 + Math.sin(time * 4.5) * 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 24, pulse, 11, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    // Selection chevrons
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 44 + Math.sin(time * 4.5) * 2.5);
    ctx.lineTo(cx + 9, cy - 44 + Math.sin(time * 4.5) * 2.5);
    ctx.lineTo(cx, cy - 34 + Math.sin(time * 4.5) * 2.5);
    ctx.closePath(); ctx.fill();
  }

  ctx.save();
  if (spent) ctx.globalAlpha = 0.55;
  if (!unit.alive) ctx.globalAlpha = Math.max(0, unit.koFade);
  if (unit.flash > 0) {
    ctx.shadowColor = 'rgba(255,80,50,0.95)';
    ctx.shadowBlur = 18;
  }
  drawFigure(ctx, unit, cx, cy, time);
  ctx.restore();

  if (unit.shield > 0 && unit.alive) {
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 30, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(140,200,255,0.85)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!unit.alive) {
    ctx.fillStyle = 'rgba(20,8,4,0.75)';
    roundRect(ctx, cx - 22, cy - 12, 44, 20, 6); ctx.fill();
    ctx.fillStyle = '#ffb37a';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('FALLEN', cx, cy + 3);
    return;
  }

  // Name plate + HP bar
  const label = unit.name;
  ctx.font = 'bold 13px Georgia, serif';
  const w = Math.max(46, ctx.measureText(label).width + 14);
  ctx.fillStyle = unit.side === 'hero' ? 'rgba(18,38,64,0.88)' : 'rgba(58,18,10,0.88)';
  roundRect(ctx, cx - w / 2, cy - 52, w, 17, 5); ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? '#6f9fd6' : '#d98a6f';
  ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#fff7e0';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - 39.5);

  const barW = 52;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(20,10,4,0.85)';
  roundRect(ctx, cx - barW / 2 - 1.5, cy + 29, barW + 3, 10, 4); ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#5fc24a' : frac > 0.28 ? '#e8b93f' : '#e04a2a';
  if (frac > 0) {
    roundRect(ctx, cx - barW / 2, cy + 30.5, barW * frac, 7, 3); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10.5px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 3;
  ctx.fillText(`${unit.hp}/${unit.maxHp}`, cx, cy + 38.5);
  ctx.shadowBlur = 0;
}

export function drawBoard(ctx, state, view, time) {
  ctx.clearRect(0, 0, COLS * TILE, ROWS * TILE);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, state, x, y, time);
  }

  const selected = state.units.find((u) => u.uid === state.selectedUid && u.alive);
  const showHighlights = state.phase === 'player' && selected && selected.side === 'hero' && !state.busy;

  if (showHighlights && state.abilityArmed) {
    const tiles = abilityTiles(state, selected);
    for (const k of tiles) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(200,110,255,0.4)';
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#e0b0ff';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
    }
  } else if (showHighlights && !selected.acted) {
    if (!selected.moved) {
      const reach = reachableTiles(state, selected);
      for (const tile of reach.values()) {
        if (tile.x === selected.x && tile.y === selected.y) continue;
        ctx.fillStyle = 'rgba(64,140,255,0.34)';
        ctx.fillRect(tile.x * TILE + 2, tile.y * TILE + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(160,205,255,0.85)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(tile.x * TILE + 3, tile.y * TILE + 3, TILE - 6, TILE - 6);
        ctx.fillStyle = 'rgba(230,244,255,0.9)';
        ctx.beginPath();
        ctx.arc((tile.x + 0.5) * TILE, (tile.y + 0.5) * TILE, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Attackable enemies get a red frame + crossed-swords marker.
    for (const foe of attackTargets(state, selected)) {
      const px = foe.x * TILE;
      const py = foe.y * TILE;
      ctx.fillStyle = 'rgba(230,50,30,0.3)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ff5a3c';
      ctx.lineWidth = 3.2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = '#ffe2d4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px + 9, py + 9); ctx.lineTo(px + 21, py + 21);
      ctx.moveTo(px + 21, py + 9); ctx.lineTo(px + 9, py + 21);
      ctx.stroke();
    }
  }

  // Hover / keyboard cursor
  const cursor = view.hoverTile || state.cursor;
  if (cursor) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(cursor.x * TILE + 1.5, cursor.y * TILE + 1.5, TILE - 3, TILE - 3);
    const occupant = unitAt(state, cursor.x, cursor.y);
    if (occupant && occupant.side === 'enemy' && state.phase === 'player') {
      ctx.fillStyle = 'rgba(230,50,30,0.16)';
      ctx.fillRect(cursor.x * TILE + 2, cursor.y * TILE + 2, TILE - 4, TILE - 4);
    }
  }

  // Effects under units (blast, rings)
  for (const fx of state.effects) {
    const cx = (fx.x + 0.5) * TILE;
    const cy = (fx.y + 0.5) * TILE;
    const p = Math.min(1, fx.t / 0.7);
    if (fx.type === 'blast') {
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 108);
      grad.addColorStop(0, `rgba(255,240,190,${0.95 * (1 - p)})`);
      grad.addColorStop(0.45, `rgba(255,130,50,${0.8 * (1 - p)})`);
      grad.addColorStop(1, 'rgba(180,50,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, 108, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255,190,110,${1 - p})`;
      ctx.lineWidth = 5;
      ctx.strokeRect((fx.x - 1) * TILE + 3, (fx.y - 1) * TILE + 3, TILE * 3 - 6, TILE * 3 - 6);
    } else if (fx.type === 'ring') {
      ctx.beginPath();
      ctx.arc(cx, cy, 14 + p * 44, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (fx.type === 'slash') {
      ctx.save();
      ctx.translate(cx, cy - 6);
      ctx.rotate(-0.7 + p * 1.5);
      ctx.strokeStyle = `rgba(255,255,255,${1 - p})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 30, -0.9, 0.9);
      ctx.stroke();
      ctx.restore();
    } else if (fx.type === 'arrow') {
      const sx = (fx.fromX + 0.5) * TILE;
      const sy = (fx.fromY + 0.5) * TILE - 8;
      const tx = cx;
      const ty = cy - 10;
      const ax = sx + (tx - sx) * p;
      const ay = sy + (ty - sy) * p - Math.sin(p * Math.PI) * 26;
      ctx.strokeStyle = '#f3e5c8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax - (tx - sx) * 0.08, ay - (ty - sy) * 0.08 + 4);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ax, ay, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Units sorted by row so lower figures overlap correctly.
  const ordered = state.units.slice().sort((a, b) => a.py - b.py);
  for (const unit of ordered) {
    if (!unit.alive && unit.koFade <= 0) continue;
    drawUnit(ctx, state, unit, time, selected && unit.uid === selected.uid);
  }

  // Floating damage / heal numbers
  for (const floater of state.floaters) {
    const p = floater.t / floater.life;
    const cx = (floater.x + 0.5) * TILE;
    const cy = floater.y * TILE + 6 - p * 46;
    ctx.globalAlpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
    ctx.font = `bold ${floater.big ? 30 : 23}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(20,8,2,0.92)';
    ctx.strokeText(floater.text, cx, cy);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, cx, cy);
    ctx.globalAlpha = 1;
  }

  // Soft vignette for depth
  const vignette = ctx.createRadialGradient(360, 288, 300, 360, 288, 560);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(10,4,0,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
}

export function tickVisuals(state, dt) {
  for (const unit of state.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt);
    if (!unit.alive && unit.koFade > 0) unit.koFade = Math.max(0, unit.koFade - dt * 0.55);
  }
  for (const floater of state.floaters) floater.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  for (const fx of state.effects) fx.t += dt;
  state.effects = state.effects.filter((fx) => fx.t < 0.75);
}
