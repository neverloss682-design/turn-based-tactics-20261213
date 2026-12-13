// Banner of Cinders — rules engine: movement BFS, combat forecast, abilities and enemy AI.
// Pure logic with no DOM access, so the renderer and the screenshot states share one truth.

import { COLS, ROWS, CLASSES, HEROES, MISSIONS, terrainAt, key, manhattan, clamp } from './data.js';

let uid = 1;

export function makeUnit(spec, side) {
  const cls = CLASSES[spec.cls];
  return {
    uid: uid++,
    id: spec.id || spec.name.toLowerCase(),
    name: spec.name,
    cls: spec.cls,
    side, // 'hero' | 'enemy'
    x: spec.x, y: spec.y,
    px: spec.x, py: spec.y, // render position (tiles, fractional while animating)
    hp: cls.hp, maxHp: cls.hp,
    atk: cls.atk, def: cls.def, move: cls.move,
    range: cls.range.slice(), hit: cls.hit, spd: cls.spd,
    moved: false, acted: false, alive: true,
    cooldown: 0, shield: 0, flash: 0, koFade: 0,
    fromX: spec.x, fromY: spec.y,
  };
}

export function newCampaign() {
  return { missionIndex: 0, score: 0, stars: [0, 0, 0], cleared: [false, false, false], kills: 0 };
}

export function startMission(campaign, index) {
  const mission = MISSIONS[index];
  const units = [];
  HEROES.forEach((hero, i) => {
    const [x, y] = mission.heroes[i];
    units.push(makeUnit({ ...hero, x, y }, 'hero'));
  });
  mission.enemies.forEach((enemy) => units.push(makeUnit(enemy, 'enemy')));
  return {
    campaign,
    missionIndex: index,
    mission,
    units,
    round: 1,
    phase: 'player', // 'player' | 'enemy' | 'won' | 'lost'
    selectedUid: units[0].uid,
    hover: null,
    cursor: { x: mission.heroes[0][0], y: mission.heroes[0][1] },
    abilityArmed: false,
    log: [],
    floaters: [],
    effects: [],
    busy: false,
    banner: null,
    stats: { damageDealt: 0, damageTaken: 0, heroesDown: 0, enemiesDown: 0 },
    rngState: 1234567 + index * 99991,
  };
}

// Deterministic-enough RNG so screenshot states and replays behave identically.
export function rand(state) {
  state.rngState = (state.rngState * 1103515245 + 12345) & 0x7fffffff;
  return state.rngState / 0x7fffffff;
}

export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const byUid = (state, id) => state.units.find((u) => u.uid === id) || null;
export const heroes = (state) => state.units.filter((u) => u.side === 'hero');
export const enemies = (state) => state.units.filter((u) => u.side === 'enemy');
export const livingHeroes = (state) => heroes(state).filter((u) => u.alive);
export const livingEnemies = (state) => enemies(state).filter((u) => u.alive);

export function logLine(state, text, kind) {
  state.log.unshift({ text, kind: kind || 'sys', round: state.round });
  if (state.log.length > 40) state.log.length = 40;
}

export function addFloater(state, x, y, text, color, big) {
  state.floaters.push({ x, y, text, color, big: !!big, t: 0, life: big ? 1.5 : 1.15 });
}

// Dijkstra over terrain costs. Enemy-occupied tiles block; ally tiles may be passed through
// but not stopped on. Returns Map key -> {x, y, cost, prev}.
export function reachableTiles(state, unit) {
  const out = new Map();
  const startKey = key(unit.x, unit.y);
  out.set(startKey, { x: unit.x, y: unit.y, cost: 0, prev: null });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > out.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const terrain = terrainAt(state.mission, nx, ny);
      if (!Number.isFinite(terrain.cost)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + terrain.cost;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      const known = out.get(k);
      if (!known || cost < known.cost) {
        out.set(k, { x: nx, y: ny, cost, prev: key(cur.x, cur.y) });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Cannot stop on any occupied tile except the start.
  for (const [k, tile] of [...out]) {
    if (k === startKey) continue;
    if (unitAt(state, tile.x, tile.y)) out.delete(k);
  }
  return out;
}

export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) {
    const tile = reach.get(k);
    if (!tile) return [];
    path.unshift({ x: tile.x, y: tile.y });
    k = tile.prev;
  }
  return path;
}

export function effectiveRange(state, unit) {
  const terrain = terrainAt(state.mission, unit.x, unit.y);
  return [unit.range[0], unit.range[1] + terrain.rangeBonus];
}

