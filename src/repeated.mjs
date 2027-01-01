// Count choices within a group by multiplicity. Two lots are in the
// same group when switching their sender changes every row equally.
export function repeated(rows, n, lo, hi) {
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const v = rows.map((r) => r.increments[i][0] - r.increments[i][1]);
    const key = v.join(',');
    if (!groups.has(key)) groups.set(key, { v, ids: [] });
    groups.get(key).ids.push(i);
  }
  const g = [...groups.values()].sort((a, b) => b.ids.length - a.ids.length);
  const m = g.length;
  const states = g.reduce((t, b) => t * (1 + b.ids.length), 1);
  if (states > 500000) return { status: 'INDETERMINATE', reason: 'GROUP_LIMIT' };
  for (const b of g) {
    const n = b.ids.length;
    b.n = n;
    const ways = [1n];
    for (let j = 1; j <= n; j++) ways.push((ways.at(-1) * BigInt(n + 1 - j)) / BigInt(j));
    b.ways = ways;
  }
  const sums = rows.map((r) => r.increments.reduce((s, p) => s + p[1], 0));
  const chosen = Array(m).fill(0),
    diff = Array.from({ length: m }, () => Array(m).fill(false));
  let total = 0n,
    count = 0n,
    witness = null,
    counterexample = null;
  function material() {
    const letters = Array(n).fill('B');
    g.forEach((b, i) => {
      for (let j = 0; j < chosen[i]; j++) letters[b.ids[j]] = 'A';
    });
    return letters.join('');
  }
  const crosses = (i, j) =>
    rows.some((r, t) => {
      const next = sums[t] - (i < 0 ? 0 : g[i].v[t]) + (j < 0 ? 0 : g[j].v[t]);
      return next < r.low || next > r.high;
    });
  function walk(h, k, remaining, ways) {
    if (k > hi || k + remaining < lo) return;
    if (h === m) {
      total += ways;
      if (rows.some((r, i) => sums[i] < r.low || sums[i] > r.high)) {
        counterexample ??= material();
        return;
      }
      count += ways;
      witness ??= material();
      for (let i = 0; i < m; i++) {
        if (lo === hi) {
          if (!chosen[i]) continue;
          for (let j = 0; j < m; j++) {
            if (i === j || diff[i][j] || chosen[j] === g[j].n) continue;
            if (crosses(i, j)) diff[i][j] = diff[j][i] = true;
          }
        } else if (!diff[i][i]) {
          if (k > lo && chosen[i] && crosses(i, -1)) diff[i][i] = true;
          if (k < hi && chosen[i] < g[i].n && crosses(-1, i)) diff[i][i] = true;
        }
      }
      return;
    }
    const b = g[h];
    for (let t = 0; t <= b.n; t++) {
      chosen[h] = t;
      walk(h + 1, k + t, remaining - b.n, ways * b.ways[t]);
      for (let j = 0; j < rows.length; j++) sums[j] += b.v[j];
    }
    for (let j = 0; j < rows.length; j++) sums[j] -= (b.n + 1) * b.v[j];
  }
  walk(0, 0, n, 1n);
  let options;
  const idsOf = (indices) =>
    indices
      .flatMap((i) => g[i].ids)
      .map((j) => j + 1)
      .sort((a, b) => a - b);
  if (lo === hi) {
    const parts = [];
    for (let i = 0; i < m; i++) {
      const bucket = parts.find((p) => !diff[i][p[0]]);
      if (bucket) bucket.push(i);
      else parts.push([i]);
    }
    const sizes = parts.map((p) => idsOf(p).length);
    const max = Math.max(...sizes);
    options = parts
      .filter((p, j) => sizes[j] === max)
      .map((p) => idsOf(g.map((_, i) => i).filter((i) => !p.includes(i))));
  } else options = [idsOf(g.map((_, i) => i).filter((i) => diff[i][i]))];
  return {
    states,
    groups: m,
    status: !count ? 'IMPOSSIBLE' : count === total ? 'CERTAIN' : 'POSSIBLE',
    assignments: String(total),
    supporting: String(count),
    witness,
    counterexample,
    pickup: { state: 'EXACT', minimum: options[0].length, options },
  };
}
