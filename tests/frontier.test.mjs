import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/report.mjs';
import { collect } from '../src/joint.mjs';
import { frontier } from '../src/frontier.mjs';
import { cover } from '../src/cover.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path + '.json', import.meta.url)));
const args = [['a', 'b'].map(id => read('data/factory-' + id)), read('data/report-fields')];

test('a residual row contradiction settles a request even on the dense example', () => {
  const q = read('reports/dense');
  for (const value of [0, 1]) {
    q.claims[0].value = value;
    const confirmed = [[q.claims[0].lots[0], 'A']];
    const r = collect({ ...q, confirmed }, ...args);
    assert.equal(r.status, 'IMPOSSIBLE');
    assert.equal(r.basis, 'RESIDUAL_CONTRADICTION');
    assert.equal(r.supporting, '0');
    assert.equal(r.pickup.minimum, 0);
    assert.equal(r.counterexample[confirmed[0][0] - 1], 'A');
  }
});

test('six interleaved eight-bit reports determine exactly one possible assignment', () => {
  const q = read('reports/gap');
  const ids = Array.from({length:48}, (_,i) => i + 1);
  q.ledger.lots = ids.map(i => '1'.repeat(2 ** Math.floor((i - 1) / 6)));
  q.claims = Array.from({length:6}, (_,j) => ({
    id:'row'+j, field:'GOOD', lots:ids.filter(i => (i-1)%6===j), value:85,
  }));
  q.ledger.aCount = [24,24];
  const r = collect(q,...args);
  const word = 'AAAAAABBBBBB'.repeat(4);
  assert.equal(r.basis, 'DIAGRAM');
  assert.equal(r.supporting,'1');
  assert.equal(r.witness,word);
  assert.equal(r.pickup.minimum,24);
  assert.deepEqual(r.pickup.options.map(a=>a.join(',')).sort(),
    ['A','B'].map(s=>ids.filter(i=>word[i-1]===s).join(',')).sort());
  q.ledger.aCount = [23,25];
  assert.deepEqual(collect(q,...args).pickup.options,[ids]);
  const rows = compile(q,...args);
  assert.equal(frontier(rows,48,23,25,1),null);
  assert.equal(cover(rows,48,24,0),null);
});

test('rounded totals and legal flips agree with all subset projections', () => {
  const q = read('reports/gap');
  q.ledger.lots = ['1'.repeat(120), '1', '0', '9'.repeat(200), '11', '00', '01'];
  const ids = q.ledger.lots.map((_,i) => i+1);
  q.claims = [{id:'share', field:'SHARE', lots:ids, value:37}];
  const bits = Array.from({length:128}, (_,i)=>i);
  const set = mask => ids.filter(i=>mask & 1<<(i-1));
  for (const [lo,hi] of [[3,3],[3,4],[0,7],[1,2]]) {
    q.ledger.aCount = [lo,hi];
    const rows = compile(q,...args);
    const g = frontier(rows,7,lo,hi);
    const legal = bits.filter(i => set(i).length >= lo && set(i).length <= hi);
    const yes = legal.filter(mask => rows[0].read(ids.map(i=>set(mask).includes(i)?'A':'B').join('')) === 37);
    const no = legal.filter(i=>!yes.includes(i));
    const safe = bits.filter(m=>yes.every(x=>no.every(y=>(x&m)!==(y&m)))).map(set);
    const min = Math.min(...safe.map(s=>s.length));
    assert.equal(g.count,BigInt(yes.length));
    assert.deepEqual(g.pickup.options.map(a=>a.join(',')).sort(),
      safe.filter(s=>s.length===min).map(a=>a.join(',')).sort());
  }
});