export function canAttackFrom(state, attacker, ax, ay, defender) {
  const terrain = terrainAt(state.mission, ax, ay);
  const maxRange = attacker.range[1] + terrain.rangeBonus;
  const dist = manhattan(ax, ay, defender.x, defender.y);
  return dist >= attacker.range[0] && dist <= maxRange;
}

export function attackTargets(state, unit, fromX, fromY) {
  const ax = fromX === undefined ? unit.x : fromX;
  const ay = fromY === undefined ? unit.y : fromY;
  const foes = unit.side === 'hero' ? livingEnemies(state) : livingHeroes(state);
  return foes.filter((foe) => canAttackFrom(state, unit, ax, ay, foe));
}

// Tiles a unit could strike after moving (for the red threat ring around a selection).
export function threatTiles(state, unit) {
  const tiles = new Set();
  const reach = unit.moved ? new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y }]]) : reachableTiles(state, unit);
  const [minR, maxR] = unit.range;
  for (const tile of reach.values()) {
    const bonus = terrainAt(state.mission, tile.x, tile.y).rangeBonus;
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const dist = manhattan(tile.x, tile.y, x, y);
        if (dist >= minR && dist <= maxR + bonus) tiles.add(key(x, y));
      }
    }
  }
  return tiles;
}

// The forecast panel and the real resolution share this math, so preview never lies.
export function forecast(state, attacker, defender, opts) {
  const options = opts || {};
  const atkTerrain = terrainAt(state.mission, attacker.x, attacker.y);
  const defTerrain = terrainAt(state.mission, defender.x, defender.y);
  const pierce = !!options.pierce;
  const cover = pierce ? 0 : defTerrain.cover;
  const terrainDef = pierce ? 0 : defTerrain.def;
  const shieldDef = pierce ? 0 : (defender.shield > 0 ? 4 : 0);
  const hillBonus = atkTerrain.atkBonus;
  const damage = Math.max(1, attacker.atk + hillBonus - defender.def - terrainDef - shieldDef);
  const hitChance = clamp(attacker.hit - cover + (hillBonus ? 5 : 0), 5, 100);
  const critChance = 12;
  let counter = null;
  if (!options.noCounter && defender.alive && canAttackFrom(state, defender, defender.x, defender.y, attacker)) {
    const back = forecast(state, defender, attacker, { noCounter: true });
    counter = { damage: back.damage, hitChance: back.hitChance };
  }
  return {
    damage, hitChance, critChance, cover, terrainDef, shieldDef, hillBonus,
    defTerrainName: defTerrain.name, atkTerrainName: atkTerrain.name,
    lethal: damage >= defender.hp, counter,
  };
}

function applyDamage(state, target, amount, sourceSide) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 0.35;
  if (sourceSide === 'hero') state.stats.damageDealt += amount;
  if (target.side === 'hero') state.stats.damageTaken += amount;
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    target.koFade = 1;
    if (target.side === 'enemy') {
      state.stats.enemiesDown++;
      state.campaign.kills++;
      state.campaign.score += target.cls === 'warlord' ? 500 : 120;
    } else {
      state.stats.heroesDown++;
    }
    logLine(state, `${target.name} falls!`, target.side === 'enemy' ? 'hero' : 'enemy');
    return true;
  }
  return false;
}

// Resolves one attack (and a possible counter). Returns an event list for animation/sound.
export function resolveAttack(state, attacker, defender, opts) {
  const options = opts || {};
  const fc = forecast(state, attacker, defender, options);
  const events = [];
  const roll = Math.floor(rand(state) * 100);
  if (roll >= fc.hitChance) {
    const why = fc.cover > 0 ? ` — ${fc.defTerrainName} cover (${fc.cover}% ) turned the blow` : '';
    logLine(state, `${attacker.name} attacks ${defender.name} and misses${why}.`, attacker.side);
    addFloater(state, defender.x, defender.y, 'MISS', '#e8e2d0');
    events.push({ type: 'miss', attacker, defender });
  } else {
    const crit = Math.floor(rand(state) * 100) < fc.critChance;
    const damage = crit ? Math.ceil(fc.damage * 1.6) : fc.damage;
    const killed = applyDamage(state, defender, damage, attacker.side);
    logLine(
      state,
      `${attacker.name} hits ${defender.name} for ${damage}${crit ? ' — CRITICAL!' : ''}` +
        (fc.cover ? ` (through ${fc.defTerrainName} cover)` : '') + '.',
      attacker.side,
    );
    addFloater(state, defender.x, defender.y, crit ? `-${damage} CRIT` : `-${damage}`, crit ? '#ffd23f' : '#ff6b4a', crit);
    events.push({ type: crit ? 'crit' : 'hit', attacker, defender, damage, killed });
    if (killed) events.push({ type: 'fall', unit: defender });
  }
  if (!options.noCounter && defender.alive && fc.counter) {
    const counterEvents = resolveAttack(state, defender, attacker, { noCounter: true });
    for (const e of counterEvents) events.push({ ...e, counter: true });
  }
  checkEnd(state);
  return events;
}

