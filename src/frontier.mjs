import { arrange } from './report.mjs';

// Compile the *conjunction* of the claims. Failed branches all use 0.
// Each layer retains its own variables, including those with equal children.
// An ID identifies the exact set of accepting suffixes at a given depth.
export function frontier(rows, n, lo, hi, budget = 90000, comparisons = 1500000) {
  const { ordered, order, restore } = arrange(rows, n);
  const fixed = lo === hi;
  const layers = order.map(() => new Map());
  const tables = order.map(() => new Map());
  const edges = [[0, 0], null];
  const empty = { count: 0n, above: 0, below: 0 };
  const required = new Set();
  const limit = Symbol();
  let states = 0;
  function intern(i, a, b) {
    if (!a && !b) return 0;
    const key = a * 1000000 + b;
    let id = tables[i].get(key);
    if (!id) {
      id = edges.length;
      if (id >= 1000000) throw limit;
      tables[i].set(key, id);
      edges.push([a, b]);
    }
    return id;
  }
  function visit(i, k, totals) {
    if (k > hi || k + n - i < lo) return empty;
    for (let j = 0; j < rows.length; j++) {
      if (totals[j] < 0) continue;
      const r = ordered[j], min = totals[j] + r.min[i], max = totals[j] + r.max[i];
      if (max < r.low || min > r.high) return empty;
      if (min >= r.low && max <= r.high) totals[j] = -1;
    }
    if (i === n) return {
      count: 1n, above: Number(fixed || k > lo), below: Number(fixed || k < hi),
    };
    const key = k + ':' + totals.join(',');
    const seen = layers[i].get(key);
    if (seen) return seen;
    if (++states > budget) throw limit;
    const branch = side => visit(i + 1, k + Number(!side),
      totals.map((t, j) => t < 0 ? t : t + ordered[j].increments[i][side]));
    const a = branch(0), b = branch(1);
    // If both labels are legal, the A branch must be above the lower
    // bound, and the B branch below the upper bound. Compare only those
    // suffixes. This excludes differences caused by the ledger alone.
    if (!fixed && a.above !== b.below) required.add(order[i] + 1);
    const above = intern(i, a.above, b.above);
    const node = {
      count: a.count + b.count, above,
      below: fixed ? above : intern(i, a.below, b.below),
      side: a.count ? 'A' : 'B', next: a.count ? a : b,
    };
    layers[i].set(key, node);
    return node;
  }

  // Equal cofactors AB and BA prove that a swap cannot change the answer.
  // Between the two levels both branches must take the very same letters.
  function interchangeable(i, j) {
    if (ordered.every(r => {
      const a = r.increments[i], b = r.increments[j];
      return a[0] - a[1] === b[0] - b[1];
    })) return true;
    const seen = new Set();
    function equal(a, b, depth) {
      if (!(a || b)) return true;
      if (--comparisons < 0) throw limit;
      if (depth === j) return edges[a][1] === edges[b][0];
      const key = a * 1000000 + b;
      if (seen.has(key)) return true;
      seen.add(key);
      return equal(edges[a][0], edges[b][0], depth + 1) &&
        equal(edges[a][1], edges[b][1], depth + 1);
    }
    for (const id of tables[i].values())
      if (!equal(...edges[id], i + 1)) return false;
    return true;
  }
  function choices() {
    if (!fixed) return [[...required].sort((a,b) => a-b)];
    const parts = [];
    for (let j = 0; j < n; j++) {
      const part = parts.find(p => interchangeable(p[0], j));
      if (part) part.push(j);
      else parts.push([j]);
    }
    const max = Math.max(...parts.map(p => p.length));
    return parts.filter(p => p.length === max).map(p => order
      .filter((_, i) => !p.includes(i)).map(i => i + 1).sort((a,b) => a-b));
  }
  try {
    const root = visit(0, 0, rows.map(() => 0));
    let word = '';
    if (root.count) for (let v = root; v.next; v = v.next) word += v.side;
    const options = root.count ? choices() : [[]];
    return { count: root.count, witness: root.count ? restore(word) : null, states,
      pickup: { state: 'EXACT', minimum: options[0].length, options } };
  } catch (err) {
    if (err !== limit) throw err;
    return null;
  }
}
