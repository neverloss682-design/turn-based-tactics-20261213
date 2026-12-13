// Banner of Cinders — hand-in program for the make.fun turn-based tactics bounty.
// Node 22, standard library only. Copies the static game (game/) and its screenshots
// (screenshots/) from beside this file into the output directory and writes dossier.json
// there with the vendored kit library, exactly as the grader expects. The output defaults
// to the absolute /output; MAKEFUN_OUTPUT_DIR (or a first argv) stands in locally.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? process.argv[2] ?? '/output');

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: dossier text budget, at most 4 screenshots of
// 256 KiB each, and the game tree limits that keep /output under its entry cap.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Banner of Cinders: game + screenshots + dossier.json written to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(dossierHint(out));
  process.exitCode = 1;
}

// A short local diagnostic when buildDossier refuses: name what is present so the
// maker can fix caps (screenshot count/size, missing index.html) before submitting.
// The grader discards program output, so this only ever helps local runs.
function dossierHint(dir: string): string {
  const lines: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    lines.push('hint: screenshots/ must hold 3-4 PNG/JPEG files, each at most 262144 bytes.');
  } else {
    lines.push('hint: screenshots/ is missing from the output.');
  }
  if (!existsSync(join(dir, 'game', 'index.html'))) {
    lines.push('hint: game/index.html is missing from the output.');
  }
  lines.push('hint: game/ must be plain static files with no symlinks and no network references.');
  return lines.join('\n');
}
