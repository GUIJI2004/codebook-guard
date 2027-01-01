import { cover } from './cover.mjs';
import { frontier } from './frontier.mjs';
import { proveRows } from './proof.mjs';
import { repeated } from './repeated.mjs';
import { compile, ReportError } from './report.mjs';

function choose(n, k) {
  let r = 1n;
  for (let i = 1; i <= k; i++) r = (r * BigInt(n - i + 1)) / BigInt(i);
  return r;
}
const allOf = (n) => Array.from({ length: n }, (_, i) => i);
function counter(rows, n, lo, hi) {
  // Each field is monotone in its pass total. Extremizing each one is
  // enough to exhibit a violation of their conjunction, if any.
  for (const r of rows) {
    const order = allOf(n).sort(
      (i, j) => r.increments[i][0] - r.increments[i][1] - r.increments[j][0] + r.increments[j][1],
    );
    for (const ids of [order, [...order].reverse()]) {
      const w = Array(n).fill('B');
      for (let k = 0; k <= hi; k++) {
        if (k) w[ids[k - 1]] = 'A';
        if (k >= lo && r.read(w.join('')) !== r.value) return w.join('');
      }
    }
  }
}
export function joint(input, books, dictionary, pickup = false) {
  const rows = compile(input, books, dictionary);
  const {
    lots,
    aCount: [lo, hi],
  } = input.ledger;
  return solveJoint(rows, lots.length, lo, hi, pickup);
}
function solveJoint(rows, n, lo, hi, pickup) {
  if (pickup && n <= 18 && rows.some((r) => r.low < r.high)) return roundedPlan(rows, n, lo, hi);
  const track = pickup ? planTracker(n, lo, hi, rows) : null;
  let total = 0n;
  for (let k = lo; k <= hi; k++) total += choose(n, k);
  const bad = counter(rows, n, lo, hi);
  const answer = (ways, witness = null) => {
    const status = !ways ? 'IMPOSSIBLE' : bad ? 'POSSIBLE' : 'CERTAIN';
    return {
      status,
      ...(track ? { pickup: track.plan(status) } : {}),
      assignments: String(total),
      supporting: String(ways),
      witness,
      counterexample: bad ?? null,
    };
  };
  if (!bad) return answer(total, 'A'.repeat(lo) + 'B'.repeat(n - lo));
  const unknown = { status: 'INDETERMINATE', reason: 'JOINT_LIMIT' };
  if (n > 38) return unknown;
  const a = Array(n).fill(0n),
    b = a.slice();
  let unit = 1n,
    targets = [0n];
  function add(pairs, min, max) {
    let lower = 0,
      upper = 0;
    for (let i = 0; i < n; i++) {
      const [u, v] = pairs[i],
        offset = Math.min(u, v);
      lower += offset;
      upper += Math.max(u, v);
      a[i] += unit * BigInt(u - offset);
      b[i] += unit * BigInt(v - offset);
    }
    min = Math.max(lower, min);
    max = Math.min(max, upper);
    if (min > max) return false;
    if (targets.length * (max - min + 1) > 32) return null;
    const next = [];
    for (let value = min; value <= max; value++)
      for (const t of targets) next.push(t + BigInt(value - lower) * unit);
    targets = next;
    unit *= BigInt(upper - lower + 1);
    return true;
  }
  for (const row of rows) {
    const r = add(row.increments, row.low, row.high);
    if (r === null) return unknown;
    if (!r) return answer(0n);
  }
  if (
    (lo !== 0 || hi !== n) &&
    !add(
      a.map(() => [1, 0]),
      lo,
      hi,
    )
  )
    return unknown;
  const cut = Math.floor(n / 2);
  if (2 ** (n - cut) * targets.length > 4000000) return unknown;
  function visit(i, end, sum, code, fn) {
    if (i === end) {
      fn(sum, code);
      return;
    }
    visit(i + 1, end, sum + a[i], code * 2 + 1, fn);
    visit(i + 1, end, sum + b[i], code * 2, fn);
  }
  const map = new Map();
  visit(0, cut, 0n, 0, (sum, code) => {
    const t = map.get(sum);
    if (t) t.count++;
    else map.set(sum, { count: 1, code });
  });
  const decode = (bits, m) =>
    allOf(m)
      .map((j) => (bits & (1 << (m - 1 - j)) ? 'A' : 'B'))
      .join('');
  // n <= 38, so the integer count never exceeds the safe number range.
  let ways = 0,
    witness = null;
  visit(cut, n, 0n, 0, (sum, code) => {
    for (const target of targets) {
      const t = map.get(target - sum);
      if (!t) continue;
      ways += t.count;
      if (track?.single) {
        const right = decode(code, n - cut),
          s = decode(t.code, cut) + right;
        track.note(s);
        const k = s.split('A').length - 1;
        if (lo === hi || k > lo) t.high ??= right;
        if (lo !== hi && k < hi) t.low ??= right;
      }
      witness ??= decode(t.code, cut) + decode(code, n - cut);
    }
  });
  if (witness && track?.single) {
    visit(0, cut, 0n, 0, (sum, code) => {
      const t = map.get(sum);
      if (code !== t.code) {
        if (t.high) track.note(decode(code, cut) + t.high);
        if (t.low && t.low !== t.high) track.note(decode(code, cut) + t.low);
      }
    });
  }
  if (witness && rows.some((r) => r.read(witness) !== r.value)) throw Error('Witness mismatch');
  return answer(BigInt(ways), witness);
}

