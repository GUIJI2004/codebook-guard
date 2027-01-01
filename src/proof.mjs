import { compile } from './report.mjs';
const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));

// Proof format: add or subtract the listed pass-count intervals.  Every
// valid shipment must have some admissible A count.  Check each count
// separately against independent bounds and the spacing of integer totals.
export function prove(input, books, dictionary, maxRows = 4) {
  const rows = compile(input, books, dictionary);
  const [lo, hi] = input.ledger.aCount,
    n = input.ledger.lots.length;
  return proveRows(rows, n, lo, hi, maxRows);
}

export function proveRows(rows, n, lo, hi, maxRows) {
  const data = rows.map((r) => ({
    id: r.id,
    low: r.low,
    high: r.high,
    base: r.increments.reduce((x, p) => x + p[1], 0),
    delta: r.increments.map((p) => p[0] - p[1]),
  }));
  const found = data.find((r) => r.low > r.high);
  if (found) return { status: 'IMPOSSIBLE', certificate: { kind: 'empty-field', id: found.id } };
  const delta = Array(n).fill(0),
    terms = [];
  let tried = 0;
  function verify(lower, upper, base) {
    tried++;
    const order = [...delta].sort((a, b) => a - b);
    let space = 0;
    for (const v of order) space = gcd(space, v - order[0]);
    let bottom = base,
      top = base;
    for (let k = 0; k <= hi; k++) {
      if (k) {
        bottom += order[k - 1];
        top += order[n - k];
      }
      if (k < lo) continue;
      const start = Math.max(lower, bottom),
        end = Math.min(upper, top);
      if (start > end) continue;
      if (!space || bottom + Math.ceil((start - bottom) / space) * space <= end) return;
    }
    return {
      status: 'IMPOSSIBLE',
      certificate: { kind: 'sum', terms: terms.slice(), lower, upper, base, space },
      tried,
    };
  }
  function visit(pos, left, lower, upper, base) {
    if (!left) return verify(lower, upper, base);
    for (let j = pos; j <= data.length - left; j++) {
      const r = data[j];
      for (const sign of terms.length ? [1, -1] : [1]) {
        terms.push({ id: r.id, sign });
        for (let i = 0; i < n; i++) delta[i] += sign * r.delta[i];
        const cert = visit(
          j + 1,
          left - 1,
          lower + (sign === 1 ? r.low : -r.high),
          upper + (sign === 1 ? r.high : -r.low),
          base + sign * r.base,
        );
        if (cert) return cert;
        terms.pop();
        for (let i = 0; i < n; i++) delta[i] -= sign * r.delta[i];
      }
    }
  }
  for (let size = 1; size <= Math.min(rows.length, maxRows); size++) {
    const cert = visit(0, size, 0, 0, 0);
    if (cert) return cert;
  }
  return { status: 'INDETERMINATE', reason: 'NO_SHORT_CERTIFICATE', tried };
}
