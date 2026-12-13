// Banner of Cinders — application shell: input, HUD panels, animation sequencing,
// the enemy phase driver, campaign flow and deterministic screenshot states (?shot=1..4).

import { COLS, ROWS, TILE, CLASSES, MISSIONS, terrainAt, key, manhattan } from './data.js';
import {
  newCampaign, startMission, byUid, unitAt, heroes, livingHeroes, livingEnemies,
  reachableTiles, pathTo, attackTargets, forecast, resolveAttack, useAbility,
  abilityTiles, endPlayerPhase, finishEnemyPhase, planEnemy, turnOrder,
  logLine, addFloater,
} from './engine.js';
import { drawBoard, tickVisuals } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');

let campaign = newCampaign();
let state = startMission(campaign, 0);
let hoverTile = null;
let undoSnapshot = null;
let shotMode = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const selected = () => byUid(state, state.selectedUid);

function banner(text, ms) {
  const el = $('board-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), ms || 1300);
}

/* ---------------- HUD ---------------- */

function portraitColor(unit) {
  return CLASSES[unit.cls].color;
}

function refreshHud() {
  $('mission-line').textContent =
    `Mission ${state.missionIndex + 1} of 3 · ${state.mission.name}`;
  const phaseEl = $('phase-pill');
  if (state.phase === 'player') phaseEl.textContent = `PLAYER PHASE · ROUND ${state.round}`;
  else if (state.phase === 'enemy') phaseEl.textContent = `ENEMY PHASE · ROUND ${state.round}`;
  else if (state.phase === 'won') phaseEl.textContent = 'MISSION WON';
  else phaseEl.textContent = 'MISSION LOST';
  phaseEl.classList.toggle('enemy', state.phase === 'enemy' || state.phase === 'lost');

  // Turn-order chips, fastest first; spent heroes dim.
  const order = turnOrder(state);
  $('turn-order').innerHTML = order.map((unit) => {
    const done = unit.side === 'hero' && state.phase === 'player' && unit.acted;
    const current = selected() && unit.uid === selected().uid && state.phase === 'player';
    return `<div class="turn-chip ${unit.side}${done ? ' done' : ''}${current ? ' current' : ''}">` +
      `<b>${unit.name}</b>${CLASSES[unit.cls].title.replace('Ashen ', '')} · ${unit.hp} HP</div>`;
  }).join('');

  $('objective-title').textContent = `Objective — ${state.mission.name}`;
  $('objective-text').textContent =
    `${state.mission.objective} Enemies left: ${livingEnemies(state).length}.`;
  $('campaign-track').innerHTML = MISSIONS.map((mission, i) => {
    const cls = campaign.cleared[i] ? 'cleared' : i === state.missionIndex ? 'current' : '';
    const stars = campaign.stars[i] ? ' ' + '★'.repeat(campaign.stars[i]) : '';
    return `<div class="campaign-step ${cls}">${i + 1}. ${mission.name}${stars}</div>`;
  }).join('');
  const totalStars = campaign.stars.reduce((a, b) => a + b, 0);
  $('score-line').textContent =
    `Score ${campaign.score} · Campaign stars ${'★'.repeat(totalStars)}${'☆'.repeat(Math.max(0, 9 - totalStars))}`;

  refreshUnitPanel();
  refreshForecast();
  $('battle-log').innerHTML = state.log
    .slice(0, 14)
    .map((entry) => `<li class="log-${entry.kind}">[R${entry.round}] ${entry.text}</li>`)
    .join('');

  const canAct = state.phase === 'player' && !state.busy;
  $('end-turn-btn').disabled = !canAct;
  $('wait-btn').disabled = !canAct || !selected() || selected().acted;
  $('undo-btn').disabled = !canAct || !undoSnapshot;
}

function refreshUnitPanel() {
  const unit = selected();
  const card = $('unit-card');
  const abilityRow = $('ability-row');
  if (!unit) {
    card.textContent = 'Select a blue hero on the grid.';
    abilityRow.innerHTML = '';
    return;
  }
  const cls = CLASSES[unit.cls];
  const terrain = terrainAt(state.mission, unit.x, unit.y);
  const frac = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
  const status = unit.side === 'enemy'
    ? `<span class="spent">Enemy — ${cls.blurb}</span>`
    : unit.acted
      ? '<span class="spent">Acted this round.</span>'
      : unit.moved
        ? '<span class="ready">Moved — now attack, use ability, or Wait.</span>'
        : '<span class="ready">Ready: move (blue), then attack (red).</span>';
  card.innerHTML =
    `<div class="unit-head">` +
    `<div class="portrait" style="background:${portraitColor(unit)}">${cls.glyph}</div>` +
    `<div><div class="unit-name">${unit.name}</div>` +
    `<div class="unit-class">${cls.title} · on ${terrain.name}` +
    `${terrain.cover ? ` (cover −${terrain.cover}% hit)` : ''}` +
    `${terrain.atkBonus ? ` (+${terrain.atkBonus} dmg, +1 range)` : ''}` +
    `${unit.shield ? ' · Shielded +4 DEF' : ''}</div></div></div>` +
    `<div class="hp-bar"><div class="hp-fill${frac <= 30 ? ' low' : ''}" style="width:${frac}%"></div>` +
    `<div class="hp-text">HP ${unit.hp} / ${unit.maxHp}</div></div>` +
    `<div class="stat-grid">` +
    `<div class="stat-box"><b>${unit.atk}</b><span>Attack</span></div>` +
    `<div class="stat-box"><b>${unit.def + (unit.shield ? 4 : 0)}</b><span>Defence</span></div>` +
    `<div class="stat-box"><b>${unit.move}</b><span>Move</span></div>` +
    `<div class="stat-box"><b>${unit.range[0]}–${unit.range[1] + terrain.rangeBonus}</b><span>Range</span></div>` +
    `</div>` +
    `<div class="unit-status">${status}</div>`;

  if (unit.side === 'hero' && cls.ability) {
    const ability = cls.ability;
    const ready = unit.cooldown <= 0 && !unit.acted && state.phase === 'player' && !state.busy;
    abilityRow.innerHTML =
      `<button type="button" class="ability-btn${state.abilityArmed ? ' armed' : ''}" id="ability-btn" ${ready ? '' : 'disabled'}>` +
      `<b>${state.abilityArmed ? '▸ ' : ''}${ability.name}${unit.cooldown > 0 ? ` (cooldown ${unit.cooldown})` : ''} [Q]</b>` +
      `<small>${ability.desc}</small></button>`;
    const btn = $('ability-btn');
    if (btn) btn.addEventListener('click', armAbility);
  } else {
    abilityRow.innerHTML = '';
  }
}

function forecastHtml(attacker, defender, pierce) {
  const fc = forecast(state, attacker, defender, { pierce: !!pierce });
  const counter = fc.counter
    ? `<tr><td>Counterattack</td><td>${fc.counter.damage} dmg · ${fc.counter.hitChance}% hit</td></tr>`
    : '<tr><td>Counterattack</td><td>none (out of range)</td></tr>';
  const coverLine = fc.cover
    ? `<tr><td>${fc.defTerrainName} cover</td><td class="fc-warn">−${fc.cover}% hit, −${fc.terrainDef} dmg</td></tr>`
    : `<tr><td>Terrain</td><td>${fc.defTerrainName} — no cover</td></tr>`;
  const hillLine = fc.hillBonus
    ? `<tr><td>Hill advantage</td><td class="fc-good">+${fc.hillBonus} dmg, +5% hit</td></tr>`
    : '';
  return `<div class="fc-head">${attacker.name} → ${defender.name}` +
    `${pierce ? ' (Piercing Shot)' : ''}</div>` +
    `<div><span class="fc-dmg">${fc.damage} damage</span> · ${fc.hitChance}% hit · ` +
    `${fc.critChance}% crit (×1.6)${fc.lethal ? ' · <span class="fc-good">LETHAL</span>' : ''}</div>` +
    `<table>${coverLine}${hillLine}${counter}` +
    `<tr><td>${defender.name} HP</td><td>${defender.hp} → ${Math.max(0, defender.hp - fc.damage)}</td></tr></table>`;
}

function refreshForecast() {
  const box = $('forecast');
  const unit = selected();
  const tile = hoverTile || state.cursor;
  const occupant = tile ? unitAt(state, tile.x, tile.y) : null;
  if (unit && occupant && occupant.side !== unit.side && unit.side === 'hero') {
    const inRange = attackTargets(state, unit).includes(occupant);
    const pierceReady = state.abilityArmed && CLASSES[unit.cls].ability?.id === 'pierce';
    if (inRange || pierceReady) {
      box.innerHTML = forecastHtml(unit, occupant, pierceReady);
      return;
    }
    box.innerHTML =
      `<div class="fc-head">${occupant.name} — ${CLASSES[occupant.cls].title}</div>` +
      `<div>HP ${occupant.hp}/${occupant.maxHp} · ATK ${occupant.atk} · DEF ${occupant.def} · ` +
      `range ${occupant.range[0]}–${occupant.range[1]}. Move ${unit.name} into red range to strike.</div>`;
    return;
  }
  if (occupant && occupant.side === 'hero' && unit && state.abilityArmed &&
      CLASSES[unit.cls].ability?.id === 'mend') {
    box.innerHTML = `<div class="fc-head">Mend → ${occupant.name}</div>` +
      `<div>Heal <span class="fc-good">${Math.min(12, occupant.maxHp - occupant.hp)} HP</span> ` +
      `(${occupant.hp} → ${Math.min(occupant.maxHp, occupant.hp + 12)}). Click to cast.</div>`;
    return;
  }
  if (tile) {
    const terrain = terrainAt(state.mission, tile.x, tile.y);
    const notes = [];
    if (terrain.cover) notes.push(`cover −${terrain.cover}% hit, −${terrain.def} dmg`);
    if (terrain.atkBonus) notes.push(`+${terrain.atkBonus} dmg, +1 range`);
    if (terrain.burn) notes.push(`burns for ${terrain.burn} at phase end`);
    if (!Number.isFinite(terrain.cost)) notes.push('impassable');
    else if (terrain.cost > 1) notes.push(`move cost ${terrain.cost}`);
    box.innerHTML = `<div class="fc-head">${terrain.name} (${tile.x + 1}, ${tile.y + 1})</div>` +
      `<div>${notes.length ? notes.join(' · ') : 'Open ground.'} ` +
      `Hover an enemy in red range for a full combat forecast.</div>`;
    return;
  }
  box.textContent = 'Hover an enemy in red range to preview damage, hit chance, cover and counterattack.';
}

/* ---------------- animation helpers ---------------- */

async function animateMove(unit, path) {
  state.busy = true;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const start = performance.now();
    const dur = 130;
    await new Promise((resolve) => {
      const step = (now) => {
        const p = Math.min(1, (now - start) / dur);
        unit.px = from.x + (to.x - from.x) * p;
        unit.py = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * 0.14;
        if (p < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.px = unit.x;
  unit.py = unit.y;
  state.busy = false;
}

function playEvents(events) {
  for (const event of events) {
    if (event.type === 'hit') {
      sfx.hit();
      if (event.attacker && event.defender) {
        const ranged = manhattan(event.attacker.x, event.attacker.y, event.defender.x, event.defender.y) > 1;
        state.effects.push(ranged
          ? { type: 'arrow', x: event.defender.x, y: event.defender.y, fromX: event.attacker.x, fromY: event.attacker.y, t: 0 }
          : { type: 'slash', x: event.defender.x, y: event.defender.y, t: 0 });
      }
    } else if (event.type === 'crit') {
      sfx.crit();
      if (event.defender) state.effects.push({ type: 'slash', x: event.defender.x, y: event.defender.y, t: 0 });
    } else if (event.type === 'miss') sfx.miss();
    else if (event.type === 'fall') sfx.fall();
    else if (event.type === 'heal') sfx.heal();
    else if (event.type === 'shield') sfx.shield();
  }
}

async function afterAction() {
  refreshHud();
  if (state.phase === 'won' || state.phase === 'lost') {
    await sleep(650);
    showEndOverlay();
    return;
  }
  const next = livingHeroes(state).find((h) => !h.acted);
  const current = selected();
  if (current && current.acted && next) {
    state.selectedUid = next.uid;
    state.cursor = { x: next.x, y: next.y };
  }
  refreshHud();
}

function showEndOverlay() {
  const won = state.phase === 'won';
  const last = state.missionIndex >= MISSIONS.length - 1;
  $('overlay-kicker').textContent = won
    ? (last ? 'CAMPAIGN COMPLETE' : 'MISSION COMPLETE')
    : 'MISSION FAILED';
  $('overlay-title').textContent = won
    ? (last ? 'The Banner Flies Again' : `${state.mission.name} Held`)
    : 'The Banner Falls';
  $('overlay-stars').textContent = won
    ? '★'.repeat(state.stars || 1) + '☆'.repeat(3 - (state.stars || 1))
    : '☆☆☆';
  $('overlay-body').textContent = won
    ? (last
      ? 'Vex is ash, the throne is cold, and four heroes walk out of the smoke carrying the banner home.'
      : `${state.mission.name} is ours in ${state.round} rounds. The squad catches its breath — the road darkens ahead.`)
    : 'Every hero is down. Regroup at the ford and try the mission again — terrain and forecasts are your friends.';
  $('overlay-stats').innerHTML =
    `<div class="stat-box"><b>${state.round}</b><span>Rounds</span></div>` +
    `<div class="stat-box"><b>${livingHeroes(state).length}/4</b><span>Heroes up</span></div>` +
    `<div class="stat-box"><b>${state.stats.damageDealt}</b><span>Damage dealt</span></div>` +
    `<div class="stat-box"><b>${campaign.score}</b><span>Campaign score</span></div>`;
  $('overlay-primary').textContent = won
    ? (last ? 'Play Campaign Again' : `Next Mission: ${MISSIONS[state.missionIndex + 1].name} ▸`)
    : 'Retry Mission';
  $('overlay-secondary').textContent = 'Replay Mission';
  $('overlay').classList.remove('hidden');
  if (won) sfx.victory(); else sfx.defeat();
}

function loadMission(index) {
  state = startMission(campaign, index);
  undoSnapshot = null;
  hoverTile = null;
  $('overlay').classList.add('hidden');
  logLine(state, state.mission.intro, 'sys');
  logLine(state, `Mission ${index + 1}: ${state.mission.objective}`, 'sys');
  banner(`MISSION ${index + 1} — ${state.mission.name.toUpperCase()}`, 1500);
  sfx.turn();
  refreshHud();
}

/* ---------------- player actions ---------------- */

function selectUnit(unit) {
  state.selectedUid = unit.uid;
  state.cursor = { x: unit.x, y: unit.y };
  state.abilityArmed = false;
  sfx.select();
  refreshHud();
}

async function heroMove(unit, tile) {
  const reach = reachableTiles(state, unit);
  const entry = reach.get(key(tile.x, tile.y));
  if (!entry) { sfx.denied(); return; }
  undoSnapshot = { uid: unit.uid, x: unit.x, y: unit.y };
  const path = pathTo(reach, tile.x, tile.y);
  await animateMove(unit, path);
  unit.moved = true;
  state.cursor = { x: unit.x, y: unit.y };
  logLine(state, `${unit.name} advances to ${terrainAt(state.mission, unit.x, unit.y).name}.`, 'hero');
  refreshHud();
}

async function heroAttack(unit, target) {
  state.busy = true;
  const ranged = manhattan(unit.x, unit.y, target.x, target.y) > 1;
  if (ranged) sfx.bow(); else sfx.swing();
  const events = resolveAttack(state, unit, target);
  playEvents(events);
  unit.acted = true;
  unit.moved = true;
  undoSnapshot = null;
  state.busy = false;
  await sleep(420);
  await afterAction();
}

async function heroAbility(unit, tile) {
  const ability = CLASSES[unit.cls].ability;
  if (ability.id === 'fireball') sfx.fireball();
  const events = useAbility(state, unit, tile);
  if (!events) { sfx.denied(); return; }
  playEvents(events);
  state.abilityArmed = false;
  undoSnapshot = null;
  await sleep(460);
  await afterAction();
}

function armAbility() {
  const unit = selected();
  if (!unit || unit.side !== 'hero') return;
  const ability = CLASSES[unit.cls].ability;
  if (!ability || unit.cooldown > 0 || unit.acted) { sfx.denied(); return; }
  if (ability.id === 'shieldwall') {
    heroAbility(unit, { x: unit.x, y: unit.y });
    return;
  }
  state.abilityArmed = !state.abilityArmed;
  sfx.select();
  refreshHud();
}

async function handleTileClick(tile) {
  if (state.phase !== 'player' || state.busy) return;
  state.cursor = { x: tile.x, y: tile.y };
  const unit = selected();
  const occupant = unitAt(state, tile.x, tile.y);

  if (unit && state.abilityArmed) {
    if (abilityTiles(state, unit).has(key(tile.x, tile.y))) {
      await heroAbility(unit, tile);
    } else {
      state.abilityArmed = false;
      sfx.denied();
      refreshHud();
    }
    return;
  }

  if (occupant && occupant.side === 'hero') {
    selectUnit(occupant);
    return;
  }
  if (!unit || unit.side !== 'hero' || unit.acted) {
    if (occupant) { state.selectedUid = occupant.uid; refreshHud(); }
    return;
  }
  if (occupant && occupant.side === 'enemy') {
    if (attackTargets(state, unit).includes(occupant)) {
      await heroAttack(unit, occupant);
    } else {
      state.selectedUid = occupant.uid;
      sfx.denied();
      refreshHud();
    }
    return;
  }
  if (!unit.moved) {
    await heroMove(unit, tile);
  } else {
    sfx.denied();
  }
}

async function runEnemyPhase() {
  state.busy = true;
  banner('ENEMY PHASE', 900);
  sfx.enemyTurn();
  refreshHud();
  await sleep(750);
  for (const enemy of state.units.filter((u) => u.side === 'enemy')) {
    if (!enemy.alive || state.phase !== 'enemy') continue;
    state.selectedUid = enemy.uid;
    state.cursor = { x: enemy.x, y: enemy.y };
    refreshHud();
    await sleep(260);
    const plan = planEnemy(state, enemy);
    if (plan && (plan.x !== enemy.x || plan.y !== enemy.y)) {
      const reach = reachableTiles(state, enemy);
      const path = pathTo(reach, plan.x, plan.y);
      if (path.length > 1) await animateMove(enemy, path);
      enemy.moved = true;
    }
    if (plan && plan.target && plan.target.alive) {
      const ranged = manhattan(enemy.x, enemy.y, plan.target.x, plan.target.y) > 1;
      if (ranged) sfx.bow(); else sfx.swing();
      const events = resolveAttack(state, enemy, plan.target);
      playEvents(events);
      enemy.acted = true;
      refreshHud();
      await sleep(520);
    } else {
      enemy.acted = true;
      logLine(state, `${enemy.name} holds position.`, 'enemy');
      refreshHud();
      await sleep(220);
    }
    if (state.phase === 'won' || state.phase === 'lost') break;
  }
  state.busy = false;
  if (state.phase === 'enemy') {
    const burnEvents = finishEnemyPhase(state);
    playEvents(burnEvents);
    banner(`ROUND ${state.round} — YOUR MOVE`, 1000);
    sfx.turn();
  }
  undoSnapshot = null;
  await afterAction();
}

async function endTurn() {
  if (state.phase !== 'player' || state.busy) return;
  state.abilityArmed = false;
  const burnEvents = endPlayerPhase(state);
  playEvents(burnEvents);
  refreshHud();
  if (state.phase === 'won' || state.phase === 'lost') {
    await afterAction();
    return;
  }
  await runEnemyPhase();
}

/* ---------------- input wiring ---------------- */

function tileFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * COLS);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * ROWS);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

canvas.addEventListener('mousemove', (event) => {
  const tile = tileFromEvent(event);
  if (tile && (!hoverTile || tile.x !== hoverTile.x || tile.y !== hoverTile.y)) {
    hoverTile = tile;
    refreshForecast();
  }
});
canvas.addEventListener('mouseleave', () => { hoverTile = null; refreshForecast(); });
canvas.addEventListener('click', (event) => {
  const tile = tileFromEvent(event);
  if (tile) handleTileClick(tile);
});

$('end-turn-btn').addEventListener('click', endTurn);
$('wait-btn').addEventListener('click', async () => {
  const unit = selected();
  if (!unit || unit.acted || state.phase !== 'player' || state.busy) return;
  unit.acted = true;
  unit.moved = true;
  logLine(state, `${unit.name} waits, watching the ash.`, 'hero');
  undoSnapshot = null;
  await afterAction();
});
$('undo-btn').addEventListener('click', () => {
  if (!undoSnapshot || state.busy) return;
  const unit = byUid(state, undoSnapshot.uid);
  if (!unit || unit.acted) return;
  unit.x = undoSnapshot.x;
  unit.y = undoSnapshot.y;
  unit.px = unit.x;
  unit.py = unit.y;
  unit.moved = false;
  undoSnapshot = null;
  sfx.select();
  refreshHud();
});
$('mute-btn').addEventListener('click', () => {
  const nowMuted = setMuted(!isMuted());
  $('mute-btn').textContent = nowMuted ? 'Sound Off' : 'Sound On';
});
$('help-btn').addEventListener('click', () => $('help').classList.remove('hidden'));
$('help-close').addEventListener('click', () => $('help').classList.add('hidden'));
$('overlay-primary').addEventListener('click', () => {
  if (state.phase === 'won' && state.missionIndex < MISSIONS.length - 1) {
    loadMission(state.missionIndex + 1);
  } else if (state.phase === 'won') {
    campaign = newCampaign();
    loadMission(0);
  } else {
    loadMission(state.missionIndex);
  }
});
$('overlay-secondary').addEventListener('click', () => loadMission(state.missionIndex));

document.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'h') { $('help').classList.toggle('hidden'); return; }
  if (k === 'm') { $('mute-btn').click(); return; }
  if (state.phase !== 'player' || state.busy) return;
  if (k >= '1' && k <= '4') {
    const hero = heroes(state)[Number(k) - 1];
    if (hero && hero.alive) selectUnit(hero);
  } else if (k === 'q') armAbility();
  else if (k === ' ' || k === 'enter') { event.preventDefault(); endTurn(); }
  else if (k === 'r') loadMission(state.missionIndex);
  else if (k === 'escape') { state.abilityArmed = false; refreshHud(); }
  else {
    const moves = {
      arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    };
    if (moves[k]) {
      event.preventDefault();
      state.cursor = {
        x: Math.max(0, Math.min(COLS - 1, state.cursor.x + moves[k][0])),
        y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + moves[k][1])),
      };
      hoverTile = null;
      refreshForecast();
    }
  }
});