function planTracker(n, lo, hi, rows) {
  const single = rows.every((r) => r.low === r.high);
  const effects = allOf(n).map((i) => rows.map((r) => r.increments[i][0] - r.increments[i][1]));
  const required = new Set(),
    omitIfFixed = lo === hi;
  let groups = [allOf(n)];
  function note(w) {
    if (!single) return;
    if (omitIfFixed) {
      if (groups.length === n) return;
      const next = [];
      for (const group of groups) {
        const a = [],
          b = [];
        for (const i of group) (w[i] === 'A' ? a : b).push(i);
        if (a.length) next.push(a);
        if (b.length) next.push(b);
      }
      groups = next;
    } else {
      const count = w.split('A').length - 1;
      for (let i = 0; i < n; i++) {
        if ((w[i] === 'A' ? count > lo : count < hi) && effects[i].some(Boolean))
          required.add(i + 1);
      }
    }
  }
  function plan(status) {
    if (status === 'INDETERMINATE') return { state: 'UNAVAILABLE' };
    if (status !== 'POSSIBLE') return { state: 'EXACT', minimum: 0, options: [[]] };
    if (!single) return { state: 'UNAVAILABLE', reason: 'MULTIPLE_READINGS' };
    if (!omitIfFixed) {
      return {
        state: 'EXACT',
        minimum: required.size,
        options: [[...required].sort((a, b) => a - b)],
      };
    }
    const signature = effects.map((v) => v.join(','));
    const parts = [];
    for (const i of allOf(n)) {
      const part = parts.find(
        (g) =>
          signature[i] === signature[g[0]] ||
          groups.some((block) => block.includes(i) && block.includes(g[0])),
      );
      if (part) part.push(i);
      else parts.push([i]);
    }
    const max = Math.max(...parts.map((p) => p.length));
    const options = parts
      .filter((p) => p.length === max)
      .map((p) =>
        allOf(n)
          .filter((i) => !p.includes(i))
          .map((i) => i + 1),
      );
    return { state: 'EXACT', minimum: n - max, options };
  }
  return { note, plan, single };
}

