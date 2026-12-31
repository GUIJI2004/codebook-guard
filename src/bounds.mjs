// Only solve the aggregate question under an explicit, closed two-factory model.
// Callers are responsible for the facts on the receiving ledger and lot boundaries.
export function solve(lots, range, books, context) {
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
    return { i, delta };
  }).sort((a, b) => a.delta - b.delta || a.i - b.i);
  if (!Number.isSafeInteger(4 * n)) throw new Error('Inspection count too large');
  if (!n) throw new Error('No inspected products');

  // Start with all B. For each allowed k, exchange any selected larger
  // delta for a smaller unselected one to minimize the total (reverse for max).
  function extreme(descending) {
    const items = descending ? [...sorted].reverse() : sorted;
    let sum = base, best, kBest;
    for (let k = 0; k <= range[1]; ++k) {
      if (k) sum += items[k - 1].delta;
      if (k < range[0]) continue;
      if (best === undefined || (descending ? sum > best : sum < best)) {
        best = sum;
        kBest = k;
      }
    }
    const labels = Array(m).fill('B');
    for (const { i } of items.slice(0, kBest)) labels[i] = 'A';
    return [best, labels.join('')];
  }

  const [lo, low] = extreme(false);
  const [hi, high] = extreme(true);
  return { lo, hi, n, label: 4 * lo >= 3 * n ? 'MEETS' : 4 * hi < 3 * n ? 'BELOW' : 'ASK', low, high };
}
