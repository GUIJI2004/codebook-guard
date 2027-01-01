// Self-contained so the same reader can run in desk.html without Node or a server.
// Recount every product from its code. No optimizer, CLI results or trusted counts.
export function checkDesk(data) {
  function require(ok) {
    if (!ok) throw new Error('Incomplete or inconsistent demonstration');
  }
  const { books, dictionary, dense, trip, examples, deliveries, pickup } = data;
  require(dictionary.fields.GOOD === 'passes' && dictionary.scope === 'listed-whole-lots');
  require(books.length === 2 && books.every((b, i) => b.factory === 'AB'[i] &&
    b.revision === dictionary.codebooks[b.factory] &&
    b.codes['1'] === ['pass', 'fail'][i]));
  require(data.receipts.length === 3 && new Set(data.receipts.map(r => r.receiptId)).size === 3);
  const digest = /^sha256-[0-9a-f]{64}$/;
  require(digest.test(data.compositionRoot));
  for (const r of data.receipts) {
    require(/^qr_[0-9a-f]{24}$/.test(r.receiptId) && digest.test(r.objectId) &&
      digest.test(r.citation.bundleSha256) && digest.test(r.citation.pack.stateRoot) &&
      /^[0-9a-f]{64}$/.test(r.citation.pack.byteSha256));
  }
  function model(q, n, count, fields) {
    const { ledger, claims } = q;
    require(ledger.closedPair === true && ledger.pureLots === true &&
      ledger.aCount.length === 2 && ledger.aCount.every(k => k === count) &&
      ledger.lots.length === n && ledger.lots.every(x => /^1{1,4}$/.test(x)));
    require(claims.length === fields && claims.every(row => row.field === 'GOOD' &&
      Number.isInteger(row.value) && row.lots.length > 0 &&
      new Set(row.lots).size === row.lots.length &&
      row.lots.every(i => Number.isInteger(i) && i >= 1 && i <= n)));
    const targets = claims.map(r => r.value);
    function totals(word) {
      require(typeof word === 'string' && word.length === n && /^[AB]+$/.test(word) &&
        word.split('A').length === count + 1);
      const passes = ledger.lots.map((lot, i) => {
        const book = books[word[i] === 'A' ? 0 : 1];
        return [...lot].filter(ch => book.codes[ch] === 'pass').length;
      });
      return claims.map(row => row.lots.reduce((t, i) => t + passes[i - 1], 0));
    }
    const accepted = result => result.every((v, i) => v === targets[i]);
    return { totals, accepted, targets };
  }

  const small = model(trip, 3, 2, 3);
  const cases = ['AAB', 'ABA', 'BAA'].map(word => {
    const sums = small.totals(word);
    return { word, sums, ok: small.accepted(sums) };
  });
  require(deliveries.length === 2 && /^[0-9a-f]{64}$/.test(deliveries[0].reportSha256) &&
    deliveries[0].reportSha256 === deliveries[1].reportSha256);
  deliveries.forEach((d, i) => {
    require(d.id === ['DOCK-17','DOCK-18'][i] && d.sender === 'BA'[i] && d.swapped === 'REJECTED');
    const options = cases.filter(c => c.word[1] === d.sender);
    require(options.length && options.every(c => c.ok === (i === 0)));
    require(d.status === (i === 0 ? 'CERTAIN' : 'IMPOSSIBLE'));
  });

  const large = model(dense, 48, 19, 8);
  const ids = dense.ledger.lots.map((_, i) => i + 1);
  function interchangeable(i, j) {
    return dense.ledger.lots[i - 1] === dense.ledger.lots[j - 1] &&
      dense.claims.every(r => r.lots.includes(i) === r.lots.includes(j));
  }
  function swap(word, i, j) {
    const a = [...word];
    [a[i-1], a[j-1]] = [a[j-1], a[i-1]];
    return a.join('');
  }
  // Discover the same-effect pair without relying on the solver's chosen option.
  const tied = [];
  for (const i of ids) for (const j of ids)
    if (i < j && interchangeable(i, j)) tied.push([i, j]);
  require(tied.length === 1);
  const [u, v] = tied[0];
  const valid = examples.flatMap(w => [w, swap(w, u, v)]);
  require(valid.length && valid.every(w => large.accepted(large.totals(w))));
  const pairs = new Map();
  for (const i of ids) for (const j of ids) {
    if (i >= j) continue;
    const same = interchangeable(i, j);
    // Even if the two hidden labels are equal, the fixed count forces both.
    // Otherwise a swap is the only other completion with 46 visible labels.
    const from = valid.find(w => w[i-1] !== w[j-1] &&
      (same || !large.accepted(large.totals(swap(w, i, j)))));
    require(from);
    const to = swap(from, i, j);
    const after = large.totals(to);
    require(large.accepted(after) === same);
    pairs.set(i + '/' + j, { from, to, after, same });
  }
  const visible = ids.filter(i => i !== u && i !== v);
  require(pickup.state === 'EXACT' && pickup.minimum === visible.length &&
    JSON.stringify(pickup.options) === JSON.stringify([visible]));
  return { cases, pairs, tied: [u, v], targets: large.targets, smallTargets: small.targets };
}
