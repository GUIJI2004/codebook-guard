import { createHash } from 'node:crypto';
import { summarize } from './quality.mjs';

// Upstream runs the Knolo CLI against the local image and reads the hit over MCP.
// The receiver supplies the manifest and selects a delivery independently.
export function assess(batch, manifest, factory, { verification, book }) {
  const matches = manifest.deliveries.filter(d => d.factory === factory);
  if (matches.length !== 1) throw new Error('Missing or ambiguous factory');
  const expected = matches[0];
  if (createHash('sha256').update(batch).digest('hex') !== manifest.batchSha256) {
    throw new Error('Batch bytes differ from manifest');
  }
  if (verification.ok !== true || verification.integrity !== 'record-and-replay'
      || verification.decision !== 'allow') {
    throw new Error('Expected an allowed, replayed search');
  }
  if (!expected.sha256 || !expected.stateRoot || expected.sha256 !== verification.byteSha256
      || expected.stateRoot !== verification.stateRoot) {
    throw new Error('Codebook pin mismatch');
  }
  if (book.factory !== factory || book.revision !== expected.revision) {
    throw new Error('Codebook factory or revision mismatch');
  }
  return summarize(batch.toString('utf8'), book);
}
