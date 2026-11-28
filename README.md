# Diff Speed — a faster drop-in for makefun-diff 1.0.0

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/vessalius12/diff-speed-27-nov/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/vessalius12/diff-speed-27-nov/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

A make.fun entry for **"Diff two texts faster, 27 November 2026"**
(competition `diff-speed-01-run-20261126`).

## What it is

`solve.js` is a dependency-free ES module whose `run(input)` returns exactly
what makefun-diff 1.0.0 returns for `{ old, new }`: make.fun's own patch as
one JSON string — same lines, same edit script (common prefix, then common
suffix, then Myers's greedy search with the deletion's tie-break), same
hunks, same `%` lines for bare last lines. `main.ts` is the kit's driver: it
reads every case from `/input/cases.json`, answers each with `run`, and
writes `/output/answers.json`.

## How it is faster

Three changes, none of which changes the script:

1. **Lines are interned to small integers once** — a shared map from each
   distinct line to an id, so every comparison inside the search is one
   integer compare instead of a string compare.
2. **The search runs on `Int32Array`s with no object allocated per cell** —
   the reference builds a path object per cell; this one keeps one integer
   per diagonal per depth (the V rows) and backtracks through them with the
   same tie-break the forward search used.
3. **Fixed work only** — no clock, no randomness, no environment input, so
   two runs write byte-identical output.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out MAKEFUN_INPUT_DIR=path/to/input node main.ts
```

## License

MIT — see `LICENSE`.
