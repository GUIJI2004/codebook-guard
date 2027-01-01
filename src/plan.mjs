import { bounds, prepare } from './bounds.mjs';

// Strip one lot from each sorted prefix in constant time. For the new
// cardinality interval, clamp the number of strictly beneficial changes.
// This selects an optimal prefix even with ties and empty contributions.
function endpoint(items, sign, range, base) {
  const order = [...items].sort((x, y) => sign * (x.delta - y.delta) || x.i - y.i);
  const rank = [], sums = [0];
  let beneficial = 0;
  for (const { i, delta } of order) {
    rank[i] = sums.length - 1;
    sums.push(sums.at(-1) + delta);
    if (sign * delta < 0) beneficial++;
  }
  return ({ i, delta }, a, explain) => {
    const left = Math.max(0, range[0] - a);
    const right = Math.min(items.length - 1, range[1] - a);
    if (left > right) throw new Error('Impossible sender');
    const preferred = beneficial - Number(sign * delta < 0);
    const k = Math.min(right, Math.max(left, preferred));
    const remove = rank[i] < k;
    const passes = base + a * delta + (remove ? sums[k + 1] - delta : sums[k]);
    if (!explain) return { passes };
    const labels = items.map(x => (rank[x.i] < k + Number(remove) ? 'A' : 'B'));
    labels[i] = a ? 'A' : 'B';
    return { passes, labels: labels.join('') };
  };
}

export function plan(ledger, books) {
  const { lots, aCount } = ledger;
  const model = prepare(lots, aCount, books, ledger);
  const result = bounds(model);
  if (result.label !== 'ASK') return { result, question: null };

  const { base } = model;
  const items = [...model.sorted].sort((a, b) => a.i - b.i);
  const low = endpoint(items, 1, aCount, base);
  const high = endpoint(items, -1, aCount, base);
  const n = result.n;
  function branch(item, a, explain = false) {
    const min = low(item, a, explain);
    const max = high(item, a, explain);
    const lo = min.passes, hi = max.passes;
    const label = 4 * lo >= 3 * n ? 'MEETS' : 4 * hi < 3 * n ? 'BELOW' : 'ASK';
    return { lo, hi, n, label, low: min.labels, high: max.labels };
  }

  // If the aggregate is undecided, at least two assignments are possible.
  // Since the only constraint is a lot count, either sender is possible
  // for every position. Compare how many answers would settle the decision,
  // then minimize the widest remaining interval, then keep the first tie.
  let best;
  for (const item of items) {
    const a = branch(item, 1), b = branch(item, 0);
    const solved = Number(a.label !== 'ASK') + Number(b.label !== 'ASK');
    const width = Math.max(a.hi - a.lo, b.hi - b.lo);
    if (!best || best.solved < solved || (best.solved === solved && best.width > width)) {
      best = { item, solved, width };
    }
  }
  return {
    result,
    question: {
      lotNumber: best.item.i + 1,
      settlesEitherWay: best.solved === 2,
      ifA: branch(best.item, 1, true),
      ifB: branch(best.item, 0, true),
    },
  };
}
