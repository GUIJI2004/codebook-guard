import { bounds, prepare } from './bounds.mjs';

// Can exchanging the selected contributions change a verdict? Leave the
// tested lots on B while filling the table. Bit p of row k means p passes
// are attainable by switching exactly k OTHER unknown lots to A.
function separates(model, first, second) {
  const { n, sorted, base, min, max } = model;
  const a = first.delta, b = second?.delta ?? 0;
  if (a === b) return false;
  const reach = Array(max).fill(0n);
  reach[0] = 1n << BigInt(base);
  let seen = 0;
  for (const item of sorted) {
    if (item === first || item === second) continue;
    const shift = BigInt(item.delta);
    // Negative shifts move right. The base already includes this lot's B
    // contribution, so no feasible bit can drop below zero.
    for (let k = Math.min(++seen, max - 1); k > 0; k--) {
      reach[k] |= reach[k - 1] << shift;
    }
  }

  // An exact count permits a swap at k = min - 1. An interval permits
  // switching a single lot at k = min through max - 1.
  const target = Math.ceil(3 * n / 4);
  const lo = Math.max(0, target - Math.max(a, b));
  const hi = Math.min(n + 1, target - Math.min(a, b));
  if (hi <= lo) return false;
  const crossing = ((1n << BigInt(hi - lo)) - 1n) << BigInt(lo);
  for (let k = second ? min - 1 : min; k < max; k++) {
    if (reach[k] & crossing) return true;
  }
  return false;
}

// Minimum fixed request for trusted originals, numbered in input order.
// [] means settled. null means the exact planner's work limit was reached.
export function collect(ledger, books, confirmed = []) {
  const model = prepare(ledger.lots, ledger.aCount, books, ledger, confirmed);
  if (bounds(model).label !== 'ASK') return [];
  const { sorted, n, min, max } = model;
  if (sorted.length > 128 || n > 4096) return null;

  const numbers = items => items.map(x => x.i + 1).sort((a, b) => a - b);
  if (min < max) {
    // Feasible single flips connect assignments with the same known labels.
    // Equal deltas have identical flip tests.
    const required = new Map();
    for (const item of sorted) {
      if (!required.has(item.delta)) required.set(item.delta, separates(model, item));
    }
    return numbers(sorted.filter(x => required.get(x.delta)));
  }

  // With an exact count, exchanges connect assignments. Two positions
  // are interchangeable iff equally many passing assignments put A there.
  // Those counts are monotone in delta (pair assignments by swapping),
  // so equivalence classes are contiguous. Test adjacent positions only.
  const groups = [[]];
  for (const [i, item] of sorted.entries()) {
    if (i && separates(model, sorted[i - 1], item)) groups.push([]);
    groups.at(-1).push(item);
  }
  // Omit the largest class, breaking ties by earliest input position.
  const classes = groups.map(numbers);
  classes.sort((a, b) => b.length - a.length || a[0] - b[0]);
  return classes.slice(1).flat().sort((a, b) => a - b);
}
