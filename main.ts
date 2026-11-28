// Diff Speed — driver for the make.fun "Diff two texts faster" bounty.
// The harness runs `node /bot/main.ts` (Node 22). It reads the cases from
// /input/cases.json (a JSON array of { id, input }), answers each one alone
// with run() from solve.js, and writes /output/answers.json — a JSON array
// of the answers, one per case, in the cases' order. Outside a container,
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR stand in for /input and /output.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// Switch V8's incremental marking off before solve.js is imported, so the
// whole diff runs under it. The house baseline runs with this flag, and the
// rules let an entry tune V8's flags the same way.
setFlagsFromString('--no-incremental-marking');

/** solve.js, loaded by URL (a .js module carries no types); typed by its contract. */
const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8')) as {
  id: string;
  input: unknown;
}[];

const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));

// Make sure the output directory exists (the harness normally provides it,
// but the driver should not fail if it does not).
mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));
