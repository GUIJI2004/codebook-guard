import { createHash } from 'node:crypto';
import { decode } from './inspect.mjs';
import { collect } from './joint.mjs';
import { ReportError } from './report.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function check(ok, reason) {
  if (!ok) throw new ReportError(reason);
}

// The receiver independently supplies the delivery reference on both visits.
// Only the source and sender cells travel back as new evidence.
export function ticket(archive, delivery, bytes, returned = null) {
  check(typeof delivery === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(delivery),
    'Expected a delivery reference');
  const report = decode(bytes);
  const { books, dictionary, evidence } = archive;
  const { compositionRoot } = evidence.composition;
  const dictionarySha256 = evidence.dictionary.citation.pack.byteSha256;
  const context = {
    format: 'codebook-pickup-v1', delivery, reportSha256: sha(bytes), compositionRoot, dictionarySha256,
  };
  const form = returned === null ? null : decode(returned);
  if (returned !== null) {
    check(form && typeof form === 'object' && !Array.isArray(form)
      && Object.keys(form).length === Object.keys(context).length + 2
      && Object.hasOwn(form, 'source') && Object.hasOwn(form, 'originals'),
      'Expected a completed ticket');
    for (const key of Object.keys(context))
      check(form[key] === context[key], 'Ticket mismatch in ' + key);
    check(form.source === 'original', 'Use trusted originals only');
  }

  const plan = collect(report, books, dictionary);
  if (plan.status === 'CERTAIN' || plan.status === 'IMPOSSIBLE') {
    check(!form, 'No ticket needed for this report');
    return { ...context, status: plan.status, ticket: null };
  }
  check(plan.status === 'POSSIBLE' && plan.pickup?.state === 'EXACT',
    'No exact pickup plan available');
  const request = plan.pickup.options[0];
  if (!form)
    return { ...context, source: null, originals: request.map((id) => [id, null]) };

  const { originals } = form;
  check(Array.isArray(originals) && originals.length === request.length
    && originals.every((pair, i) => Array.isArray(pair) && pair.length === 2
      && pair[0] === request[i] && ['A', 'B'].includes(pair[1])),
    'Fill all requested lots in order using A or B');
  const confirmed = [...(report.confirmed ?? []), ...originals];
  const result = collect({ ...report, confirmed }, books, dictionary);
  check(result.status === 'CERTAIN' || result.status === 'IMPOSSIBLE',
    'Returned originals did not settle the report');
  return { ...context, returnSha256: sha(returned), ...result };
}
