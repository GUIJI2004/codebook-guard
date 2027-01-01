import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyReturn } from './returns.mjs';
import { collect } from './trip.mjs';
import { plan } from './plan.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// These forms have a single object at the top and only arrays or scalar
// values below it. Reject repeated fields, even when spelled with escapes.
function form(bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const data = JSON.parse(text);
  assert.ok(data && typeof data === 'object' && !Array.isArray(data));
  const fields = text.match(/"(?:[^"\\]|\\.)*"\s*:/gu) ?? [];
  assert.equal(fields.length, Object.keys(data).length, 'Duplicate or nested field');
  return data;
}

// The caller supplies the two cards returned by replay(). The ledger and
// label sheets are separate receiving facts, outside the search receipts.
export function decide(pair, input, labels = null) {
  const ledger = form(input);
  assert.deepEqual(Object.keys(ledger).sort(), ['aCount', 'closedPair', 'lots', 'pureLots']);
  const ledgerSha256 = sha(input);
  const returned = labels === null ? null : form(labels);
  if (returned) {
    assert.equal(returned.ledgerSha256, ledgerSha256, 'Wrong ledger for these labels');
    assert.ok(Array.isArray(returned.labels));
  }

  const books = pair.map(x => x.book);
  function analyze(data) {
    if (returned) return applyReturn(data, books, returned);
    const advice = plan(data, books);
    const oneTrip = advice.question ? collect(data, books) : [];
    return { ...advice, oneTrip };
  }
  const supplied = analyze(ledger);
  const [min, max] = ledger.aCount;
  const wider = [Math.max(0, min - 1), Math.min(ledger.lots.length, max + 1)];
  const sensitivity = analyze({ ...ledger, aCount: wider });
  return {
    ledgerSha256,
    returnSha256: returned ? sha(labels) : null,
    source: returned ? returned.source : 'ledger',
    evidence: pair.map(x => x.evidence),
    supplied: { aCount: ledger.aCount, ...supplied },
    ifCountOffByOne: { aCount: wider, ...sensitivity },
  };
}
