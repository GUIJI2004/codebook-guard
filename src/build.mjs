import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildBox, exportBox, mcpBinPath } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

export async function buildCard(dir, card) {
  const source = join(dir, 'source');
  await mkdir(source, { recursive: true });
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

export async function retrieve(configPath, query) {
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

const root = resolve(import.meta.dirname, '..');
const read = file => readFile(file, 'utf8');

export function receipt(...args) {
  const cli = join(root, 'node_modules/@knolo/cli/bin/knolo.mjs');
  return JSON.parse(execFileSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8', timeout: 30000,
  }));
}

export async function exportSearch(dir, pack, hit, query) {
  const output = join(dir, 'evidence');
  await mkdir(output);
  await copyFile(join(dir, 'export/files.v5'), join(output, 'files.v5'));
  await copyFile(join(dir, 'box/policy.json'), join(output, 'policy.json'));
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
  return { verification, output };
}
