// Claims describe the same shipment. Never use a reported total to
// independently select a different sender for each row.
import { prepare } from './bounds.mjs';

export class ReportError extends Error {}
const integer = Number.isSafeInteger;
function requireInput(ok, message) {
  if (!ok) throw new ReportError(message);
}
function keys(value, expected) {
  requireInput(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === expected.length &&
      expected.every((k) => Object.hasOwn(value, k)),
    'Unexpected fields',
  );
}

export function compile(input, books, dictionary) {
  keys(input, ['ledger', 'claims']);
  const { ledger, claims } = input;
  keys(ledger, ['pureLots', 'closedPair', 'lots', 'aCount']);
  const { lots, aCount } = ledger;
  requireInput(
    Array.isArray(lots) &&
      lots.length <= 128 &&
      lots.every((s) => typeof s === 'string') &&
      lots.reduce((n, lot) => n + lot.length, 0) <= 4096,
    'Expected up to 128 lots and 4096 products',
  );
  try {
    prepare(lots, aCount, books, ledger);
  } catch (err) {
    if (
      err.constructor !== Error ||
      ['Incomplete books', 'Changing denominator'].includes(err.message)
    )
      throw err;
    throw new ReportError(err.message);
  }
  if (
    !(
      dictionary.schema === 'receiving-report-v1' &&
      dictionary.unit === 'product' &&
      dictionary.scope === 'listed-whole-lots' &&
      dictionary.percent === 'nearest-integer-half-up' &&
      dictionary.emptyRatio === 'undefined' &&
      books.every((b) => dictionary.codebooks[b.factory] === b.revision)
    )
  )
    throw new Error('Unsupported report dictionary');
  requireInput(
    Array.isArray(claims) && claims.length >= 1 && claims.length <= 8,
    'Expected 1 to 8 claims',
  );
  const ids = new Set();
  const scores = lots.map((s) => {
    const values = [...s].map((c) => books.map((b) => b.codes[c]));
    return {
      delivered: s.length,
      inspected: values.filter(([a]) => a !== 'uninspected').length,
      passes: [0, 1].map((i) => values.filter((pair) => pair[i] === 'pass').length),
    };
  });
  return claims.map((row) => {
    keys(row, ['id', 'field', 'lots', 'value']);
    const { id, field, value } = row;
    requireInput(
      typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(id) && !ids.has(id),
      'Expected distinct row IDs',
    );
    ids.add(id);
    requireInput(
      typeof field === 'string' && Object.hasOwn(dictionary.fields, field),
      'Unknown report field',
    );
    requireInput(integer(value) && value >= 0, 'Report values must be nonnegative integers');
    requireInput(
      Array.isArray(row.lots) &&
        row.lots.length > 0 &&
        row.lots.every((i) => integer(i) && i >= 1 && i <= lots.length) &&
        new Set(row.lots).size === row.lots.length,
      'Expected distinct in-range lot numbers',
    );
    const included = new Set(row.lots);
    const selected = row.lots.map((i) => scores[i - 1]);
    const inspected = selected.reduce((n, s) => n + s.inspected, 0);
    const delivered = selected.reduce((n, s) => n + s.delivered, 0);
    const percent = (p, n) => Math.floor((200 * p + n) / (2 * n));
    const measure = dictionary.fields[field];
    function render(p) {
      switch (measure) {
        case 'passes':
          return p;
        case 'failures':
          return inspected - p;
        case 'passed-over-inspected':
          requireInput(inspected > 0, 'Undefined yield for a row with no inspections');
          return percent(p, inspected);
        case 'passed-over-delivered':
          return percent(p, delivered);
        default:
          throw new Error('Unsupported measure');
      }
    }
    // All supported measures are monotone in the pass count. Compile a
    // rounded value to its exact integer preimage, possibly empty.
    let low = Infinity,
      high = -1;
    for (let p = 0; p <= inspected; p++) {
      if (render(p) === value) {
        low = Math.min(low, p);
        high = p;
      }
    }
    const increments = scores.map((s, j) => (included.has(j + 1) ? s.passes : [0, 0]));
    function read(witness) {
      return render(increments.reduce((p, a, i) => p + a[Number(witness[i] === 'B')], 0));
    }
    return { id, field, value, measure, inspected, delivered, low, high, increments, read };
  });
}