export function useAbility(state, unit, targetTile) {
  const cls = CLASSES[unit.cls];
  if (!cls.ability || unit.cooldown > 0 || unit.acted) return null;
  const ability = cls.ability;
  const events = [];
  if (ability.id === 'shieldwall') {
    const allies = livingHeroes(state).filter(
      (ally) => manhattan(unit.x, unit.y, ally.x, ally.y) <= 1,
    );
    allies.forEach((ally) => { ally.shield = 1; });
    logLine(state, `${unit.name} raises Shield Wall — ${allies.map((a) => a.name).join(', ')} gain +4 DEF.`, 'hero');
    addFloater(state, unit.x, unit.y, 'SHIELD WALL', '#9fd0ff', true);
    state.effects.push({ type: 'ring', x: unit.x, y: unit.y, t: 0, color: '#9fd0ff' });
    events.push({ type: 'shield', unit });
  } else if (ability.id === 'pierce') {
    const target = targetTile && unitAt(state, targetTile.x, targetTile.y);
    if (!target || target.side !== 'enemy') return null;
    if (manhattan(unit.x, unit.y, target.x, target.y) > 4) return null;
    logLine(state, `${unit.name} looses a Piercing Shot at ${target.name}, ignoring cover.`, 'hero');
    events.push(...resolveAttack(state, unit, target, { pierce: true }));
  } else if (ability.id === 'fireball') {
    if (!targetTile) return null;
    if (manhattan(unit.x, unit.y, targetTile.x, targetTile.y) > 3) return null;
    logLine(state, `${unit.name} hurls a Fireball!`, 'hero');
    state.effects.push({ type: 'blast', x: targetTile.x, y: targetTile.y, t: 0, color: '#ff8a3f' });
    const victims = state.units.filter(
      (u) => u.alive && Math.abs(u.x - targetTile.x) <= 1 && Math.abs(u.y - targetTile.y) <= 1,
    );
    for (const victim of victims) {
      const killed = applyDamage(state, victim, 8, 'hero');
      addFloater(state, victim.x, victim.y, '-8', '#ffb37a');
      logLine(state, `Fireball scorches ${victim.name} for 8.`, 'hero');
      events.push({ type: 'hit', attacker: unit, defender: victim, damage: 8, killed });
      if (killed) events.push({ type: 'fall', unit: victim });
    }
    if (!victims.length) logLine(state, 'The Fireball bursts on empty ground.', 'sys');
  } else if (ability.id === 'mend') {
    const target = targetTile && unitAt(state, targetTile.x, targetTile.y);
    if (!target || target.side !== 'hero' || !target.alive) return null;
    if (manhattan(unit.x, unit.y, target.x, target.y) > 3) return null;
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed;
    logLine(state, `${unit.name} mends ${target.name} for ${healed} HP.`, 'hero');
    addFloater(state, target.x, target.y, `+${healed}`, '#8fe388', true);
    state.effects.push({ type: 'ring', x: target.x, y: target.y, t: 0, color: '#8fe388' });
    events.push({ type: 'heal', unit, target });
  } else {
    return null;
  }
  unit.cooldown = ability.cooldown;
  unit.acted = true;
  unit.moved = true;
  checkEnd(state);
  return events;
}

export function abilityTiles(state, unit) {
  const cls = CLASSES[unit.cls];
  const tiles = new Set();
  if (!cls.ability || unit.cooldown > 0 || unit.acted) return tiles;
  const id = cls.ability.id;
  if (id === 'shieldwall') {
    tiles.add(key(unit.x, unit.y));
  } else if (id === 'pierce') {
    for (const foe of livingEnemies(state)) {
      if (manhattan(unit.x, unit.y, foe.x, foe.y) <= 4) tiles.add(key(foe.x, foe.y));
    }
  } else if (id === 'fireball') {
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        if (manhattan(unit.x, unit.y, x, y) <= 3) tiles.add(key(x, y));
      }
    }
  } else if (id === 'mend') {
    for (const ally of livingHeroes(state)) {
      if (manhattan(unit.x, unit.y, ally.x, ally.y) <= 3 && ally.hp < ally.maxHp) {
        tiles.add(key(ally.x, ally.y));
      }
    }
  }
  return tiles;
}