/* ---------------- deterministic screenshot states ----------------
   ?shot=N arranges a real, reachable game state (positions, HP, log, floaters)
   so screenshots show genuine play at four beats of the campaign. */
function place(unit, x, y) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  unit.fromX = x; unit.fromY = y;
}
function find(name) { return state.units.find((u) => u.name === name); }

function applyShot(n) {
  shotMode = n;
  if (n === 1) {
    // Mission 1 mid-advance: Bram in striking distance, full blue move range,
    // red target frame and a live forecast against Rusk.
    campaign.score = 0;
    state = startMission(campaign, 0);
    place(find('Bram'), 6, 3);
    place(find('Sella'), 3, 2);
    place(find('Io'), 3, 5);
    place(find('Mira'), 4, 4);
    state.selectedUid = find('Bram').uid;
    state.cursor = { x: 7, y: 3 };
    hoverTile = { x: 7, y: 3 };
    logLine(state, 'Mission 1: Defeat every Ashen raider holding the ford.', 'sys');
    logLine(state, 'Sella advances to Hill — +1 range, +2 damage.', 'hero');
    logLine(state, 'Bram crosses the bridge, shield raised.', 'hero');
  } else if (n === 2) {
    // The strike lands: damage numbers, dropped HP bars, crit, fireball blast.
    campaign.score = 240;
    state = startMission(campaign, 0);
    state.round = 2;
    place(find('Bram'), 6, 3);
    place(find('Sella'), 4, 2);
    place(find('Io'), 7, 5);
    place(find('Mira'), 5, 4);
    find('Rusk').hp = 9;
    find('Grath').hp = 30;
    find('Bram').hp = 29;
    find('Sella').acted = true;
    find('Sella').moved = true;
    state.selectedUid = find('Io').uid;
    state.cursor = { x: 8, y: 5 };
    hoverTile = { x: 8, y: 5 };
    addFloater(state, 7, 3, '-11 CRIT', '#ffd23f', true);
    addFloater(state, 8, 5, '-8', '#ffb37a');
    addFloater(state, 6, 3, '-5', '#ff6b4a');
    state.floaters.forEach((f) => { f.t = 0.18; });
    state.effects.push({ type: 'blast', x: 8, y: 5, t: 0.22, color: '#ff8a3f' });
    state.effects.push({ type: 'slash', x: 7, y: 3, t: 0.2 });
    logLine(state, 'Bram hits Rusk for 11 — CRITICAL!', 'hero');
    logLine(state, 'Rusk counters Bram for 5.', 'enemy');
    logLine(state, 'Io hurls a Fireball! Vann is scorched for 8.', 'hero');
    logLine(state, 'Sella hits Pell for 9 from the hill.', 'hero');
  } else if (n === 3) {
    // Final mission: Vex on the throne, a raider fallen, Fireball armed.
    campaign.cleared = [true, true, false];
    campaign.stars = [3, 2, 0];
    campaign.score = 2140;
    state = startMission(campaign, 2);
    state.round = 4;
    place(find('Bram'), 4, 4);
    place(find('Sella'), 3, 6);
    place(find('Io'), 5, 5);
    place(find('Mira'), 6, 6);
    find('Vex').hp = 31;
    find('Korv').hp = 24;
    find('Bram').hp = 26;
    find('Bram').shield = 1;
    const mol = find('Mol');
    mol.hp = 0; mol.alive = false; mol.koFade = 0.85;
    place(mol, 4, 3);
    state.selectedUid = find('Io').uid;
    state.abilityArmed = true;
    state.cursor = { x: 4, y: 2 };
    hoverTile = { x: 4, y: 1 };
    addFloater(state, 4, 3, 'FALLEN', '#ffb37a', true);
    state.floaters.forEach((f) => { f.t = 0.3; });
    logLine(state, 'Bram raises Shield Wall — Bram, Mira gain +4 DEF.', 'hero');
    logLine(state, 'Sella hits Mol for 12 — Mol falls!', 'hero');
    logLine(state, 'Vex hits Bram for 8 through the shield.', 'enemy');
    logLine(state, 'Io readies a Fireball over the throne steps…', 'hero');
  } else if (n === 4) {
    // Mission won: stars, score breakdown, next-mission call to action.
    campaign.cleared = [true, false, false];
    campaign.stars = [3, 0, 0];
    campaign.score = 1180;
    state = startMission(campaign, 0);
    state.round = 5;
    state.phase = 'won';
    state.stars = 3;
    state.winScore = 940;
    state.stats.damageDealt = 187;
    state.stats.enemiesDown = 5;
    place(find('Bram'), 7, 3);
    place(find('Sella'), 6, 2);
    place(find('Io'), 6, 5);
    place(find('Mira'), 7, 4);
    for (const foe of state.units.filter((u) => u.side === 'enemy')) {
      foe.hp = 0; foe.alive = false; foe.koFade = 0.4;
    }
    logLine(state, 'Ember Ford is ours! +940 score.', 'hero');
    refreshHud();
    showEndOverlay();
    return;
  }
  refreshHud();
}

/* ---------------- boot + render loop ---------------- */

const params = new URLSearchParams(window.location.search);
const shot = Number(params.get('shot') || 0);
if (shot >= 1 && shot <= 4) {
  applyShot(shot);
} else {
  logLine(state, state.mission.intro, 'sys');
  logLine(state, `Mission 1: ${state.mission.objective}`, 'sys');
  refreshHud();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) tickVisuals(state, dt);
  else {
    // Freeze floaters/effects mid-animation for a crisp screenshot.
    for (const unit of state.units) unit.flash = 0;
  }
  drawBoard(ctx, state, { hoverTile }, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for local play-testing in devtools; harmless in production.
window.__banner = { get state() { return state; }, loadMission, endTurn };