// A row spans a cut if sender choices on both sides can change its total.
// Compare the input order with a stable grouping by affected rows. This
// heuristic changes work, never the set of allowed assignments.
export function arrange(rows, n) {
  const original = Array.from({ length: n }, (_, i) => i);
  const masks = original.map((i) =>
    rows.reduce((mask, row, r) => {
      const [a, b] = row.increments[i];
      return a === b ? mask : mask | (1 << r);
    }, 0),
  );
  const grouped = [...original].sort((a, b) => masks[a] - masks[b]);
  function cost(order) {
    const crossings = Array(n).fill(0);
    for (let r = 0; r < rows.length; r++) {
      const active = (i) => masks[i] & (1 << r);
      const end = order.findLastIndex(active);
      for (let j = order.findIndex(active); j < end; j++) crossings[j]++;
    }
    return crossings.reduce((sum, width) => sum + 2 ** width, 0);
  }
  const order = cost(grouped) < cost(original) ? grouped : original;
  const inverse = [];
  order.forEach((i, j) => {
    inverse[i] = j;
  });
  const ordered = rows.map((row) => {
    const increments = order.map((i) => row.increments[i]);
    const min = Array(n + 1).fill(0),
      max = [...min];
    for (let i = n - 1; i >= 0; i--) {
      min[i] = min[i + 1] + Math.min(...increments[i]);
      max[i] = max[i + 1] + Math.max(...increments[i]);
    }
    return { ...row, increments, min, max };
  });
  return { ordered, order, restore: (w) => inverse.map((i) => w[i]).join('') };
}

// Track each open subtotal only until it becomes impossible or guaranteed.
// Loose suffix bounds are safe here: a row stays open whenever in doubt.
const FALSE = -1,
  TRUE = -2;
function step(row, total, index, factory) {
  if (total < 0) return total;
  const p = total + row.increments[index][factory];
  const lo = p + row.min[index + 1],
    hi = p + row.max[index + 1];
  if (lo > row.high || hi < row.low) return FALSE;
  if (lo >= row.low && hi <= row.high) return TRUE;
  return p;
}

function count(ledger, rows, limit) {
  const {
    lots,
    aCount: [min, max],
  } = ledger;
  let layer = new Map([[0, { k: 0, values: rows.map(() => 0), ways: 1n, witness: '' }]]);
  let states = 1;
  for (let i = 0; i < lots.length; i++) {
    const next = new Map();
    for (const node of layer.values()) {
      for (const factory of [0, 1]) {
        const k = node.k + Number(factory === 0);
        if (k > max || k + lots.length - i - 1 < min) continue;
        const values = rows.map((row, r) => step(row, node.values[r], i, factory));
        // Once every remaining sender sequence respects the ledger, k
        // cannot affect any future decision. Keep a representative k.
        const free = k >= min && k + lots.length - i - 1 <= max;
        const key = (free ? '*' : k) + ':' + values.join(',');
        const prev = next.get(key);
        if (prev) prev.ways += node.ways;
        else {
          if (++states > limit || next.size >= 30000) return null;
          next.set(key, { k, values, ways: node.ways, witness: node.witness + 'AB'[factory] });
        }
      }
    }
    layer = next;
  }
  // Group by the set of rows that were true. Count each full assignment
  // once, even if it supports several different subsets of the claims.
  const bins = new Map();
  for (const { values, ways, witness } of layer.values()) {
    const mask = values.reduce((s, v, i) => (v === TRUE ? s | (1 << i) : s), 0);
    const prev = bins.get(mask);
    if (prev) prev.ways += ways;
    else bins.set(mask, { mask, ways, witness });
  }
  return { bins: [...bins.values()], states };
}