// Only trusted originals are admissible. Re-solve after conditioning on
// actual labels, even when the caller claims to have completed a plan.
export function collect(input, books, dictionary) {
  const valid = (ok, message) => {
    if (!ok) throw new ReportError(message);
  };
  valid(input && typeof input === 'object' && !Array.isArray(input), 'Expected a report');
  const { confirmed = [], ...report } = input;
  const original = compile(report, books, dictionary);
  valid(Array.isArray(confirmed), 'Expected confirmed label pairs');
  const {
    lots,
    aCount: [min, max],
  } = report.ledger;
  const known = new Map();
  let count = 0;
  for (const pair of confirmed) {
    valid(Array.isArray(pair) && pair.length === 2, 'Expected one lot and sender per pair');
    const [number, letter] = pair;
    valid(Number.isInteger(number) && number >= 1 && number <= lots.length, 'Lot out of range');
    valid(!known.has(number - 1) && ['A', 'B'].includes(letter), 'Repeated lot or unknown sender');
    known.set(number - 1, letter);
    if (letter === 'A') count++;
  }
  const ids = allOf(lots.length).filter((i) => !known.has(i));
  const lo = Math.max(0, min - count),
    hi = Math.min(ids.length, max - count);
  valid(lo <= hi, 'Confirmed labels contradict the ledger');
  function expand(short) {
    let j = 0;
    return lots.map((_, i) => (known.has(i) ? known.get(i) : short[j++])).join('');
  }
  if (!ids.length) {
    const actual = expand('');
    const ok = original.every((r) => r.read(actual) === r.value);
    return {
      status: ok ? 'CERTAIN' : 'IMPOSSIBLE',
      assignments: '1',
      supporting: ok ? '1' : '0',
      witness: ok ? actual : null,
      counterexample: ok ? null : actual,
      pickup: { state: 'EXACT', minimum: 0, options: [[]] },
    };
  }
  const rows = original.map((r) => {
    let value = 0;
    for (const [i, f] of known) value += r.increments[i][f === 'A' ? 0 : 1];
    return {
      ...r,
      low: r.low - value,
      high: r.high - value,
      increments: ids.map((i) => r.increments[i]),
      read: (w) => r.read(expand(w)),
    };
  });
  let result = solveJoint(rows, ids.length, lo, hi, true);
  if (result.status === 'INDETERMINATE' && lo === hi && ids.length > 38) {
    result = sparsePlan(rows, ids.length, lo, hi, true);
  }
  if (result.status === 'INDETERMINATE' || result.pickup?.state === 'UNAVAILABLE') {
    const compressed = repeated(rows, ids.length, lo, hi);
    if (compressed.status !== 'INDETERMINATE') result = compressed;
  }
  if (result.status === 'INDETERMINATE' || result.pickup?.state === 'UNAVAILABLE') {
    const n = ids.length;
    const proof = proveRows(rows, n, lo, hi, 3);
    const graph = proof.certificate ? null : frontier(rows, n, lo, hi);
    if (graph || proof.certificate) {
      let total = 0n;
      for (let k = lo; k <= hi; k++) total += choose(n, k);
      const count = graph?.count ?? 0n;
      result = {
        status: !count ? 'IMPOSSIBLE' : count === total ? 'CERTAIN' : 'POSSIBLE',
        assignments: String(total), supporting: String(count),
        witness: graph?.witness ?? null, counterexample: counter(rows, n, lo, hi) ?? null,
        pickup: graph?.pickup ?? { state: 'EXACT', minimum: 0, options: [[]] },
        ...(graph ? { basis: 'DIAGRAM', states: graph.states }
          : { basis: 'RESIDUAL_CONTRADICTION', certificate: proof.certificate }),
      };
    }
  }
  if (lo === hi && result.status === 'INDETERMINATE') {
    const plan = cover(rows, ids.length, lo);
    if (plan) {
      plan.certificate.examples = plan.certificate.examples.map(expand);
      result = plan;
    }
  }
  for (const key of ['witness', 'counterexample'])
    if (result[key]) result[key] = expand(result[key]);
  if (result.pickup?.options)
    result.pickup.options = result.pickup.options.map((indices) =>
      indices.map((i) => ids[i - 1] + 1),
    );
  return result;
}

// A rounded field may accept several counts. Different contributions
// are not enough to prove that an exchange leaves the accepted band.
// For small residual ledgers, check the actual decision on each neighbor.
function roundedPlan(rows, n, lo, hi) {
  const size = 1 << n,
    tags = new Uint8Array(size),
    totals = rows.map(() => 0);
  let yes = null,
    no = null,
    count = 0,
    all = 0;
  function fill(i, k, mask) {
    if (k > hi || k + n - i < lo) return;
    if (i === n) {
      const ok = rows.every((r, j) => r.low <= totals[j] && totals[j] <= r.high);
      tags[mask] = ok ? 2 : 1;
      if (ok) {
        count++;
        yes ??= mask;
      } else no ??= mask;
      all++;
      return;
    }
    for (const side of [0, 1]) {
      for (let j = 0; j < rows.length; j++) totals[j] += rows[j].increments[i][side];
      fill(i + 1, k + Number(!side), side ? mask : mask | (1 << i));
      for (let j = 0; j < rows.length; j++) totals[j] -= rows[j].increments[i][side];
    }
  }
  fill(0, 0, 0);
  const word = (mask) =>
    mask === null
      ? null
      : allOf(n)
          .map((i) => (mask & (1 << i) ? 'A' : 'B'))
          .join('');
  const result = {
    status: !count ? 'IMPOSSIBLE' : count === all ? 'CERTAIN' : 'POSSIBLE',
    witness: word(yes),
    counterexample: word(no),
    assignments: String(all),
    supporting: String(count),
    pickup: { state: 'EXACT', minimum: 0, options: [[]] },
  };
  if (!count || count === all) return result;
  function changes(bits) {
    for (let mask = 0; mask < size; mask++)
      if (tags[mask] === 2 && tags[mask ^ bits] === 1) return true;
    return false;
  }
  if (lo !== hi) {
    const required = allOf(n)
      .filter((i) => changes(1 << i))
      .map((i) => i + 1);
    result.pickup = { state: 'EXACT', minimum: required.length, options: [required] };
    return result;
  }
  const parts = [];
  for (const i of allOf(n)) {
    // Equal A/B bits would change the total by two when both are
    // flipped and cannot form a legal edge under an exact ledger.
    const part = parts.find((g) => !changes((1 << i) | (1 << g[0])));
    if (part) part.push(i);
    else parts.push([i]);
  }
  const max = Math.max(...parts.map((p) => p.length));
  result.pickup = {
    state: 'EXACT',
    minimum: n - max,
    options: parts
      .filter((g) => g.length === max)
      .map((g) =>
        allOf(n)
          .filter((i) => !g.includes(i))
          .map((i) => i + 1),
      ),
  };
  return result;
}

