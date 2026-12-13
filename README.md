# Banner of Cinders — Turn-Based Tactics

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/neverloss682-design/turn-based-tactics-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/neverloss682-design/turn-based-tactics-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game for the make.fun **best turn-based tactics game** bounty.
Four heroes — Knight, Archer, Pyromancer and Cleric — retake a burned banner across
three hand-built maps against the Ashen host, ending with the warlord Vex on his throne.

## How it plays

- **Grid tactics** — 10×8 boards with forest cover (−30% hit, −2 damage), hills
  (+1 range, +2 damage), roads, bridges, blocking water/walls and burning ember fields.
- **Move, then strike** — click a hero to see blue movement range (terrain costs apply),
  then click a red-framed enemy. Hovering any target shows a full **combat forecast**:
  damage, hit chance, crit, cover modifiers and the counterattack you will eat.
- **Abilities that combine** — Shield Wall (+4 DEF aura), Piercing Shot (ignores cover),
  Fireball (3×3 splash), Mend (heal), each on cooldown. Positioning and combos win fights.
- **Enemy AI** — Ashen units advance, hunt wounded heroes and your Cleric, take cover and
  hills, avoid embers, and weigh counterattacks before committing.
- **Campaign** — Ember Ford → Ruined Chapel → Ashen Throne (boss). Stars reward speed and
  heroes left standing; score carries across missions.
- **Feedback everywhere** — turn-order bar, phase pill, HP bars with numbers, floating
  damage/crit/miss numbers, battle log explaining every miss, procedural WebAudio sound.
- **Controls** — mouse plus keyboard: 1–4 select hero, Q ability, Space end turn,
  arrows/WASD inspect, R restart, M mute, H help. Undo a move before you commit.

## Run it

Static files, no build step, no network requests, no external assets — all art and sound
are generated in code. Serve the folder and open the game:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Hand-in (copies `game/` + `screenshots/` to `/output` and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html`, `game/style.css` — page shell and parchment/ember HUD.
- `game/src/data.js` — terrain, classes, heroes, the three campaign maps.
- `game/src/engine.js` — movement BFS, combat forecast/resolution, abilities, enemy AI.
- `game/src/render.js` — procedural canvas art: terrain, unit figures, effects.
- `game/src/audio.js` — synthesized WebAudio effects.
- `game/src/main.js` — input, HUD, animation sequencing, campaign flow.
- `main.ts` — copy-only hand-in program; `vendor/makefun-game.ts` is the kit library.
- `screenshots/` — four real renders of the game (`?shot=1..4` states).

MIT licensed. Original names, art, maps and sounds.