export function reconcile(input, books, dictionary, limit = 300000) {
  requireInput(integer(limit) && limit > 0 && limit <= 300000, 'Invalid state budget');
  const rows = compile(input, books, dictionary);
  const { ordered, restore } = arrange(rows, input.ledger.lots.length);
  const table = count(input.ledger, ordered, limit);
  if (!table) return { status: 'INDETERMINATE', reason: 'STATE_LIMIT' };
  const { bins, states } = table;
  for (const bin of bins) bin.witness = restore(bin.witness);
  const full = (1 << rows.length) - 1;
  const selected = (mask) => rows.filter((_, i) => mask & (1 << i));
  const names = (mask) => selected(mask).map((r) => r.id);
  const options = Array.from({ length: full + 1 }, (_, mask) => {
    const matches = bins.filter((b) => (b.mask & mask) === mask);
    return { ways: matches.reduce((n, x) => n + x.ways, 0n), witness: matches[0]?.witness };
  });
  const all = options[0].ways;
  const summary = (mask) => {
    const { ways, witness } = options[mask];
    const contrary = bins.find((b) => (b.mask & mask) !== mask)?.witness;
    return {
      status: ways === 0n ? 'IMPOSSIBLE' : ways === all ? 'CERTAIN' : 'POSSIBLE',
      supporting: String(ways),
      witness: witness ?? null,
      counterexample: contrary ?? null,
    };
  };
  const individual = rows.map(({ id, field, value, measure, inspected, delivered }, i) => ({
    id,
    field,
    value,
    measure,
    inspected,
    delivered,
    ...summary(1 << i),
  }));
  const conflicts = [],
    review = [];
  if (!options[full].ways) {
    // A conflict is irreducible iff removing any one member admits a witness.
    // A review option leaves as many rows as possible jointly supported.
    let cost = Infinity;
    for (let mask = 1; mask <= full; mask++) {
      if (!options[mask].ways) {
        const relax = rows.flatMap(({ id }, i) =>
          mask & (1 << i) ? [{ omit: id, witness: options[mask ^ (1 << i)].witness }] : [],
        );
        if (relax.every((x) => x.witness)) conflicts.push({ rows: names(mask), relax });
      }
      const keep = options[full ^ mask];
      if (!keep.ways) continue;
      const omit = selected(mask);
      if (omit.length < cost) {
        cost = omit.length;
        review.length = 0;
      }
      if (omit.length === cost)
        review.push({
          inspect: names(mask),
          witness: keep.witness,
          exampleReadings: omit.map((row) => ({ id: row.id, value: row.read(keep.witness) })),
        });
    }
  }
  return { ...summary(full), assignments: String(all), individual, conflicts, review, states };
}

