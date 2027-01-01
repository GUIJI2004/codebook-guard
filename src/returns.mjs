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
// whether these are originals or a transcription with at most one error.
export function applyReturn(ledger, books, record) {
  const { lots, aCount } = ledger;
  const fields = Object.keys(record).sort().join(',');
  if (record.source === 'originals' && fields === 'labels,ledgerSha256,source') {
    const result = solve(lots, aCount, books, ledger, record.labels);
    const oneTrip = result.label === 'ASK' ? collect(ledger, books, record.labels) : [];
    return { result, oneTrip };
  }
  if (record.source !== 'copy' || record.maxErrors !== 1
      || fields !== 'labels,ledgerSha256,maxErrors,rechecked,source') {
    throw new Error('Declare originals or a copy with maxErrors 1 and rechecked labels');
  }
  // Validate model and count before excluding alternatives by feasibility.
  solve(lots, aCount, books, ledger);
  const copy = readPairs(record.labels, lots.length);
  const checked = readPairs(record.rechecked, lots.length);
  if (copy.size === 0 || copy.size > 18) throw new Error('Supply 1 to 18 copied labels');
  for (const id of checked.keys()) {
    if (!copy.has(id)) throw new Error('Recheck must refer to a copied label');
  }

  const cases = [];
  for (const id of [0, ...copy.keys()]) {
    const fixed = new Map(copy);
    if (id) fixed.set(id, copy.get(id) === 'A' ? 'B' : 'A');
    if ([...checked].some(([i, f]) => fixed.get(i) !== f)) continue;
    const count = [...fixed.values()].filter(x => x === 'A').length;
    if (count > aCount[1] || count + lots.length - copy.size < aCount[0]) continue;
    cases.push({ id, ...solve(lots, aCount, books, ledger, [...fixed]) });
  }
  if (!cases.length) throw new Error('Inconsistent even allowing one transcription error');

  const min = cases.reduce((a, b) => a.lo <= b.lo ? a : b);
  const max = cases.reduce((a, b) => a.hi >= b.hi ? a : b);
  const { n } = min;
  const label = min.lo * 4 >= n * 3 ? 'MEETS' : max.hi * 4 < n * 3 ? 'BELOW' : 'ASK';
  const result = { lo: min.lo, hi: max.hi, n, label, low: min.low, high: max.high };
  const unchanged = cases.find(x => x.id === 0);
  const report = { result, copyConsistent: Boolean(unchanged) };
  if (cases.some(x => x.label === 'ASK')) {
    return { ...report, action: 'GET_MORE_LABELS', recheck: null };
  }

  // If the copy itself is feasible, every opposite verdict differs from it
  // in one necessary position. Otherwise exactly one label is wrong. Checking
  // the smaller verdict group distinguishes it from all other possibilities.
  const yes = cases.filter(x => x.label === 'MEETS');
  const no = cases.filter(x => x.label === 'BELOW');
  const target = unchanged ? cases.filter(x => x.label !== unchanged.label)
    : (yes.length <= no.length ? yes : no);
  const recheck = target.map(x => x.id).sort((a, b) => a - b);
  return { ...report, action: recheck.length ? 'CHECK_ORIGINALS' : 'SETTLED', recheck };
}
