import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { reconcile, ReportError } from './report.mjs';

export function decode(bytes) {
  if (bytes.length > 131072) throw new Error('Input exceeds 128 KiB');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  let keys = 0;
  const input = JSON.parse(text, (_, value, context) => {
    if (typeof value === 'number' && (!Number.isSafeInteger(value)
        || !/^(0|[1-9][0-9]*)$/.test(context.source))) throw new Error('Expected integer literal');
    if (value && typeof value === 'object' && !Array.isArray(value)) keys += Object.keys(value).length;
    return value;
  });
  // Each colon outside a JSON string introduced exactly one object member.
  // JSON.parse has already merged duplicates, including escaped aliases.
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|:/gu) ?? [];
  if (tokens.filter(t => t === ':').length !== keys) throw new Error('Repeated fields');
  return input;
}

export function inspect(bytes, archive, solve = reconcile) {
  const inputSha256 = createHash('sha256').update(bytes).digest('hex');
  let input;
  try { input = decode(bytes); }
  catch (err) {
    // Do not echo invalid JSON or paths into the output.
    const reason = err.constructor === Error ? err.message : 'Invalid JSON or encoding';
    return { inputSha256, status: 'INVALID', reason };
  }
  try { return { inputSha256, ...solve(input, archive.books, archive.dictionary) }; }
  catch (err) {
    if (!(err instanceof ReportError)) throw err;
    return { inputSha256, status: 'INVALID', reason: err.message };
  }
}
