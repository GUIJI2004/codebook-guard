import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkDesk} from '../src/desk-proof.mjs';

const read = name => readFileSync(new URL('../'+name, import.meta.url),'utf8').replaceAll('\r\n','\n');
const html = read('desk.html');
const snapshot = JSON.parse(html.match(/<script id="snapshot" type="application\/json">([^<]+)<\/script>/)[1]);

test('the offline reader and inputs match their published sources', () => {
  assert.ok(html.includes(read('src/desk-proof.mjs').replace('export function checkDesk','function checkDesk')));
  assert.deepEqual(snapshot.dense,JSON.parse(read('reports/dense.json')));
  assert.deepEqual(snapshot.trip,JSON.parse(read('reports/collect.json')));
  assert.deepEqual(snapshot.dictionary,JSON.parse(read('data/report-fields.json')));
  assert.deepEqual(snapshot.books,['a','b'].map(f=>JSON.parse(read('data/factory-'+f+'.json'))));
  assert.equal(snapshot.compositionRoot,JSON.parse(read('report/composition.json')).compositionRoot);
  const hash = createHash('sha256').update(read('reports/collect.json')).digest('hex');
  for (const d of snapshot.deliveries) assert.equal(d.reportSha256,hash);
  ['evidence/A','evidence/B','report'].forEach((dir,i)=>{
    const bundle = JSON.parse(read(dir+'/receipt.json'));
    assert.equal(snapshot.receipts[i].objectId,bundle.receipt.returned[0].objectId);
    assert.deepEqual(snapshot.receipts[i].citation, JSON.parse(read(dir+'/cite.json')));
    assert.equal(snapshot.receipts[i].receiptId, JSON.parse(read(dir+'/verify.json')).receiptId);
  });
  assert.doesNotMatch(html, /<(?:script|img|link)[^>]+\s(?:src|href)=/i);
});

test('each displayed alternative preserves every other label and its ledger', () => {
  const {pairs, tied, cases} = checkDesk(snapshot);
  assert.equal(pairs.size,1128);
  assert.deepEqual(tied,[17,24]);
  assert.deepEqual(cases.filter(c=>c.ok).map(c=>c.word),['ABA']);
  let safe=0;
  for(const [key, {from,to,after,same}] of pairs) {
    const changed = [...to].flatMap((v,i)=>v!==from[i]?[i+1]:[]);
    assert.equal(changed.join('/'),key);
    assert.equal(changed.length,2);
    if(same) safe++;
    const totals = snapshot.dense.claims.map(r=>r.lots.reduce((n,k)=>
      n+(to[k-1]==='A'?snapshot.dense.ledger.lots[k-1].length:0),0));
    assert.deepEqual(after,totals);
    assert.equal(same,totals.every((v,i)=>v===snapshot.dense.claims[i].value));
  }
  assert.equal(safe,1);
});

test('a plausible-looking minimum alone cannot establish the proof', () => {
  for(const change of [
    d => d.examples.splice(1),
    d => d.pickup.minimum--,
    d => d.pickup.options[0][0]=17,
    d => d.dense.claims[0].value++,
    d => d.books.reverse(),
    d => d.dictionary.fields.GOOD='failures',
    d => d.receipts.pop(),
    d => d.receipts[1].objectId = '',
    d => delete d.compositionRoot,
    d => d.deliveries.forEach(row => delete row.reportSha256),
    d => d.deliveries[1].id=d.deliveries[0].id,
    d => d.deliveries[0].swapped='CERTAIN',
  ]) {
    const d = structuredClone(snapshot);
    change(d);
    assert.throws(()=>checkDesk(d),/Incomplete or inconsistent/);
  }
});
