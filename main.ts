// Skylark Isle — hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ folders to the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes
// dossier.json there with buildDossier from the vendored make.fun library.
// The copy is a plain recursive copy of fixed files, so two runs over the
// same repository write byte-identical output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's: dossier text budget, at most 4 screenshots of at
// most 256 KiB each, and the game tree limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
console.log('Skylark Isle: game/, screenshots/ and dossier.json written to', outputDir);
