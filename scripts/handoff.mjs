import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { replay } from '../src/replay.mjs';
import { decide } from '../src/desk.mjs';

const root = resolve(import.meta.dirname, '..');
const read = name => readFileSync(join(root, 'data', name + '.json'));
const pair = await replay(root);
const input = read('question');
const entries = [
  ['Ledger only', 'question'],
  ['Original B for lot 1', 'partial'],
  ['Original B for lot 3', 'labels'],
  ['Copied B for lot 3', 'copy'],
  ['Original corrects the copy to A', 'rechecked'],
  ['Copied BBA with up to two errors', 'swap'],
  ['Original corrects lot 3 to B', 'checked-swap'],
].map(([title, file]) => ({
  title, file, report: decide(pair, input, file === 'question' ? null : read(file)),
}));

function next(step) {
  if (step.action === 'CHECK_ORIGINALS') return 'Recheck lot' + (step.recheck.length > 1 ? 's ' : ' ') + step.recheck.join(', ');
  if (step.action === 'GET_MORE_LABELS') return 'Need more records';
  if (step.result.label !== 'ASK') return 'Settled';
  return step.oneTrip === null ? 'Planner limit' : 'Get lot' + (step.oneTrip.length > 1 ? 's ' : ' ') + step.oneTrip.join(', ');
}
function cell(step) {
  const { lo, hi, n, label } = step.result;
  const passes = lo === hi ? lo : lo + '–' + hi;
  return '**' + label + '** ' + passes + '/' + n + ' · ' + next(step);
}
const lines = [
  '# What changes when a label is copied?',
  '',
  'Three lots arrive marked **00**, **0**, **1**. Factory A passes 1 and B passes 0. ' +
  'The ledger says A sent one lot. Can at least three of the four inspected products pass under every possible assignment?',
  '',
  'Read each row as a separate scenario. Each correction applies only to the copy just above it. ' +
  'The two right columns use exactly the same Knolo evidence.',
  '',
  '| Available records | Exactly one A lot | Zero to two A lots |',
  '|---|---|---|',
  ...entries.map(({ title, file, report }) =>
    '| [' + title + '](data/' + file + '.json) | ' + cell(report.supplied) + ' | ' +
    cell(report.ifCountOffByOne) + ' |'),
  '',
  '**Get** lists one shortest set of original labels guaranteed to settle the question in one trip. ' +
  '**Recheck** lists copied entries to read again at the source, under the stated error limit. ' +
  '**ASK** means two compatible records give different verdicts.',
  '',
  '**Why a matching count can mislead.** The last copy, BBA, contains exactly one A. ' +
  'If only one letter could be wrong, that count would rule out every change. ' +
  'With two possible errors, ABB and BAB also fit. Reading just the third original settles the exact-count case. ' +
  'If lot 3 came from B, the remaining possibilities are ABB and BAB, both below target.',
  '',
  '## Check the extremes yourself',
  '',
  'Each letter gives the sender of one lot, from left to right. ' +
  'For example, BBA means both zero lots came from B and the final 1 came from A.',
  '',
  '| Records | Fewest passes with exactly one A | Most passes with exactly one A |',
  '|---|---|---|',
  ...entries.map(({ title, report }) => {
    const { low, lo, high, hi } = report.supplied.result;
    return '| ' + title + ' | ' + low + ' · ' + lo + ' | ' + high + ' · ' + hi + ' |';
  }),
  '',
  '## What the receipts cover',
  '',
  'Both searches were verified, cited and replayed locally. The receiver read the matching objects over MCP. ' +
  'Neither receipt authenticates the shipment, the count, the labels or the calculations.',
  '',
  ...pair.map(({ evidence: e }) => '- Factory ' + e.factory + ' · [' + e.receiptId + '](evidence/' +
    e.factory + '/receipt.json) · [Citation](evidence/' + e.factory + '/cite.json) · Object ' + e.objectId),
  '',
  'Ledger SHA-256 · ' + entries[0].report.ledgerSha256,
  '',
  'After [installation](README.md#reproduce-locally), run `npm run handoff` to check this file against a fresh replay. ' +
  'Run `node scripts/receive.mjs data/question.json data/copy.json` for the full JSON, including both evidence references and the exact input digests.',
  '',
];
const text = lines.join('\n');
if (process.argv[2] === '--print') {
  process.stdout.write(text);
} else {
  assert.equal(text, readFileSync(join(root, 'HANDOFF.md'), 'utf8'), 'Receiving example changed');
  console.log('Both receipts replayed. Seven handoffs match HANDOFF.md.');
  for (const line of lines.slice(8, 8 + entries.length)) console.log(line);
}
