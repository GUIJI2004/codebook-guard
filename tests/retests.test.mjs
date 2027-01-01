import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { retests } from '../src/retests.mjs';
import { inspect } from '../src/inspect.mjs';

const load = name => JSON.parse(readFileSync(new URL('../' + name + '.json', import.meta.url)));
const books = [load('data/factory-a'), load('data/factory-b')];
const dictionary = load('data/report-fields');
const sample = load('reports/retests');
const run = x => retests(x, books, dictionary);
const checked = x => inspect(Buffer.from(JSON.stringify(x)), { books, dictionary }, retests);

test('the last record is retired, and only 002 can change the 100% claim', () => {
  const result = run(sample);
  assert.equal(result.status, 'POSSIBLE');
  assert.deepEqual(result.possiblePercents, [50, 67, 100]);
  assert.deepEqual(result.recheck, [{ product: '002', liveEvents: ['b1', 'b2'] }]);
  assert.ok(result.supporting.events.includes('b2'));
  assert.ok(result.opposing.events.includes('b1'));
  const events = [...sample.events].reverse().concat(sample.events);
  assert.deepEqual(run({ ...sample, products: [...sample.products].reverse(), events }), result);
  assert.equal(run({ ...sample, yieldPercent: 60 }).status, 'IMPOSSIBLE');
  assert.deepEqual(run({ ...sample, factory: 'B' }).possiblePercents, [0, 33, 50]);
});

test('an explicit correction can resolve multiple heads', () => {
  const final = { id: 'b3', product: '002', status: '9', replaces: ['b1', 'b2'] };
  const events = [final, ...sample.events, { ...final, replaces: ['b2', 'b1'] }];
  const r = run({ ...sample, events });
  assert.equal(r.status, 'CERTAIN');
  assert.equal(r.opposing, null);
  assert.deepEqual(r.possiblePercents, [100]);
  assert.deepEqual(r.recheck, []);
  assert.ok(r.supporting.events.includes('b3'));
});

function lot(sets, yieldPercent) {
  const products = sets.map((_, i) => String(i).padStart(3, '0'));
  const events = sets.flatMap((set, i) => [...set].map((status, k) =>
    ({ id: products[i] + '-' + k, product: products[i], status, replaces: [] })));
  return { ...sample, products, events, yieldPercent };
}

test('half rounds up, no tests is not zero, multiple IDs may agree', () => {
  assert.equal(run(lot(['1', ...Array(7).fill('0')], 13)).status, 'CERTAIN');
  assert.equal(run(lot(['99'], 0)).status, 'UNDEFINED');
  const r = run(lot(['09'], 0));
  assert.equal(r.status, 'POSSIBLE');
  assert.equal(r.mayBeUndefined, true);
  assert.equal(r.opposing.yieldPercent, null);
  assert.deepEqual(r.possiblePercents, [0]);
  assert.equal(r.recheck.length, 1);
  assert.equal(run(lot(['11'], 100)).status, 'CERTAIN');
});

test('fail closed on malformed, incomplete or contradictory input', () => {
  const [first, second, ...rest] = sample.events;
  const change = patch => ({ events: [{ ...first, ...patch }, second, ...rest] });
  const extra = row => ({ events: [...sample.events, row] });
  for (const patch of [
    { complete: false }, { independent: false }, { factory: 'C' }, { extra: true },
    { products: ['001', '001', '002', '003'] }, { products: [...sample.products, '004'] },
    { yieldPercent: '100' }, { yieldPercent: 101 }, { yieldPercent: -1 },
    change({ id: 'two words' }), change({ product: '005' }), change({ status: '2' }),
    change({ status: 0 }), change({ replaces: ['unknown'] }), change({ replaces: ['b1'] }),
    change({ replaces: ['a0', 'a0'] }), change({ replaces: ['a1'] }),
    extra({ ...first, status: '9' }), extra({ ...first, replaces: [] }),
    { events: [...sample.events.slice(0, -1), { ...rest.at(-1), replaces: ['a1'] }] },
    { events: Array(2049).fill(first) },
  ]) assert.equal(checked({ ...sample, ...patch }).status, 'INVALID');
  const raw = JSON.stringify(sample).replace('"id":', '"\\u0069d":"dup","id":');
  assert.equal(inspect(Buffer.from(raw), { books, dictionary }, retests).status, 'INVALID');
  assert.throws(() => retests(sample, books, { ...dictionary, percent: 'truncated' }),
    /Unsupported retest evidence/);
});

test('match direct enumeration for all three-product outcome sets', () => {
  const sets = ['0', '1', '9', '01', '09', '19', '019'];
  for (const a of sets) for (const b of sets) for (const c of sets) {
    const rates = new Map();
    for (const x of a) for (const y of b) for (const z of c) {
      const tested = [x, y, z].filter(s => s !== '9');
      const good = tested.filter(s => s === '1').length;
      rates.set(x + y + z, tested.length ? Math.round(100 * good / tested.length) : null);
    }
    const values = new Set(rates.values());
    const empty = values.delete(null);
    for (const target of [0, 33, 50, 60, 67, 100]) {
      const input = lot([a, b, c], target);
      const r = run(input);
      assert.deepEqual(r.possiblePercents, [...values].sort((x, y) => x - y));
      assert.equal(r.mayBeUndefined, empty);
      const yes = [], no = [];
      for (const [key, rate] of rates) (rate === target ? yes : no).push(key);
      const needed = input.products.filter((_, i) => {
        const omit = key => key.slice(0, i) + key.slice(i + 1);
        return yes.some(y => no.some(n => omit(y) === omit(n)));
      });
      assert.deepEqual(r.recheck.map(x => x.product), needed);
      for (const [w, pool] of [[r.supporting, yes], [r.opposing, no]]) {
        if (!pool.length) assert.equal(w, null);
        else {
          const key = w.events.map(id => input.events.find(e => e.id === id).status).join('');
          assert.ok(pool.includes(key));
          assert.equal(w.yieldPercent, rates.get(key));
        }
      }
    }
  }
});
