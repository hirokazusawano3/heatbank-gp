// HEATBANK GP — hand-in program (Node 22, standard library only).
//
// The race itself lives under game/ as static files: open game/index.html
// in a desktop browser and it plays offline, asking the network for
// nothing. This program is the courier. It copies game/ and screenshots/
// from beside this file into the output directory, then asks the vendored
// make.fun library to build dossier.json from exactly those files, so the
// dossier handed in is the one the gate rebuilds.
//
// Outside the grader, point MAKEFUN_OUTPUT_DIR at a scratch folder:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps this bounty grades under: at most 4 screenshots of 256 KiB,
// at most 993 entries and 48 MiB under game/, paths up to 1000 bytes,
// and the dossier's source text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

if (!existsSync(join(root, 'game', 'index.html'))) {
  throw new Error('game/index.html is missing — the race has no front door');
}
mkdirSync(out, { recursive: true });
cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots'))
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`expected 3 or 4 screenshots, found ${shots.length}: ${shots.join(', ')}`);
  }
  for (const name of shots) {
    // Screenshots are named for judge order (1-drift first, never a title
    // screen); refuse a stray file that would silently become the cover.
    if (!/^[1-4]-[a-z]+\.jpg$/.test(name)) {
      throw new Error(`screenshot ${name} does not match the staged naming (1-drift.jpg … 4-finish.jpg)`);
    }
    const size = statSync(join(out, 'screenshots', name)).size;
    if (size > caps.screenshots.max_bytes) {
      throw new Error(`screenshot ${name} is ${size} bytes, over the ${caps.screenshots.max_bytes} cap`);
    }
  }
  const bytes = statSync(join(out, 'dossier.json')).size;
  console.log(`main.ts: dossier.json (${bytes} bytes), ${shots.length} screenshots: ${shots.join(', ')}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
