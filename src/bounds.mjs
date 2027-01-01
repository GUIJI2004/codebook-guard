// Only solve the aggregate question under an explicit, closed two-factory model.
// Callers are responsible for the facts on the receiving ledger and lot boundaries.
export function solve(...args) {
  return bounds(prepare(...args));
}

export function prepare(lots, range, books, context, confirmed = []) {
  if (context?.pureLots !== true || context?.closedPair !== true) {
    throw new Error('Unsupported provenance assumptions');
  }
  if (!Array.isArray(lots) || !lots.length) throw new Error('No lots');
  const m = lots.length;
  if (!Array.isArray(range) || range.length !== 2 || !Number.isSafeInteger(range[0])
      || !Number.isSafeInteger(range[1])
      || range[0] < 0 || range[1] > m || range[1] < range[0]) throw new Error('Invalid ledger');
  if (!Array.isArray(books) || books.length !== 2 || books[0]?.factory !== 'A' || books[1]?.factory !== 'B'
      || !books.every(book => book.field === 'status' && book.codes)) {
    throw new Error('Incomplete books');
  }
  if (!Array.isArray(confirmed)) throw new Error('Expected a list of label pairs');
  const fixed = new Map();
  let fixedA = 0;
  for (const pair of confirmed) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid label pair');
    const [number, factory] = pair;
    if (!Number.isSafeInteger(number) || number < 1 || number > m || !['A', 'B'].includes(factory)) {
      throw new Error('Invalid lot number or sender');
    }
    if (fixed.has(number - 1)) throw new Error('Duplicate lot number');
    fixed.set(number - 1, factory);
    if (factory === 'A') fixedA++;
  }
  const min = Math.max(0, range[0] - fixedA);
  const max = Math.min(m - fixed.size, range[1] - fixedA);
  if (min > max) throw new Error('Labels contradict the ledger');

  let n = 0, base = 0;
  const sorted = Array.from(lots, (lot, i) => {
    if (typeof lot !== 'string' || lot.length === 0) throw new Error('Invalid lot');
    let delta = 0;
    for (const code of lot) {
      const [a, b] = books.map(book => Object.hasOwn(book.codes, code) ? book.codes[code] : null);
      if (![a, b].every(v => ['pass','fail','uninspected'].includes(v))) {
        throw new Error('Unknown status');
      }
      if ((a === 'uninspected') !== (b === 'uninspected')) throw new Error('Changing denominator');
      if (b === 'uninspected') continue;
      n++;
      base += Number(b === 'pass');
      delta += Number(a === 'pass') - Number(b === 'pass');
    }
    if (fixed.get(i) === 'A') base += delta;
    return { i, delta };
  }).filter(x => !fixed.has(x.i)).sort((a, b) => a.delta - b.delta || a.i - b.i);
  if (!Number.isSafeInteger(4 * n)) throw new Error('Inspection count too large');
  if (!n) throw new Error('No inspected products');

  return { n, m, min, max, fixed, sorted, base };
}

export function bounds({ n, m, min, max, fixed, sorted, base }) {
  // Start with each unknown lot assigned to B. For each allowed k, exchange any selected larger
  // delta for a smaller unselected one to minimize the total (reverse for max).
  function extreme(descending) {
    const items = descending ? [...sorted].reverse() : sorted;
    let sum = base, best, kBest;
    for (let k = 0; k <= max; ++k) {
      if (k) sum += items[k - 1].delta;
      if (k < min) continue;
      if (best === undefined || (descending ? sum > best : sum < best)) {
        best = sum;
        kBest = k;
      }
    }
    const labels = Array(m).fill('B');
    for (const [i, sender] of fixed) labels[i] = sender;
    for (const { i } of items.slice(0, kBest)) labels[i] = 'A';
    return [best, labels.join('')];
  }

  const [lo, low] = extreme(false);
  const [hi, high] = extreme(true);
  return { lo, hi, n, label: 4 * lo >= 3 * n ? 'MEETS' : 4 * hi < 3 * n ? 'BELOW' : 'ASK', low, high };
}
