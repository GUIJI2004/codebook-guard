// A positive certificate can be much cheaper than counting every solution.
// Seek two opposite examples. Failure to find them proves nothing.
import { compile } from './report.mjs';

export function seek(input, books, dictionary) {
  const rows = compile(input, books, dictionary);
  const { lots, aCount: [min, max] } = input.ledger;
  const n = lots.length;
  const undetermined = { status: 'INDETERMINATE', reason: 'NO_PAIR_FOUND' };
  if (rows.some(r => r.low > r.high)) return undetermined;
  const tests = [...rows, { low: min, high: max, increments: lots.map(() => [1, 0]) }];
  const loss = (r, x) => Math.max(0, r.low - x, x - r.high);
  let seed = 17019, witness, counterexample;
  function random(m) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed * m / 4294967296);
  }
  const index = Array.from({ length: n }, (_, i) => i);
  for (let restart = 0; restart < 36; restart++) {
    const target = min + random(max - min + 1);
    for (let i = n - 1; i > 0; i--) {
      const j = random(i + 1);
      [index[i], index[j]] = [index[j], index[i]];
    }
    const b = Array(n).fill(1);
    for (let i = 0; i < target; i++) b[index[i]] = 0;
    const totals = tests.map(r => r.increments.reduce((s, p, i) => s + p[b[i]], 0));
    const weights = tests.map(() => 1);
    for (let step = 0; step < 200; step++) {
      const errors = tests.map((r, j) => loss(r, totals[j]));
      if (errors.at(-1) === 0) {
        if (errors.every(v => v === 0)) witness ??= b.map(x => 'AB'[x]).join('');
        else counterexample ??= b.map(x => 'AB'[x]).join('');
        if (witness && counterexample) {
          // Re-evaluate both complete strings independently of the search state.
          const check = (w, expected) => {
            const k = w.split('A').length - 1;
            return w.length === n && k >= min && k <= max
              && rows.every(r => r.read(w) === r.value) === expected;
          };
          if (!check(witness, true) || !check(counterexample, false)) throw new Error('Invalid pair');
          return { status: 'POSSIBLE', witness, counterexample };
        }
      }
      if (step === 199) break;
      // Later restarts may change two labels together. An A/B swap
      // can cross a barrier without violating an exact count of A.
      const paired = restart >= 24 && n > 1;
      let best = Infinity, flip, second, ties = 0;
      for (let i = 0; i < n; i++) {
        let other;
        if (paired) {
          other = random(n - 1);
          if (other >= i) other++;
        }
        let diff = 0;
        for (let j = 0; j < tests.length; j++) {
          const row = tests[j], p = row.increments[i];
          let value = totals[j] + p[1 - b[i]] - p[b[i]];
          if (paired) {
            const q = row.increments[other];
            value += q[1 - b[other]] - q[b[other]];
          }
          diff += weights[j] * (loss(row, value) - errors[j]);
        }
        if (diff < best) { best = diff; flip = i; second = other; ties = 1; }
        else if (diff === best && random(++ties) === 0) { flip = i; second = other; }
      }
      // At a local minimum, prioritize the constraints still violated.
      if (best >= 0) {
        for (let j = 0; j < tests.length; j++) if (errors[j]) weights[j]++;
        if (random(4) === 0) { flip = random(n); second = undefined; }
      }
      for (const i of second === undefined ? [flip] : [flip, second]) {
        for (let j = 0; j < tests.length; j++) {
          const p = tests[j].increments[i];
          totals[j] += p[1 - b[i]] - p[b[i]];
        }
        b[i] = 1 - b[i];
      }
    }
  }
  return undetermined;
}
