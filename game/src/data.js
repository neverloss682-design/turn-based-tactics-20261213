// Banner of Cinders — static game data: terrain, classes, heroes and the three campaign maps.
// Everything here is original content authored for this entry; no external assets are loaded.

export const COLS = 10;
export const ROWS = 8;
export const TILE = 72;

// Terrain codes used by the mission maps below.
// cost: movement points to enter (Infinity = blocked). cover: hit-chance penalty for attackers
// shooting a unit standing here. def: flat damage reduction. rangeBonus/atkBonus: hill advantage.
export const TERRAIN = {
  '.': { name: 'Plain', cost: 1, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#5d7040', dark: '#4c5e34', light: '#6d814c' },
  'r': { name: 'Road', cost: 1, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#b49b6d', dark: '#9c855a', light: '#c6ae82' },
  'f': { name: 'Forest', cost: 2, cover: 30, def: 2, rangeBonus: 0, atkBonus: 0, base: '#2e5d33', dark: '#22482a', light: '#3a6e40' },
  'h': { name: 'Hill', cost: 2, cover: 10, def: 1, rangeBonus: 1, atkBonus: 2, base: '#9a7b4a', dark: '#7f6539', light: '#b08f58' },
  '~': { name: 'Water', cost: Infinity, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#2c5f8a', dark: '#214a6d', light: '#3a74a6' },
  '#': { name: 'Wall', cost: Infinity, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#6b6259', dark: '#524b43', light: '#7f766b' },
  'e': { name: 'Ember', cost: 1, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#8a3a1a', dark: '#6d2c12', light: '#a84a22', burn: 3 },
  'B': { name: 'Bridge', cost: 1, cover: 0, def: 0, rangeBonus: 0, atkBonus: 0, base: '#8a6a42', dark: '#6f5433', light: '#9c7a4e' },
};

// Hero and enemy classes. range is [min, max] in Manhattan tiles; spd decides turn-order chips.
export const CLASSES = {
  knight: {
    title: 'Knight', glyph: 'K', hp: 34, atk: 11, def: 4, move: 4, range: [1, 1], hit: 90, spd: 5,
    color: '#3a6db0', trim: '#ffd98c',
    ability: { id: 'shieldwall', name: 'Shield Wall', cooldown: 3, desc: 'Self + adjacent allies gain +4 DEF until next round.' },
    blurb: 'Front-line wall of the Banner. Slow, near-unbreakable.',
  },
  archer: {
    title: 'Archer', glyph: 'A', hp: 22, atk: 9, def: 1, move: 5, range: [2, 3], hit: 85, spd: 8,
    color: '#3f8f4e', trim: '#e8f3c8',
    ability: { id: 'pierce', name: 'Piercing Shot', cooldown: 2, desc: 'Range 4 shot that ignores cover and defence.' },
    blurb: 'Longbow of the ford watch. Deadly from a hill, fragile up close.',
  },
  pyromancer: {
    title: 'Pyromancer', glyph: 'P', hp: 20, atk: 10, def: 0, move: 4, range: [1, 2], hit: 82, spd: 6,
    color: '#c94f1d', trim: '#ffe2a8',
    ability: { id: 'fireball', name: 'Fireball', cooldown: 3, desc: '3x3 blast at range 3: 8 damage to every unit inside.' },
    blurb: 'Carries the last ember of the old banner. Area denial incarnate.',
  },
  cleric: {
    title: 'Cleric', glyph: 'C', hp: 24, atk: 7, def: 2, move: 4, range: [1, 2], hit: 88, spd: 7,
    color: '#d8c690', trim: '#7e2413',
    ability: { id: 'mend', name: 'Mend', cooldown: 2, desc: 'Heal an ally within 3 tiles for 12 HP.' },
    blurb: 'Keeps the squad standing. Her mace is not ceremonial.',
  },
  raider: {
    title: 'Ashen Raider', glyph: 'R', hp: 20, atk: 8, def: 1, move: 5, range: [1, 1], hit: 82, spd: 7,
    color: '#6d3a2a', trim: '#e0a35f',
    ability: null, blurb: 'Fast ash-blade skirmisher.',
  },
  crossbow: {
    title: 'Ashen Crossbow', glyph: 'X', hp: 17, atk: 8, def: 0, move: 4, range: [2, 3], hit: 80, spd: 6,
    color: '#5a4a3a', trim: '#c9b18a',
    ability: null, blurb: 'Picks at heroes from behind the line.',
  },
  brute: {
    title: 'Cinder Brute', glyph: 'B', hp: 38, atk: 12, def: 3, move: 3, range: [1, 1], hit: 78, spd: 3,
    color: '#7e2b16', trim: '#ffb37a',
    ability: null, blurb: 'A walking furnace door. Do not trade blows fairly.',
  },
  warlord: {
    title: 'Ashen Warlord', glyph: 'W', hp: 48, atk: 13, def: 4, move: 4, range: [1, 2], hit: 85, spd: 6,
    color: '#3a1430', trim: '#ff8a5f',
    ability: null, blurb: 'Vex, who burned the banner. End him.',
  },
};

export const HEROES = [
  { id: 'bram', name: 'Bram', cls: 'knight' },
  { id: 'sella', name: 'Sella', cls: 'archer' },
  { id: 'io', name: 'Io', cls: 'pyromancer' },
  { id: 'mira', name: 'Mira', cls: 'cleric' },
];

// Maps are 10 wide, 8 tall. Hero spawns and enemy spawns are listed per mission so the
// terrain art and the roster can be tuned independently.
export const MISSIONS = [
  {
    name: 'Ember Ford',
    objective: 'Defeat every Ashen raider holding the ford.',
    intro: 'Raiders burned the tollhouse at dawn. Take the bridge back.',
    par: 6,
    map: [
      '..f...~..f',
      '.f..h.~...',
      '....r.~.f.',
      'rr.r.BBrr.',
      '..f.r.~...',
      '.h..r.~.f.',
      '....r.~...',
      '..f...~.h.',
    ],
    heroes: [[1, 3], [0, 2], [0, 5], [1, 4]],
    enemies: [
      { name: 'Rusk', cls: 'raider', x: 7, y: 3 },
      { name: 'Vann', cls: 'raider', x: 8, y: 5 },
      { name: 'Pell', cls: 'crossbow', x: 9, y: 2 },
      { name: 'Odo', cls: 'raider', x: 8, y: 1 },
      { name: 'Grath', cls: 'brute', x: 9, y: 4 },
    ],
  },
  {
    name: 'Ruined Chapel',
    objective: 'Clear the chapel yard. Beware the ember pews.',
    intro: 'The chapel bell still rings for no one. Silence the garrison.',
    par: 7,
    map: [
      '.f..##..f.',
      '..f.#..#..',
      '.h..e..e..',
      '...r..r.f.',
      '.f.r..r...',
      '..er..re..',
      '.f.r..r.h.',
      '...r..r...',
    ],
    heroes: [[4, 7], [3, 6], [5, 7], [6, 6]],
    enemies: [
      { name: 'Sarn', cls: 'raider', x: 2, y: 3 },
      { name: 'Ulv', cls: 'raider', x: 7, y: 3 },
      { name: 'Tess', cls: 'crossbow', x: 4, y: 1 },
      { name: 'Marl', cls: 'crossbow', x: 8, y: 1 },
      { name: 'Hobb', cls: 'brute', x: 5, y: 3 },
      { name: 'Ilsa', cls: 'raider', x: 5, y: 0 },
    ],
  },
  {
    name: 'Ashen Throne',
    objective: 'Defeat Vex, the Ashen Warlord, and his guard.',
    intro: 'Vex sits where the banner hung. Take it back, or burn with it.',
    par: 8,
    map: [
      'f..#ee#..f',
      '..f#..#f..',
      '.h..ee..h.',
      '...####...',
      '.f..rr..f.',
      '..e.rr.e..',
      '.h..rr..h.',
      'f...rr...f',
    ],
    heroes: [[4, 7], [3, 6], [6, 7], [5, 6]],
    enemies: [
      { name: 'Vex', cls: 'warlord', x: 4, y: 1 },
      { name: 'Korv', cls: 'brute', x: 5, y: 1 },
      { name: 'Nyx', cls: 'crossbow', x: 1, y: 2 },
      { name: 'Rhea', cls: 'crossbow', x: 8, y: 2 },
      { name: 'Dain', cls: 'raider', x: 2, y: 4 },
      { name: 'Sef', cls: 'raider', x: 7, y: 4 },
      { name: 'Mol', cls: 'raider', x: 4, y: 3 },
    ],
  },
];

export function terrainAt(mission, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return TERRAIN['#'];
  return TERRAIN[mission.map[y][x]] || TERRAIN['.'];
}

export function terrainCodeAt(mission, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return '#';
  return mission.map[y][x];
}

export const key = (x, y) => x + ',' + y;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