// Enumerate small fixed minorities. The first chosen index in the right
// half gives each legal selection exactly one split, even with repeated lots.
export function minority(input, books, dictionary) {
  const rows = compile(input, books, dictionary);
  const {
    lots,
    aCount: [lo, hi],
  } = input.ledger;
  return sparsePlan(rows, lots.length, lo, hi, false);
}
function sparsePlan(rows, n, lo, hi, planning) {
  const k = Math.min(lo, n - lo),
    small = lo <= n - lo ? 0 : 1;
  const skip = { status: 'INDETERMINATE', reason: 'MINORITY_LIMIT' };
  if (lo !== hi || k > 7 || rows.some((r) => r.low < r.high)) return skip;
  const left = Math.floor(k / 2),
    right = k - left;
  if (choose(n, left) > 400000n || choose(n, right) > 4000000n) return skip;
  const track = planning ? planTracker(n, lo, hi, rows) : null;
  const total = choose(n, k);
  const opposite = counter(rows, n, lo, hi);
  const finish = (ways, witness = null) => ({
    ...(track
      ? { pickup: track.plan(!ways ? 'IMPOSSIBLE' : opposite ? 'POSSIBLE' : 'CERTAIN') }
      : {}),
    status: !ways ? 'IMPOSSIBLE' : opposite ? 'POSSIBLE' : 'CERTAIN',
    supporting: String(ways),
    assignments: String(total),
    witness,
    counterexample: opposite ?? null,
  });
  if (!opposite) return finish(total, 'A'.repeat(lo) + 'B'.repeat(n - lo));
  if (!k || rows.some((r) => r.low > r.high)) return finish(0);
  const increments = Array(n).fill(0n);
  let target = 0n,
    unit = 1n;
  for (const r of rows) {
    let min = 0,
      max = 0,
      needed = r.low;
    for (let i = 0; i < n; i++) {
      const pair = r.increments[i],
        v = pair[small] - pair[1 - small];
      needed -= pair[1 - small];
      min += Math.min(v, 0);
      max += Math.max(v, 0);
      increments[i] += unit * BigInt(v);
    }
    if (needed < min || needed > max) return finish(0);
    target += BigInt(needed) * unit;
    unit *= BigInt(max - min + 1);
  }
  const table = new Map();
  if (left === 0) table.set(0n, { count: 1, ids: [] });
  let ways = 0,
    witness = null;
  const path = [];
  function record(start, end, remaining, sum) {
    if (!remaining) {
      const entry = table.get(sum);
      if (entry) {
        entry.count++;
        // Entries are added in order of increasing split point.
        if (track) (entry.pending ??= []).push(path.slice());
      } else table.set(sum, { count: 1, ids: path.slice() });
      return;
    }
    for (let i = start; i <= end - remaining; i++) {
      path.push(i);
      record(i + 1, end, remaining - 1, sum + increments[i]);
      path.pop();
    }
  }
  function lookup(start, remaining, need) {
    if (!remaining) {
      const t = table.get(need);
      if (!t) return;
      ways += t.count;
      if (!witness || track) {
        const w = Array(n).fill('AB'[1 - small]);
        for (const i of path) w[i] = 'AB'[small];
        const observe = (ids) => {
          for (const i of ids) w[i] = 'AB'[small];
          const word = w.join('');
          witness ??= word;
          if (track) track.note(word);
          for (const i of ids) w[i] = 'AB'[1 - small];
        };
        observe(t.ids);
        // Each right choice touches a left representative. Every new left
        // choice is observed with the first compatible right choice.
        if (t.pending) {
          for (const ids of t.pending) observe(ids);
          t.pending = undefined;
        }
      }
      return;
    }
    for (let i = start; i <= n - remaining; i++) {
      path.push(i);
      lookup(i + 1, remaining - 1, need - increments[i]);
      path.pop();
    }
  }
  for (let j = left; j <= n - right; j++) {
    if (left) {
      path.push(j - 1);
      record(0, j - 1, left - 1, increments[j - 1]);
      path.pop();
    }
    path.push(j);
    lookup(j + 1, right - 1, target - increments[j]);
    path.pop();
  }
  if (
    witness &&
    (witness.split('A').length - 1 !== lo || rows.some((r) => r.read(witness) !== r.value))
  )
    throw new Error('Minority witness failed replay');
  return finish(ways, witness);
}
