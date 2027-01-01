import { exchangeRows } from './exchange.mjs';

// An accepting shipment can rule out hiding two different lots together.
// Keep a pair ruled out only when a real swap violates at least one field.
// Equal-effect lots can be permuted first, so one example can rule out
// every pair across two classes. No search failure proves anything.
export function cover(rows, n, k, rounds = 52) {
  if (!k || k === n) return null;
  const byEffect = new Map();
  for (let i = 0; i < n; i++) {
    const delta = rows.map(r => r.increments[i][0] - r.increments[i][1]);
    const key = delta.join(',');
    if (!byEffect.has(key)) byEffect.set(key, { ids: [], delta });
    byEffect.get(key).ids.push(i);
  }
  const groups = [...byEffect.values()];
  const largest = Math.max(...groups.map(g => g.ids.length));
  const excluded = groups.map(() => new Set());
  const words = [];
  let counterexample;
  // Search for a witness that splits one remaining candidate class.
  // Fix an A and a B, then solve for the rest without changing the ledger.
  function targeted(s, seed) {
    const pairs = [];
    for (let i = 0; i < groups.length; i++)
      for (let j = 0; j < groups.length; j++)
        if (i !== j && !excluded[i].has(j)) pairs.push([groups[i].ids[0], groups[j].ids[0]]);
    if (!pairs.length || k < 2 || n - k < 2) return;
    const [a, b] = pairs[(s * 7919) % pairs.length];
    const expand = word => {
      const result = [...word];
      result.splice(Math.min(a,b), 0, a < b ? 'A' : 'B');
      result.splice(Math.max(a,b), 0, a < b ? 'B' : 'A');
      return result.join('');
    };
    const sub = rows.map(r => {
      const used = r.increments[a][0] + r.increments[b][1];
      return { low: r.low - used, high: r.high - used, value: r.value,
        increments: r.increments.filter((_, i) => i !== a && i !== b),
        read: word => r.read(expand(word)) };
    });
    const found = exchangeRows(sub, n - 2, k - 1, k - 1, n <= 48 ? 3 : 0, 2, 64, seed);
    if (found.witness) return expand(found.witness);
  }
  for (let s = 0; s < rounds; s++) {
    const seed = 197 + 65537 * s;
    let w;
    if (s >= 8 && words.length && s % 4 !== 0) w = targeted(s, seed);
    else {
      const pair = exchangeRows(rows, n, k, k, n <= 48 && s >= 8 ? 3 : 0, 2, 64, seed);
      w = pair.witness;
      counterexample ??= pair.counterexample;
    }
    if (!w || words.includes(w)) continue;
    const sums = rows.map(r =>
      r.increments.reduce((sum, p, i) => sum + p[Number(w[i] === 'B')], 0));
    const hasA = groups.map(g => g.ids.some(i => w[i] === 'A'));
    const hasB = groups.map(g => g.ids.some(i => w[i] === 'B'));
    let useful = false;
    for (let i = 0; i < groups.length; i++) {
      if (!hasA[i]) continue;
      for (let j = 0; j < groups.length; j++) {
        if (i === j || !hasB[j] || excluded[i].has(j)) continue;
        if (rows.some((r, h) => {
          const v = sums[h] - groups[i].delta[h] + groups[j].delta[h];
          return v < r.low || v > r.high;
        })) {
          excluded[i].add(j);
          excluded[j].add(i);
          useful = true;
        }
      }
    }
    if (!useful) continue;
    words.push(w);
    // Any hidden set touching group i is contained in its non-excluded
    // neighborhood. Require even ties to come from a single known class.
    const complete = groups.every((g, i) => {
      let remaining = n;
      for (const j of excluded[i]) remaining -= groups[j].ids.length;
      return remaining < largest || (remaining === largest && g.ids.length === largest);
    });
    if (!complete) continue;
    const all = Array.from({ length: n }, (_, i) => i + 1);
    const options = groups.filter(g => g.ids.length === largest)
      .map(g => all.filter(i => !g.ids.includes(i - 1)));
    return {
      status: 'POSSIBLE', basis: 'SWAP_COVER', witness: words[0],
      counterexample, certificate: { examples: words },
      pickup: { state: 'EXACT', minimum: n - largest, options },
    };
  }
  return null;
}
