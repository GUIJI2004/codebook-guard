import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildBox, exportBox, mcpBinPath } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

import { assess } from '../src/assess.mjs';
import { solve } from '../src/bounds.mjs';

const root = resolve(import.meta.dirname, '..');
const read = file => readFile(file, 'utf8');
const query = 'inspection status';

async function build(factory, dir) {
  const source = join(dir, 'source');
  await mkdir(source, { recursive: true });
  const book = JSON.parse(await read(join(root, 'data', 'factory-' + factory.toLowerCase() + '.json')));
  const card = 'Inspection status codebook\n' + JSON.stringify(book, null, 2) + '\n';
  await writeFile(join(source, 'codebook.txt'), card);
  const config = {
    output: join(dir, 'box'), grokHome: dir,
    agents: ['box'], agentId: 'box', autoRebuild: false,
    scopes: {
      files: { roots: [source] }, skills: { roots: [] },
      memory: { roots: [] }, transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(config);
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  assert.deepEqual(pins.skipped, []);
  const report = await exportBox({
    config, out: join(dir, 'export'), license: 'Apache-2.0', scopes: ['files'],
  });
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.deepEqual(report.overrides, []);
  const { sha256, stateRoot } = pins.scopes.files;
  return { sha256, stateRoot, card, configPath: join(config.output, 'knolo-mcp.json') };
}

async function retrieve(configPath) {
  const client = new Client({ name: 'codebook-guard', version: '0.1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [mcpBinPath(), '--config', configPath],
  });
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert(!result.isError, JSON.stringify(result.content));
    return result.structuredContent ?? JSON.parse(result.content[0].text);
  }
  try {
    await client.connect(transport);
    const search = await call('knolo_search', { query });

    assert.equal(search.hits.length, 1);
    const { imageId, objectId, stateRoot } = search.hits[0];
    const chunk = await call('knolo_get', { imageId, objectId, stateRoot });

    return { search, chunk };
  } finally {
    await client.close();
  }
}

function receipt(...args) {
  const cli = join(root, 'node_modules/@knolo/cli/bin/knolo.mjs');
  return JSON.parse(execFileSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8', timeout: 30000,
  }));
}

async function verify(factory, dir) {
  const pack = await build(factory, dir);
  const { search, chunk } = await retrieve(pack.configPath);
  const hit = search.hits[0];
  assert.equal(hit.match, 'all');
  assert.equal(hit.stateRoot, pack.stateRoot);
  assert.equal(chunk.stateRoot, pack.stateRoot);
  assert.equal(chunk.objectId, hit.objectId);
  assert.equal(chunk.imageId, hit.imageId);
  const card = chunk.content.split('\n\n').slice(1).join('\n\n');
  assert.equal(card, pack.card.trimEnd(), 'Incomplete or different codebook');
  const book = JSON.parse(card.slice(card.indexOf('\n') + 1));

  const output = join(dir, 'evidence');
  await mkdir(output);
  await copyFile(join(dir, 'export/files.v5'), join(output, 'files.v5'));
  await copyFile(join(dir, 'box/policy.json'), join(output, 'policy.json'));
  for (const name of ['files.v5', 'policy.json']) {
    const archived = await readFile(join(root, 'evidence', factory, name));
    const rebuilt = await readFile(join(output, name));
    assert.ok(rebuilt.equals(archived), factory + ': rebuilt ' + name + ' differs from archive');
  }
  const bundle = join(output, 'receipt.json');
  const image = join(output, 'files.v5');
  const exported = receipt('export', hit.receiptId, '--config', pack.configPath,
    '--redact', '--out', bundle);
  assert.equal(exported.ok, true);
  const verification = receipt('verify', bundle, '--pack', image);
  assert.equal(verification.ok, true);
  assert.equal(verification.redactedCaller, true);
  assert.equal(verification.receiptId, hit.receiptId);
  assert.equal(verification.byteSha256, pack.sha256);
  assert.equal(verification.stateRoot, pack.stateRoot);
  const record = JSON.parse(await read(bundle)).receipt;
  assert.equal(record.query, query);
  assert.deepEqual(record.returned, [{objectId: hit.objectId, start: hit.start, end: hit.end}]);
  const citation = receipt('cite', bundle, '--pack', image);
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.deepEqual(citation.pack, { byteSha256: pack.sha256, stateRoot: pack.stateRoot });
  for (const [name, value] of [['verify', verification], ['cite', citation]]) {
    await writeFile(join(output, name + '.json'), JSON.stringify(value, null, 2) + '\n');
  }
  console.log(factory + ' | search replayed and cited | ' + hit.receiptId);
  return { verification, book };
}

if (process.argv.length > 3) throw new Error('Usage: node scripts/verify.mjs [ledger.json]');
const ledger = JSON.parse(await read(process.argv[2] ?? join(root, 'data/receiving.json')));
const manifest = JSON.parse(await read(join(root, 'data/manifest.json')));
const batch = await readFile(join(root, 'data/batch.csv'));
await mkdir(join(root, '.local'), { recursive: true });
const run = await mkdtemp(join(root, '.local', 'run-'));
const a = await verify('A', join(run, 'A'));
const b = await verify('B', join(run, 'B'));
for (const [factory, correct, swapped, passed] of [['A', a, b, 2], ['B', b, a, 1]]) {
  const result = assess(batch, manifest, factory, correct);
  assert.deepEqual(result, { passed, failed: 3 - passed, uninspected: 1, rate: passed / 3 });
  assert.throws(() => assess(batch, manifest, factory, swapped), /Codebook pin mismatch/);
  console.log(factory + ' | ' + result.passed + '/3 passed | swapped codebook rejected');
}
// Use only the two cards retrieved and pinned above. The new ledger is
// supplied by the receiver and is outside the scope of the search receipts.
const books = [a.book, b.book];
const result = solve(ledger.lots, ledger.aCount, books, ledger);
const unrestricted = solve(ledger.lots, [0, ledger.lots.length], books, ledger);
console.log('At least 75% of inspected products passing?');
console.log(JSON.stringify({ unrestricted, withLedger: result }, null, 2));
console.log('Local artifacts: ' + run);
