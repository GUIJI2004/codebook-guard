import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

function checkRange({ fromDay, untilDay }) {
  assert(Number.isSafeInteger(fromDay) && Number.isSafeInteger(untilDay)
    && fromDay >= 1 && fromDay < untilDay, 'Invalid day range');
}

// The receiver supplies the register independently of the evidence directory.
// One factory, one batch, and a complete, ordered stream of notices.
export function checkRegister({ factory, notices, through, pins }) {
  assert.equal(factory, 'A');
  assert(Number.isSafeInteger(through) && through > 0 && through === notices.length,
    'Missing register entries');
  for (const [index, row] of notices.entries()) {
    assert.equal(row.seq, index + 1, 'Register must be consecutive');
    checkRange(row);
    if (row.revision === null) continue; // explicit withdrawal
    assert(typeof row.revision === 'string' && /^[1-3]$/.test(row.revision)
      && Object.hasOwn(pins, row.revision), 'Unknown revision');
  }
}

// Split at effective dates, never at publication times. A later notice can
// supersede part of an earlier interval even when both give the same answer.
export function spansAt(notices, order, cutoff) {
  checkRange(order);
  assert(Number.isSafeInteger(cutoff) && cutoff >= 1 && cutoff <= notices.length,
    'Cutoff outside register');
  const { fromDay, untilDay } = order;
  const rows = notices.slice(0, cutoff)
    .filter(r => r.fromDay < untilDay && fromDay < r.untilDay).reverse();
  const cuts = new Set([fromDay, untilDay]);
  for (const r of rows) {
    cuts.add(Math.max(fromDay, r.fromDay));
    cuts.add(Math.min(untilDay, r.untilDay));
  }
  const days = [...cuts].sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i < days.length - 1; i++) {
    const day = days[i];
    const row = rows.find(r => r.fromDay <= day && day < r.untilDay);
    const seq = row?.seq ?? null;
    if (spans.at(-1)?.seq === seq) spans.at(-1).untilDay = days[i + 1];
    else spans.push({ fromDay: day, untilDay: days[i + 1], seq, revision: row?.revision ?? null });
  }
  return spans;
}

function evaluate(spans, cards) {
  const values = new Set();
  const need = new Set();
  let gap = false;
  for (const { revision } of spans) {
    if (revision === null) gap = true;
    else if (!cards.has(revision)) need.add(revision);
    else values.add(cards.get(revision).passed);
  }
  if (need.size) return { state: 'NEED_ARCHIVE', need: [...need], spans };
  if (gap) return { state: 'NO_RULE', spans };
  if (values.size > 1) return { state: 'ASK_DAY', spans };
  return { state: 'COUNT', passed: [...values][0], spans };
}

// load(revision) returns null only for unavailable evidence. A malformed or
// mismatched archive is an error, never permission to use another revision.
export async function reviewOrders(register, orders, load) {
  checkRegister(register);
  const plans = new Map();
  for (const order of orders) {
    const { asOf, recordedPasses, order: id } = order;
    assert(typeof id === 'string' && id.trim() && !plans.has(id), 'Expected unique order');
    assert(Number.isSafeInteger(recordedPasses) && recordedPasses >= 0, 'Invalid original count');
    plans.set(id, {
      recordedPasses, asOf, recordedReceipts: order.recordedReceipts,
      before: spansAt(register.notices, order, asOf),
      after: spansAt(register.notices, order, register.through),
    });
  }
  assert(plans.size > 0, 'No orders');
  const cards = new Map();
  const tried = new Set();
  const results = [];
  for (const [order, plan] of plans) {
    for (const { revision } of [...plan.before, ...plan.after]) {
      if (revision === null || tried.has(revision)) continue;
      tried.add(revision);
      const card = await load(revision);
      if (card !== null) {
        assert(Number.isSafeInteger(card.passed) && card.passed >= 0);
        assert.equal(card.receipt, register.pins[revision].receipt);
        cards.set(revision, card);
      }
    }
    const before = evaluate(plan.before, cards);
    const after = evaluate(plan.after, cards);
    const { asOf, recordedPasses, recordedReceipts } = plan;
    // Preserve order and repetitions if a newer notice splits the original interval.
    const replayed = before.spans.map(s => cards.get(s.revision)?.receipt);
    let action;
    if (before.state === 'NEED_ARCHIVE') action = 'RESTORE_ORIGINAL';
    else if (before.state !== 'COUNT' || before.passed !== recordedPasses
      || !isDeepStrictEqual(recordedReceipts, replayed)) action = 'CHECK_RECORD';
    else if (after.state !== 'COUNT') action = after.state;
    else if (before.passed !== after.passed) action = 'REOPEN';
    else if (!isDeepStrictEqual(before.spans, after.spans)) action = 'UPDATE_REFERENCE';
    else action = 'UNCHANGED';
    results.push({ order, asOf, recordedPasses, recordedReceipts, before, after, action });
  }
  return { through: register.through, cards: Object.fromEntries(cards), results };
}
