// Recreate the public demonstration from the three pinned images.
// Never accept user paths or copy raw audit data into the browser file.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { receiveReports } from '../src/report-pack.mjs';
import { collect } from '../src/joint.mjs';
import { ticket } from '../src/ticket.mjs';

import { checkDesk } from '../src/desk-proof.mjs';

const root = resolve(import.meta.dirname, '..');
const read = file => readFileSync(resolve(root, file));
const output = resolve(root, 'desk.html');
const updating = process.argv[2] === '--refresh';
assert.ok(process.argv.length === (updating ? 3 : 2), 'Use no arguments or --refresh');
const archive = await receiveReports(root);
const { books, dictionary, evidence } = archive;
const dense = JSON.parse(read('reports/dense.json'));
const proof = collect(dense, books, dictionary);
assert.equal(proof.basis, 'SWAP_COVER');
const report = read('reports/collect.json');
const ids = ['DOCK-17', 'DOCK-18'];
const tickets = ids.map((id, i) => {
  const form = ticket(archive, id, report);
  assert.deepEqual(form.originals, [[2, null]]);
  form.source = 'original';
  form.originals[0][1] = ['B','A'][i];
  return Buffer.from(JSON.stringify(form));
});
const deliveries = ids.map((id, i) => {
  const result = ticket(archive, id, report, tickets[i]);
  assert.throws(() => ticket(archive, id, report, tickets[1-i]), /Ticket mismatch in delivery/);
  return { id, sender: JSON.parse(tickets[i]).originals[0][1], status: result.status,
    reportSha256: result.reportSha256, swapped: 'REJECTED' };
});
const data = {
  books, dictionary,
  receipts: [...evidence.factories, evidence.dictionary].map(
    ({objectId, receiptId, citation}) => ({objectId, receiptId, citation})),
  compositionRoot: evidence.composition.compositionRoot,
  dense, examples: proof.certificate.examples, pickup: proof.pickup,
  trip: JSON.parse(report), deliveries,
};
const html = read('desk.html').toString('utf8').replaceAll('\r\n','\n');
const mark = /<script id="snapshot" type="application\/json">([^<]*)<\/script>/g;
assert.equal([...html.matchAll(mark)].length, 1);
const json = JSON.stringify(data).replaceAll('<', '\\u003c');
checkDesk(data);
const reader = /<script id="reader">[\s\S]*?<\/script>/g;
assert.equal([...html.matchAll(reader)].length, 1);
const code = read('src/desk-proof.mjs').toString('utf8').replace('export function checkDesk', 'function checkDesk').replaceAll('\r\n','\n');
const next = html.replace(reader, () => '<script id="reader">\n' + code + '</script>').replace(mark, () => '<script id="snapshot" type="application/json">' + json + '</script>');
if (updating) writeFileSync(output, next);
else assert.ok(next === html, 'The offline snapshot differs from live replay');
console.log('Three cards replayed. Pickup evidence and both ticket checks match the export.');
