import { collect } from './trip.mjs';
import { solve } from './bounds.mjs';

function readPairs(pairs, count) {
  if (!Array.isArray(pairs)) throw new Error('Expected label pairs');
  const result = new Map();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid pair');
    const [i, sender] = pair;
    if (!Number.isInteger(i) || i < 1 || i > count || !['A', 'B'].includes(sender)) {
      throw new Error('Invalid lot number or sender');
    }
    if (result.has(i)) throw new Error('Duplicate lot number');
    result.set(i, sender);
  }
  return result;
}

// The caller checks ledgerSha256. The receiver must independently establish
// whether these are originals or a transcription bounded by the stated error count.
export function applyReturn(ledger, books, record) {
  const { lots, aCount } = ledger;
  const fields = Object.keys(record).sort().join(',');
  if (record.source === 'originals' && fields === 'labels,ledgerSha256,source') {
    const result = solve(lots, aCount, books, ledger, record.labels);
    const oneTrip = result.label === 'ASK' ? collect(ledger, books, record.labels) : [];
    return { result, oneTrip };
  }
  if (record.source !== 'copy' || ![1, 2].includes(record.maxErrors)
      || fields !== 'labels,ledgerSha256,maxErrors,rechecked,source') {
    throw new Error('Declare originals or a copy with maxErrors 1 or 2 and rechecked labels');
  }
  // Validate model and count before excluding alternatives by feasibility.
  solve(lots, aCount, books, ledger);
  const copy = readPairs(record.labels, lots.length);
  const checked = readPairs(record.rechecked, lots.length);
  if (copy.size === 0 || copy.size > 18) throw new Error('Supply 1 to 18 copied labels');
  for (const id of checked.keys()) {
    if (!copy.has(id)) throw new Error('Recheck must refer to a copied label');
  }

  const ids = [...copy.keys()].sort((a, b) => a - b);
  const cases = [];
  // A set bit means the corresponding copied value was wrong.
  function consider(mask) {
    const fixed = ids.map((id, i) => {
      const sender = copy.get(id);
      const other = sender === 'A' ? 'B' : 'A';
      return [id, mask & (1 << i) ? other : sender];
    });
    if (fixed.some(([i, f]) => checked.has(i) && checked.get(i) !== f)) return;
    const count = fixed.filter(([, f]) => f === 'A').length;
    if (count > aCount[1] || count + lots.length - fixed.length < aCount[0]) return;
    cases.push({ mask, ...solve(lots, aCount, books, ledger, fixed) });
  }
  consider(0);
  for (let i = 0; i < ids.length; i++) {
    consider(1 << i);
    if (record.maxErrors === 2) {
      for (let j = 0; j < i; j++) consider((1 << i) | (1 << j));
    }
  }
  if (!cases.length) throw new Error('Inconsistent with the declared transcription limit');

  const min = cases.reduce((a, b) => a.lo <= b.lo ? a : b);
  const max = cases.reduce((a, b) => a.hi >= b.hi ? a : b);
  const { n } = min;
  const label = min.lo * 4 >= n * 3 ? 'MEETS' : max.hi * 4 < n * 3 ? 'BELOW' : 'ASK';
  const result = { lo: min.lo, hi: max.hi, n, label, low: min.low, high: max.high };
  const report = {
    result, maxErrors: record.maxErrors, copyConsistent: cases.some(x => x.mask === 0),
  };
  if (cases.some(x => x.label === 'ASK')) {
    return { ...report, action: 'GET_MORE_LABELS', recheck: null };
  }

  if (label !== 'ASK') return { ...report, action: 'SETTLED', recheck: [] };
  const yes = cases.filter(x => x.label === 'MEETS');
  const no = cases.filter(x => x.label === 'BELOW');
  // With one error, either each opposite correction must be checked
  // against the unchanged copy, or exactly one bit is wrong and testing
  // the smaller verdict group suffices. Keep this path linear in cases.
  const unchanged = cases.find(x => !x.mask);
  const target = unchanged ? cases.filter(x => x.label !== unchanged.label)
    : (yes.length <= no.length ? yes : no);
  const recheck = record.maxErrors === 1
    ? target.map(x => ids[31 - Math.clz32(x.mask)])
    : shortestCheck(ids, yes, no);
  return { ...report, action: 'CHECK_ORIGINALS', recheck };
}

// A request fails if two opposite verdicts agree at every checked position.
// Mark each pair's entire agreement set, then all subsets. Since the copy
// is common to both candidates, their difference is the XOR of corrections.
function shortestCheck(ids, yes, no) {
  const full = (1 << ids.length) - 1;
  const fails = new Uint8Array(full + 1);
  for (const a of yes) {
    for (const b of no) fails[full ^ a.mask ^ b.mask] = 1;
  }
  let best = full;
  const size = new Uint8Array(full + 1);
  for (let i = 1; i <= full; i++) size[i] = size[i & (i - 1)] + 1;
  for (let mask = full; mask > 0; mask--) {
    if (fails[mask]) {
      for (let bits = mask; bits; bits &= bits - 1) fails[mask ^ (bits & -bits)] = 1;
    } else if (size[mask] <= size[best]) {
      best = mask;
    }
  }
  return ids.filter((_, i) => best & (1 << i));
}
