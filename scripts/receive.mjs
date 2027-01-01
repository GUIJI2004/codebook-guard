import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { replay } from '../src/replay.mjs';
import { decide } from '../src/desk.mjs';

const root = resolve(import.meta.dirname, '..');
if (process.argv.length > 4) throw new Error('Usage: node scripts/receive.mjs [ledger.json [labels.json]]');
const input = readFileSync(process.argv[2] ?? join(root, 'data/question.json'));
const labels = process.argv[3] ? readFileSync(process.argv[3]) : null;
const pair = await replay(root);
console.log(JSON.stringify(decide(pair, input, labels), null, 2));