// Components share only the ledger. A constant contribution in a row does
// not connect that lot to any variable in the row, but still enters its total.
function factored(ledger, rows, limit) {
  const n = ledger.lots.length,
    [lo, hi] = ledger.aCount;
  const root = Array.from({ length: n }, (_, i) => i);
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const local = rows.map((r, j) => {
    const effect = r.increments.map(([a, b]) => a - b);
    const base = r.increments.reduce((s, p) => s + p[1], 0);
    const ids = effect.flatMap((d, i) => (d ? [i] : []));
    for (const i of ids) root[find(i)] = find(ids[0]);
    return { index: j, first: ids[0], effect, base, low: r.low, high: r.high };
  });
  const active = new Set(local.filter((r) => r.first !== undefined).map((r) => find(r.first)));
  if (active.size <= 1 || (lo === 0 && hi === n)) return null;
  const parts = new Map();
  for (let i = 0; i < n; i++) {
    const key = active.has(find(i)) ? find(i) : -1;
    if (!parts.has(key)) parts.set(key, { lots: [], rules: [] });
    parts.get(key).lots.push(i);
  }
  let fixed = 0;
  for (const r of local) {
    if (r.first !== undefined) parts.get(find(r.first)).rules.push(r);
    else if (r.low <= r.base && r.base <= r.high) fixed |= 1 << r.index;
  }
  let states = 0,
    work = 0;
  function factor(part) {
    const { lots, rules } = part,
      m = lots.length;
    const limits = rules.map((r) => {
      const lower = Array(m + 1).fill(0),
        upper = lower.slice();
      for (let i = m - 1; i >= 0; i--) {
        const delta = r.effect[lots[i]];
        lower[i] = lower[i + 1] + Math.min(0, delta);
        upper[i] = upper[i + 1] + Math.max(0, delta);
      }
      return { lower, upper };
    });
    let layer = [{ k: 0, totals: rules.map((r) => r.base), mask: 0, ways: 1n, witness: '' }];
    for (let i = 0; i < m; i++) {
      const next = new Map();
      for (const node of layer)
        for (const letter of ['A', 'B']) {
          const k = node.k + Number(letter === 'A');
          if (k > hi || k + n - i - 1 < lo) continue;
          let mask = node.mask;
          const totals = node.totals.map((p, h) => {
            if (p === null) return null;
            const r = rules[h],
              { lower, upper } = limits[h];
            const q = p + (letter === 'A' ? r.effect[lots[i]] : 0);
            const a = q + lower[i + 1],
              b = q + upper[i + 1];
            if (a > r.high || b < r.low) return null;
            if (a >= r.low && b <= r.high) {
              mask |= 1 << r.index;
              return null;
            }
            return q;
          });
          const key = k + '|' + mask + '|' + totals.join(',');
          const old = next.get(key);
          if (old) old.ways += node.ways;
          else {
            if (++states > limit || next.size >= 30000) return null;
            next.set(key, { k, totals, mask, ways: node.ways, witness: node.witness + letter });
          }
        }
      layer = next.values();
    }
    return [...layer];
  }
  const order = [],
    seq = [...parts.values()].sort((p, q) => p.lots.length - q.lots.length);
  let merged = [{ mask: fixed, k: 0, ways: 1n, witness: '' }];
  for (const part of seq) {
    const table = factor(part);
    if (!table) return null;
    order.push(...part.lots);
    const next = new Map();
    for (const a of merged)
      for (const b of table) {
        if (++work > 4000000) return null;
        const k = a.k + b.k;
        if (k > hi || k + n - order.length < lo) continue;
        const mask = a.mask | b.mask,
          key = (order.length === n ? 0 : k) * 256 + mask;
        const old = next.get(key);
        if (old) old.ways += a.ways * b.ways;
        else {
          if (++states > limit || next.size >= 30000) return null;
          next.set(key, { k, mask, ways: a.ways * b.ways, witness: a.witness + b.witness });
        }
      }
    merged = [...next.values()];
  }
  const inv = [];
  order.forEach((i, j) => (inv[i] = j));
  for (const x of merged) x.witness = inv.map((i) => x.witness[i]).join('');
  return { bins: merged, states, work };
}

// An optional, narrower contract than reconcile. A fully connected
// instance or excessive state count hands control back to the portfolio.
export function grouped(input, books, dictionary) {
  const rows = compile(input, books, dictionary);
  const { ordered, restore } = arrange(rows, input.ledger.lots.length);
  const table = factored(input.ledger, ordered, 300000);
  if (!table) return null;
  const all = (1 << rows.length) - 1;
  const matching = table.bins.find((x) => x.mask === all);
  const other = table.bins.find((x) => x.mask !== all);
  return {
    basis: 'COUNT',
    status: !matching ? 'IMPOSSIBLE' : other ? 'POSSIBLE' : 'CERTAIN',
    assignments: String(table.bins.reduce((a, x) => a + x.ways, 0n)),
    supporting: String(matching?.ways ?? 0n),
    witness: matching ? restore(matching.witness) : null,
    counterexample: other ? restore(other.witness) : null,
  };
}
