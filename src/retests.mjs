// One known factory, one complete lot. Explicit replacement edges decide
// which test results remain live. File order never settles a disagreement.
import { ReportError } from './report.mjs';

function requireInput(ok, message) {
  if (!ok) throw new ReportError(message);
}

function fields(value, names) {
  requireInput(
    value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k)),
    'Unexpected fields',
  );
}

const kinds = ['pass', 'fail', 'uninspected'];
const eventId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(s);

function liveTests(products, events, codes) {
  requireInput(Array.isArray(products) && products.length > 0 && products.length <= 1000 &&
    products.every(s => typeof s === 'string' && /^[0-9]{3}$/.test(s)) &&
    new Set(products).size === products.length, 'Expected unique three-digit products');
  requireInput(Array.isArray(events) && events.length > 0 && events.length <= 2048,
    'Expected 1 to 2048 events');
  const byProduct = new Map([...products].sort().map(id => [id, []]));
  const tests = new Map();
  for (const row of events) {
    fields(row, ['id', 'product', 'status', 'replaces']);
    const { id, product, status, replaces } = row;
    requireInput(eventId(id) && byProduct.has(product) &&
      typeof status === 'string' && Object.hasOwn(codes, status), 'Invalid test');
    requireInput(Array.isArray(replaces) && replaces.every(eventId) &&
      new Set(replaces).size === replaces.length, 'Invalid replacement list');
    const parents = [...replaces].sort();
    const old = tests.get(id);
    if (old) {
      requireInput(old.product === product && old.status === status &&
        old.parents.join(',') === parents.join(','), 'Inconsistent event ID');
    } else tests.set(id, { id, product, status, parents, children: 0 });
  }

  // Count children before removing any. A closed cycle can hide behind
  // a valid live test, so require the traversal to consume the entire log.
  for (const { product, parents } of tests.values()) {
    for (const id of parents) {
      const parent = tests.get(id);
      requireInput(parent?.product === product, 'Missing or cross-product replacement');
      parent.children++;
    }
  }
  const queue = [...tests.values()].filter(t => t.children === 0);
  for (const t of queue) byProduct.get(t.product).push(t.id);
  for (const t of queue) {
    for (const id of t.parents) {
      const parent = tests.get(id);
      if (--parent.children === 0) queue.push(parent);
    }
  }
  requireInput(queue.length === tests.size, 'Replacement cycle');
  return [...byProduct].map(([product, ids]) => {
    requireInput(ids.length, 'A product has no test');
    const choices = new Map();
    for (const id of ids.sort()) {
      const kind = kinds.indexOf(codes[tests.get(id).status]);
      if (!choices.has(kind)) choices.set(kind, id);
    }
    return { product, choices, ids };
  });
}

// With exactly three outcomes, lower and upper bounds are sufficient.
// See RETESTS.md for the matching argument and the one-trip guarantee.
function change({ low, high }, choices, delta) {
  for (const k of choices.keys()) {
    high[k] += delta;
    if (choices.size === 1) low[k] += delta;
  }
}

function bounds(rows) {
  const counts = { low: [0, 0, 0], high: [0, 0, 0] };
  for (const row of rows) change(counts, row.choices, 1);
  return counts;
}

function visit(n, { low, high }, accept) {
  for (let d = n - high[2]; d <= n - low[2]; d++) {
    const last = Math.min(high[0], d - low[1]);
    for (let p = Math.max(low[0], d - high[1]); p <= last; p++) {
      if (accept(p, d)) return true;
    }
  }
  return false;
}

const printed = (p, d) => d === 0 ? null : Math.floor((200 * p + d) / (2 * d));

function witness(rows, [passes, inspected]) {
  const need = [passes, inspected - passes, rows.length - inspected];
  const counts = bounds(rows);
  const events = rows.map(({ choices }) => {
    change(counts, choices, -1);
    for (const [kind, id] of choices) {
      need[kind]--;
      if (need.every((v, i) => counts.low[i] <= v && v <= counts.high[i])) return id;
      need[kind]++;
    }
    throw new Error('Infeasible witness');
  });
  return { passes, inspected, yieldPercent: printed(passes, inspected), events };
}

function recheck(rows, target) {
  const essential = new Map();
  return rows.filter(({ choices }) => {
    if (choices.size === 1) return false;
    // Products offering the same outcomes are interchangeable for this claim.
    const options = [...choices.keys()].sort();
    const key = options.join(',');
    if (!essential.has(key)) {
      const rest = bounds(rows);
      change(rest, choices, -1);
      const flips = visit(rows.length - 1, rest, (p, d) => {
        let yes = false, no = false;
        for (const k of options) {
          if (printed(p + Number(k === 0), d + Number(k !== 2)) === target) yes = true;
          else no = true;
        }
        return yes && no;
      });
      essential.set(key, flips);
    }
    return essential.get(key);
  }).map(({ product, ids }) => ({ product, liveEvents: ids }));
}

export function retests(input, books, dictionary) {
  fields(input, ['factory', 'products', 'complete', 'independent', 'events', 'yieldPercent']);
  const { factory, products, events, yieldPercent } = input;
  requireInput(input.complete === true && input.independent === true,
    'Expected a complete lot with independent product choices');
  requireInput(Number.isSafeInteger(yieldPercent) && yieldPercent >= 0 && yieldPercent <= 100,
    'Expected an integer YIELD from 0 to 100');
  requireInput(factory === 'A' || factory === 'B', 'Expected one known factory');
  const book = books.find(b => b.factory === factory);
  if (!book || book.field !== 'status' || book.revision !== '1' ||
      Object.keys(book.codes).length !== 3 || book.codes['9'] !== 'uninspected' ||
      !['pass', 'fail'].includes(book.codes['0']) || !['pass', 'fail'].includes(book.codes['1']) ||
      book.codes['0'] === book.codes['1'] || dictionary.schema !== 'receiving-report-v1' ||
      dictionary.revision !== '1' || dictionary.codebooks[factory] !== book.revision || dictionary.unit !== 'product' ||
      dictionary.scope !== 'listed-whole-lots' || dictionary.fields.YIELD !== 'passed-over-inspected' ||
      dictionary.percent !== 'nearest-integer-half-up' || dictionary.emptyRatio !== 'undefined')
    throw new Error('Unsupported retest evidence');

  const rows = liveTests(products, events, book.codes);
  const rates = new Set();
  let supporting, opposing;
  visit(rows.length, bounds(rows), (p, d) => {
    const value = printed(p, d);
    rates.add(value);
    if (value === yieldPercent) supporting ??= [p, d];
    else opposing ??= [p, d];
  });
  const mayBeUndefined = rates.delete(null);
  const status = !rates.size ? 'UNDEFINED' : !supporting ? 'IMPOSSIBLE'
    : !opposing ? 'CERTAIN' : 'POSSIBLE';
  return {
    status, factory, yieldPercent, possiblePercents: [...rates].sort((a, b) => a - b),
    mayBeUndefined, recheck: status === 'POSSIBLE' ? recheck(rows, yieldPercent) : [],
    productOrder: rows.map(r => r.product),
    supporting: supporting ? witness(rows, supporting) : null,
    opposing: opposing ? witness(rows, opposing) : null,
  };
}
