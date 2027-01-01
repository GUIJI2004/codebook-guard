import { compile } from './report.mjs';

// The loss and all trial moves are in pass-count space, not displayed percentages.
export function exchange(input, books, dict, depth = 0, starts = 12, steps = 96) {
  const rows = compile(input, books, dict);
  const {
      lots,
      aCount: [lo, hi],
    } = input.ledger,
    n = lots.length;
  return exchangeRows(rows, n, lo, hi, depth, starts, steps);
}

export function exchangeRows(rows, n, lo, hi, depth, starts, steps, initial = 11339) {
  const m = rows.length;
  const unknown = { status: 'INDETERMINATE', reason: 'NO_PAIR_FOUND' };
  if (lo !== hi || !lo || lo === n || rows.some((r) => r.low > r.high)) return unknown;
  const delta = Array.from({ length: n }, (_, i) => rows.map((r) => r.increments[i][0] - r.increments[i][1]));
  const base = rows.map((r) => r.increments.reduce((s, x) => s + x[1], 0));
  const cost = (j, x) => Math.max(rows[j].low - x, 0, x - rows[j].high);
  const check = (w) => rows.every((r) => r.read(w) === r.value);
  let yes,
    no,
    seed = initial,
    trials = 0;
  const rand = (k) =>
    Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * k);
  const symbols = Array.from({ length: n }, (_, i) => i);
  function finish() {
    if (!yes || !no) return;
    for (const w of [yes, no]) {
      if (
        w.length !== n ||
        !/^[AB]+$/.test(w) ||
        w.split('A').length - 1 !== lo ||
        check(w) !== (w === yes)
      )
        throw Error('Bad evidence');
    }
    return { status: 'POSSIBLE', witness: yes, counterexample: no, trials };
  }
  const exact = depth && rows.every((r) => r.low === r.high);
  const unique = new Set();
  for (let start = 0; start < starts; start++) {
    for (let i = n - 1; i > 0; i--) {
      const j = rand(i + 1);
      [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
    }
    const a = symbols.slice(0, lo),
      b = symbols.slice(lo),
      total = [...base],
      weight = rows.map(() => 1),
      tabu = new Int32Array(n);
    const label = () => {
      const s = Array(n).fill('B');
      for (const i of a) s[i] = 'A';
      return s.join('');
    };
    for (const i of a) for (let j = 0; j < m; j++) total[j] += delta[i][j];
    let best = Infinity,
      near,
      nearDiff;
    for (let step = 0; step < steps; step++) {
      const gap = total.map((x, j) => cost(j, x)),
        raw = gap.reduce((x, y) => x + y, 0);
      if (raw === 0) yes ??= label();
      else no ??= label();
      if (yes && no) return finish();
      if (raw < best) {
        best = raw;
        if (exact) {
          near = label();
          nearDiff = total.map((v, j) => v - rows[j].low);
        }
      }
      let low = Infinity,
        out,
        into,
        ties = 0;
      for (let h = 0; h < a.length; h++) {
        const u = a[h],
          du = delta[u];
        if (tabu[u] > step) continue;
        for (let g = 0; g < b.length; g++) {
          const v = b[g],
            dv = delta[v];
          if (tabu[v] > step) continue;
          let penalty = 0;
          for (let j = 0; j < m; j++) {
            penalty += weight[j] * cost(j, total[j] - du[j] + dv[j]);
            if (penalty > low) break;
          }
          if (penalty < low) {
            low = penalty;
            out = h;
            into = g;
            ties = 1;
          } else if (penalty === low && rand(++ties) === 0) {
            out = h;
            into = g;
          }
        }
      }
      if (low >= gap.reduce((z, g, j) => z + weight[j] * g, 0)) {
        for (let j = 0; j < m; j++) if (gap[j]) weight[j]++;
        if (out === undefined || rand(6) === 0) {
          out = rand(a.length);
          into = rand(b.length);
        }
      }
      const u = a[out],
        v = b[into];
      for (let j = 0; j < m; j++) total[j] += delta[v][j] - delta[u][j];
      tabu[u] = tabu[v] = step + 2 + rand(4);
      a[out] = v;
      b[into] = u;
    }
    if (exact && !yes && !unique.has(near)) {
      unique.add(near);
      trials++;
      yes = repair(near, nearDiff, delta, depth);
      if (yes && no) return finish();
    }
  }
  return { ...unknown, trials };
}

// Removing A's contribution and adding B's must cancel the entire residual.
// Limit the number of subsets even when a ledger is badly imbalanced.
function repair(w, gap, delta, k) {
  const left = [],
    right = [];
  for (let i = 0; i < w.length; i++) (w[i] === 'A' ? left : right).push(i);
  if (Math.min(left.length, right.length) < k) return;
  let sign = 1;
  if (left.length > right.length) {
    const tmp = [...left];
    left.splice(0, left.length, ...right);
    right.splice(0, right.length, ...tmp);
    sign = -1;
  }
  const m = gap.length;
  function visit(ids, init, fn) {
    let visited = 0;
    const path = [],
      sums = [init, ...Array.from({ length: k }, () => Array(m))];
    function next(from, d) {
      if (d === k) {
        visited++;
        return fn(sums[d], path);
      }
      for (let h = from; h <= ids.length - k + d && visited < 30000; h++) {
        const x = ids[h];
        path[d] = x;
        for (let j = 0; j < m; j++) sums[d + 1][j] = sums[d][j] + delta[x][j];
        if (next(h + 1, d + 1)) return true;
      }
    }
    next(0, 0);
  }
  const lookup = new Map();
  visit(left, Array(m).fill(0), (sum, path) => {
    lookup.set(sum.join(','), [...path]);
  });
  let answer;
  visit(
    right,
    gap.map((x) => x * sign),
    (sum, path) => {
      const matched = lookup.get(sum.join(','));
      if (!matched) return;
      const chars = [...w];
      for (const i of [...matched, ...path]) chars[i] = chars[i] === 'A' ? 'B' : 'A';
      answer = chars.join('');
      return true;
    },
  );
  return answer;
}
