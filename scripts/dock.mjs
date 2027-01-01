import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { receiveReports } from '../src/report-pack.mjs';
import { ticket } from '../src/ticket.mjs';

const root = resolve(import.meta.dirname, '..');
const archive = await receiveReports(root);
const report = readFileSync(resolve(root, 'reports/collect.json'));
const deliveries = ['DOCK-17', 'DOCK-18'];
const originals = ['B', 'A'];
const forms = deliveries.map((id, i) => {
  const request = ticket(archive, id, report);
  assert.deepEqual(request.originals, [[2, null]]);
  request.source = 'original';
  request.originals[0][1] = originals[i];
  return Buffer.from(JSON.stringify(request));
});
const results = deliveries.map((id, i) => {
  const match = ticket(archive, id, report, forms[i]);
  assert.equal(match.status, i ? 'IMPOSSIBLE' : 'CERTAIN');
  assert.throws(() => ticket(archive, id, report, forms[1-i]), /Ticket mismatch in delivery/);
  return { delivery: id, lot: 2, sender: originals[i], matched: match.status, swapped: 'REJECTED' };
});
const { factories, dictionary, composition } = archive.evidence;
console.log(JSON.stringify({
  scope: 'Two simulated deliveries. Receipts identify cards. Labels are separate assumptions.',
  reportSha256: JSON.parse(forms[0]).reportSha256,
  compositionRoot: composition.compositionRoot,
  receipts: [...factories, dictionary].map(r => ({ objectId: r.objectId, receiptId: r.receiptId })),
  results,
}, null, 2));
