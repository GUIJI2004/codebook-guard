import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { mcpBinPath } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const json = file => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)));

export async function replayCard(root, dir, pin, query, heading, auditDir) {
  const cli = join(root, 'node_modules/@knolo/cli/bin/knolo.mjs');
  const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  const image = join(dir,'files.v5'), receipt = join(dir,'receipt.json');
  const policy = join(dir,'policy.json');
  const bundle = json(receipt), rec = bundle.receipt;
  assert.deepEqual(bundle.policy, json(policy));
  assert.equal(bundle.redacted.caller, true);
  assert.equal(Object.hasOwn(rec, 'caller'), false);
  assert.equal(digest(image), pin.sha256);
  const invoke = action => JSON.parse(execFileSync(process.execPath, [
    cli, 'receipt', action, receipt, '--pack', image,
  ], {cwd: root, encoding:'utf8', timeout:30000}));
  const v = invoke('verify'), c = invoke('cite');
  assert.deepEqual(v, json(join(dir,'verify.json')));
  assert.deepEqual(c, json(join(dir,'cite.json')));
  assert.equal(v.ok, true);
  assert.equal(v.decision,'allow');
  assert.equal(v.integrity,'record-and-replay');
  assert.equal(v.redactedCaller,true);
  assert.equal(v.receiptId,rec.receiptId);
  assert.equal(c.bundleSha256, 'sha256-' + digest(receipt));
  assert.equal(v.byteSha256,pin.sha256);
  assert.equal(v.stateRoot,pin.stateRoot);
  assert.equal(c.version, 'knolo-verified-answer-v1');
  assert.deepEqual(c.pack, {byteSha256:pin.sha256, stateRoot:pin.stateRoot});
  assert.equal(rec.query, query);
  assert.equal(rec.returned.length,1);
  mkdirSync(auditDir);
  const config = join(auditDir,'client.json');
  const imageId = 'files';
  writeFileSync(config, JSON.stringify({
    agentId:'box', auditDir, mounts:[{
      id:imageId,path:image,sha256:pin.sha256,stateRoot:pin.stateRoot,
      policyPath:policy,agents:['box'],principal:'box:reader',
    }],
  }));
  const client = new Client({name:'receiving-check', version:'1.0.0'});
  const transport = new StdioClientTransport({
    command:process.execPath, args:[mcpBinPath(),'--config',config],cwd:root,
  });
  async function call(name,args) {
    const reply = await client.callTool({name,arguments:args});
    assert(!reply.isError,JSON.stringify(reply.content));
    return reply.structuredContent ?? JSON.parse(reply.content[0].text);
  }
  try {
    await client.connect(transport);
    const result = await call('knolo_search',{query:rec.query});
    assert.equal(result.hits.length,1);
    const hit = result.hits[0];
    assert.equal(hit.imageId,imageId);
    assert.equal(hit.match,'all');
    assert.equal(hit.stateRoot,pin.stateRoot);
    assert.equal(hit.resultRoot,rec.queryResult.resultRoot);
    assert.equal(hit.planRoot,rec.queryResult.planRoot);
    const {objectId,start,end} = rec.returned[0];
    assert.deepEqual({objectId:hit.objectId,start:hit.start,end:hit.end},{objectId,start,end});
    const obj = await call('knolo_get',{imageId,objectId,stateRoot:pin.stateRoot,start,end});
    assert.equal(obj.stateRoot,pin.stateRoot);
    assert.equal(obj.objectId,objectId);
    assert.equal(obj.imageId,imageId);
    assert.equal(obj.start,0);
    assert.equal(obj.end,Buffer.byteLength(obj.content));
    assert.equal(obj.end,end);
    const card = obj.content.split('\n\n').slice(1).join('\n\n');
    const [title,...rest] = card.split('\n');
    assert.equal(title, heading);
    const book = JSON.parse(rest.join('\n'));

    return { book, evidence: { objectId, receiptId: rec.receiptId, citation: c } };
  } finally {
    await client.close();
  }
}

// Only return after both published archives have been replayed over local MCP.
export async function replay(root) {
  const pins = json(join(root, 'data/manifest.json')).deliveries;
  assert.deepEqual(pins.map(pin => pin.factory).sort(), ['A','B']);
  const src = f => join(root, 'evidence', f);
  mkdirSync(join(root, '.local'), { recursive: true });
  const attempt = mkdtempSync(join(root, '.local', 'replay-'));

  async function receive(factory) {
    const dir = src(factory);
    const pin = pins.find(x => x.factory === factory);
    const { book, evidence } = await replayCard(root, dir, pin, 'inspection status',
      'Inspection status codebook', join(attempt, factory));
    assert.equal(book.factory, factory);
    assert.equal(book.field, 'status');
    assert.equal(book.revision, pin.revision);
    return { book, evidence: { factory, ...evidence } };
  }

  return [await receive('A'), await receive('B')];
}
