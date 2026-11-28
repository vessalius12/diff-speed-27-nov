// diff-speed: a faster drop-in for makefun-diff 1.0.0, written from scratch.
// run(input) returns exactly makefun-diff 1.0.0's patch of { old, new }, as one
// JSON string. Node 22, standard library only, no network, no clock, no
// environment input: every run is deterministic.
//
// The rule (makefun-diff 1.0.0's header, competition.yaml): a text is cut into
// lines after every "\n" (the only separator; "\r" is part of its line); a last
// line with no "\n" is a line too; two lines are equal only when they are the
// same code units, newline or its absence included. The edit script keeps the
// common prefix, then the common suffix of what is left; between them Myers's
// greedy search from the first lines, keeping on each diagonal the path
// reaching furthest into the old text, and when a deletion and an insertion
// reach the same point, the deletion's; never moving past either text's end;
// pruning no edge diagonal; following every run of equal lines as far as it
// goes; the first path to reach both ends is the script. The patch is the
// header line, then hunks of at most 3 kept lines around each change run,
// two runs at most 6 kept lines apart sharing a hunk, deletions before
// insertions in each run, and a bare last line written with a newline and
// followed by a "%" line.
//
// Speed comes from three changes over the reference, none of which changes
// the script: lines are interned to small integers once (so every comparison
// in the search is one integer compare), the search runs on Int32Arrays with
// no object allocated per cell, and the path history is the V rows themselves
// (one integer per diagonal per depth), backtracked with the same tie-break
// the forward search used. The patch formatter is the reference's logic,
// rewritten over the interned ids.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** Run kinds, as integers. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/**
 * A text's lines as integer ids, each with its "\n" (the last one without,
 * when the text does not end in one). A line's id is its part's id times two
 * plus one when it carries a "\n", so a bare last line and an interior line
 * of the same text are different lines, as the rule requires. `parts` holds
 * each distinct part once, shared by both texts of a case, so equal lines in
 * the two texts get equal ids. The empty text has no lines; "\n" has one.
 */
function tokenize(text, map, parts) {
  const split = text.split('\n');
  const last = split.length - 1;
  const n = last + (split[last] !== '' ? 1 : 0);
  const ids = new Int32Array(n);
  for (let i = 0; i < last; i++) {
    const part = split[i];
    let base = map.get(part);
    if (base === undefined) {
      base = parts.length;
      map.set(part, base);
      parts.push(part);
    }
    ids[i] = base * 2 + 1;
  }
  if (split[last] !== '') {
    const part = split[last];
    let base = map.get(part);
    if (base === undefined) {
      base = parts.length;
      map.set(part, base);
      parts.push(part);
    }
    ids[last] = base * 2;
  }
  return ids;
}

/**
 * Myers's greedy search over the interned lines, returning the V rows, the
 * edit distance D and the final diagonal. Row d starts at offset d*(d+1)/2
 * and holds d+1 entries, one per diagonal k = -d, -d+2, ..., d at index
 * j = (k+d)/2; an entry is the furthest old-lines-consumed x on that
 * diagonal after its snake, or -1 when no path of d edits reaches it. The
 * buffer grows by doubling as d grows. The step choice is the reference's:
 * the deletion's candidate reaches xPrev+1, the insertion's xPrev, the
 * deletion wins ties, and a move past either text's end is no candidate.
 */
function myers(A, B, n, m) {
  let cap = 512;
  let V = new Int32Array(((cap + 1) * (cap + 2)) / 2);
  const rowOff = (d) => (d * (d + 1)) / 2;
  const ensure = (d) => {
    if (d <= cap) return;
    let ncap = cap;
    while (ncap < d) ncap *= 2;
    const NV = new Int32Array(((ncap + 1) * (ncap + 2)) / 2);
    NV.set(V);
    V = NV;
    cap = ncap;
  };
  // d = 0: the path at diagonal 0, oldPos -1, follows its snake.
  let x = 0;
  while (x < n && x < m && A[x] === B[x]) x++;
  V[0] = x;
  if (x === n && x === m) return { V, D: 0, kFinal: 0 };
  for (let d = 1; ; d++) {
    ensure(d);
    const Vv = V;
    const off = rowOff(d);
    const poff = rowOff(d - 1);
    // j = 0 (k = -d): only the insertion's path can reach it.
    {
      const k = -d;
      const xp = Vv[poff];
      if (xp >= 0 && xp - (k + 1) < m) {
        let xs = xp;
        let ys = xs - k;
        while (xs < n && ys < m && A[xs] === B[ys]) {
          xs++;
          ys++;
        }
        Vv[off] = xs;
        if (xs === n && ys === m) return { V: Vv, D: d, kFinal: k };
      } else {
        Vv[off] = -1;
      }
    }
    for (let j = 1; j < d; j++) {
      const k = 2 * j - d;
      const xpR = Vv[poff + j - 1];
      const xpA = Vv[poff + j];
      const xDel = xpR >= 0 && xpR < n ? xpR + 1 : -2;
      const xIns = xpA >= 0 && xpA - (k + 1) < m ? xpA : -2;
      if (xDel === -2 && xIns === -2) {
        Vv[off + j] = -1;
        continue;
      }
      let xs = xDel >= xIns ? xDel : xIns;
      let ys = xs - k;
      while (xs < n && ys < m && A[xs] === B[ys]) {
        xs++;
        ys++;
      }
      Vv[off + j] = xs;
      if (xs === n && ys === m) return { V: Vv, D: d, kFinal: k };
    }
    // j = d (k = d): only the deletion's path can reach it.
    {
      const k = d;
      const xp = Vv[poff + d - 1];
      if (xp >= 0 && xp < n) {
        let xs = xp + 1;
        let ys = xs - k;
        while (xs < n && ys < m && A[xs] === B[ys]) {
          xs++;
          ys++;
        }
        Vv[off + d] = xs;
        if (xs === n && ys === m) return { V: Vv, D: d, kFinal: k };
      } else {
        Vv[off + d] = -1;
      }
    }
  }
}

