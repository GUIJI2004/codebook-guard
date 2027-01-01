import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { ticket } from '../src/ticket.mjs';

const bytes = (name) => readFileSync(new URL('../' + name + '.json', import.meta.url));
const read = (name) => JSON.parse(bytes(name));
const encode = (value) => Buffer.from(JSON.stringify(value));
const archive = {
  books: ['a', 'b'].map((id) => read('data/factory-' + id)),
  dictionary: read('data/report-fields'),
  evidence: {
    composition: read('report/cited'),
    dictionary: { citation: read('report/cite') },
  },
};
const q = bytes('reports/collect');
const run = (form) => ticket(archive, 'DOCK-17', q, encode(form));
const issued = ticket(archive, 'DOCK-17', q);
const filled = { ...issued, source: 'original', originals: [[2, 'B']] };

test('an independent delivery reference distinguishes byte-identical shipments', () => {
  assert.equal(issued.source, null);
  assert.deepEqual(issued.originals, [[2, null]]);
  assert.equal(run(filled).status, 'CERTAIN');
  assert.equal(run({ ...filled, originals: [[2, 'A']] }).status, 'IMPOSSIBLE');
  assert.throws(() => ticket(archive, 'DOCK-18', q, encode(filled)), /delivery/);
  assert.throws(() => ticket(archive, '', q), /reference/);
});

test('the return must match the unchanged report bytes and replayed composition', () => {
  const altered = Buffer.concat([q, Buffer.from(' ')]);
  assert.throws(() => ticket(archive, 'DOCK-17', altered, encode(filled)), /reportSha256/);
  for (const key of ['compositionRoot', 'dictionarySha256', 'format'])
    assert.throws(() => run({ ...filled, [key]: 'other' }), /Ticket mismatch/);
  const duplicate = Buffer.from('{"source":"original",' + JSON.stringify(filled).slice(1));
  assert.throws(() => ticket(archive, 'DOCK-17', q, duplicate), /Repeated fields/);
});

test('wrong lot, incomplete, untrusted, and unsolicited returns produce no decision', () => {
  for (const originals of [[], [[1, 'B']], [[2, null]], [[2, 'B'], [2, 'A']], [[2, 'C']]])
    assert.throws(() => run({ ...filled, originals }), /requested/);
  for (const form of [issued, { ...filled, source: 'copy' }, { ...filled, extra: 1 }, null])
    assert.throws(() => run(form));
  for (const [name, status] of [['returned', 'CERTAIN'], ['contradicted', 'IMPOSSIBLE']]) {
    const answer = ticket(archive, 'DOCK-17', bytes('reports/' + name));
    assert.equal(answer.status, status);
    assert.equal(answer.ticket, null);
  }
});

test('pre-existing originals survive the trip and condition later returns', () => {
  const report = read('reports/possible');
  report.confirmed = [[1, 'A']];
  const data = encode(report);
  const form = ticket(archive, 'S1', data);
  assert.ok(form.originals.length > 0);
  assert.ok(form.originals.every(([id]) => id !== 1));
  form.source = 'original';
  form.originals = form.originals.map(([i]) => [i, 'ABA'[i - 1]]);
  const answer = ticket(archive, 'S1', data, encode(form));
  assert.equal(answer.status, 'CERTAIN');
  assert.equal(answer.witness, 'ABA');
});