function emberBurn(state, side) {
  const events = [];
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== side) continue;
    const terrain = terrainAt(state.mission, unit.x, unit.y);
    if (terrain.burn) {
      const killed = applyDamage(state, unit, terrain.burn, side === 'hero' ? 'enemy' : 'hero');
      logLine(state, `${unit.name} burns on the embers for ${terrain.burn}.`, 'sys');
      addFloater(state, unit.x, unit.y, `-${terrain.burn}`, '#ff8a3f');
      events.push({ type: 'hit', defender: unit, damage: terrain.burn, killed });
      if (killed) events.push({ type: 'fall', unit });
    }
  }
  return events;
}

export function beginPlayerPhase(state) {
  state.phase = 'player';
  for (const hero of heroes(state)) {
    hero.moved = false;
    hero.acted = false;
    hero.shield = 0;
    if (hero.cooldown > 0) hero.cooldown--;
  }
  const first = livingHeroes(state).find((h) => !h.acted) || livingHeroes(state)[0];
  if (first) state.selectedUid = first.uid;
  logLine(state, `Round ${state.round} — your move, Commander.`, 'sys');
}

export function endPlayerPhase(state) {
  const events = emberBurn(state, 'hero');
  state.phase = 'enemy';
  for (const enemy of enemies(state)) {
    enemy.moved = false;
    enemy.acted = false;
    enemy.shield = 0;
  }
  logLine(state, 'The Ashen host moves…', 'enemy');
  checkEnd(state);
  return events;
}

export function finishEnemyPhase(state) {
  const events = emberBurn(state, 'enemy');
  state.round++;
  checkEnd(state);
  if (state.phase === 'enemy') beginPlayerPhase(state);
  return events;
}

// One enemy activation: choose the destination + target pair with the best expected value,
// preferring kills, wounded heroes, cover and hills, and avoiding ember tiles.
export function planEnemy(state, enemy) {
  const reach = reachableTiles(state, enemy);
  let best = null;
  const consider = (x, y, target) => {
    const terrain = terrainAt(state.mission, x, y);
    let score = -manhattan(x, y, nearestHero(state, x, y)?.x ?? x, nearestHero(state, x, y)?.y ?? y) * 1.4;
    score += terrain.cover * 0.16 + terrain.def * 2.2 + terrain.atkBonus * 2.5;
    if (terrain.burn) score -= 14;
    if (target) {
      const ghost = { ...enemy, x, y };
      const fc = forecast(state, ghost, target);
      const expected = (fc.damage * fc.hitChance) / 100;
      score += 40 + expected * 4;
      if (fc.lethal && fc.hitChance >= 55) score += 60;
      score += (1 - target.hp / target.maxHp) * 16;
      if (target.cls === 'cleric') score += 7;
      if (target.cls === 'pyromancer') score += 5;
      if (fc.counter) score -= (fc.counter.damage * fc.counter.hitChance) / 100 * 2.2;
    }
    if (!best || score > best.score) best = { x, y, target, score };
  };
  for (const tile of reach.values()) {
    const targets = attackTargets(state, enemy, tile.x, tile.y);
    if (targets.length) {
      for (const target of targets) consider(tile.x, tile.y, target);
    } else {
      consider(tile.x, tile.y, null);
    }
  }
  return best;
}

function nearestHero(state, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const hero of livingHeroes(state)) {
    const dist = manhattan(x, y, hero.x, hero.y);
    if (dist < bestDist) { bestDist = dist; best = hero; }
  }
  return best;
}

export function checkEnd(state) {
  if (state.phase === 'won' || state.phase === 'lost') return state.phase;
  if (livingEnemies(state).length === 0) {
    state.phase = 'won';
    const idx = state.missionIndex;
    const speedBonus = Math.max(0, (state.mission.par + 3 - state.round) * 60);
    const survivorBonus = livingHeroes(state).length * 100;
    const hpBonus = livingHeroes(state).reduce((sum, h) => sum + h.hp, 0) * 2;
    state.winScore = 400 + speedBonus + survivorBonus + hpBonus;
    state.campaign.score += state.winScore;
    let stars = 1;
    if (state.round <= state.mission.par + 2) stars++;
    if (state.stats.heroesDown === 0 && state.round <= state.mission.par + 1) stars++;
    state.stars = stars;
    state.campaign.stars[idx] = Math.max(state.campaign.stars[idx], stars);
    state.campaign.cleared[idx] = true;
    logLine(state, `${state.mission.name} is ours! +${state.winScore} score.`, 'hero');
  } else if (livingHeroes(state).length === 0) {
    state.phase = 'lost';
    logLine(state, 'The Banner falls…', 'enemy');
  }
  return state.phase;
}

export function turnOrder(state) {
  return state.units
    .filter((u) => u.alive)
    .slice()
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'hero' ? -1 : 1));
}