/**
 * The edit script, backtracked from (D, kFinal) through the stored V rows
 * with the forward search's own choice at every depth, then reversed into
 * forward order. Each step emits its snake (kept lines) and its one edit;
 * adjacent runs of one kind merge, as the reference's path components do.
 * Returns [kind, count] pairs, kinds KEEP/DELETE/INSERT.
 */
function backtrack(V, D, kFinal, n, m) {
  const rowOff = (d) => (d * (d + 1)) / 2;
  const rev = [];
  const push = (kind, count) => {
    if (count <= 0) return;
    const last = rev[rev.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else rev.push([kind, count]);
  };
  let d = D;
  let k = kFinal;
  let x = n;
  while (d > 0) {
    const j = (k + d) / 2;
    const poff = rowOff(d - 1);
    let canR = false;
    let canA = false;
    let xDelPrev = -1;
    let xInsPrev = -1;
    if (j > 0) {
      const xp = V[poff + j - 1];
      if (xp >= 0 && xp < n) {
        canR = true;
        xDelPrev = xp;
      }
    }
    if (j < d) {
      const xp = V[poff + j];
      if (xp >= 0 && xp - (k + 1) < m) {
        canA = true;
        xInsPrev = xp;
      }
    }
    const delScore = canR ? xDelPrev + 1 : -2;
    const insScore = canA ? xInsPrev : -2;
    if (delScore >= insScore) {
      push(KEEP, x - (xDelPrev + 1));
      push(DELETE, 1);
      x = xDelPrev;
      k = k - 1;
    } else {
      push(KEEP, x - xInsPrev);
      push(INSERT, 1);
      x = xInsPrev;
      k = k + 1;
    }
    d--;
  }
  push(KEEP, x);
  rev.reverse();
  return rev;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, id, parts) {
  const part = parts[id >> 1];
  return (id & 1) !== 0 ? op + part + '\n' : op + part + '\n%\n';
}

/**
 * The patch of the full texts from the forward runs, the reference's
 * formatter over the interned ids: change runs, hunks of up to CONTEXT kept
 * lines, runs at most 2*CONTEXT kept lines apart sharing a hunk.
 */
function formatPatch(A, B, n, m, runs, parts) {
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    const kind = r[0];
    const count = r[1];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes.length !== 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length !== 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', A[at], parts));
      for (let i = 0; i < c.dels; i++) out.push(written('-', A[c.o + i], parts));
      for (let i = 0; i < c.ins; i++) out.push(written('+', B[c.p + i], parts));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', A[at], parts));
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const map = new Map();
  const parts = [];
  const A = tokenize(input.old, map, parts);
  const B = tokenize(input.new, map, parts);
  const n = A.length;
  const m = B.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;
  const n2 = n - prefix - suffix;
  const m2 = m - prefix - suffix;
  let midRuns;
  if (n2 === 0 && m2 === 0) {
    midRuns = [];
  } else if (n2 === 0) {
    midRuns = [[INSERT, m2]];
  } else if (m2 === 0) {
    midRuns = [[DELETE, n2]];
  } else {
    const found = myers(A.subarray(prefix, n - suffix), B.subarray(prefix, m - suffix), n2, m2);
    midRuns = backtrack(found.V, found.D, found.kFinal, n2, m2);
  }
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  for (const r of midRuns) runs.push(r);
  if (suffix > 0) runs.push([KEEP, suffix]);
  return formatPatch(A, B, n, m, runs, parts);
}
