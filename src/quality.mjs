function hasFields(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every((field) => Object.hasOwn(value, field));
}

function readCodes(book) {
  if (!hasFields(book, ['factory', 'revision', 'field', 'codes'])
      || !['A', 'B'].includes(book.factory)
      || book.revision !== '1' || book.field !== 'status') {
    throw new TypeError('Expected a revision 1 status codebook for factory A or B');
  }
  const { codes } = book;
  if (!hasFields(codes, ['0', '1', '9'])
      || !['pass', 'fail'].includes(codes['0'])
      || !['pass', 'fail'].includes(codes['1'])
      || codes['0'] === codes['1'] || codes['9'] !== 'uninspected') {
    throw new TypeError('Invalid status mapping for codes 0, 1 and 9');
  }
  return codes;
}

// The caller must bind the verified codebook to the batch before calculating.
// This fixture accepts two unquoted columns and a unique three-digit product ID.
export function summarize(csvText, codebook) {
  const codes = readCodes(codebook);
  if (typeof csvText !== 'string') throw new TypeError('Expected CSV text');
  const lines = csvText.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  if (lines[0] !== 'product_id,status') throw new Error('Expected product_id,status header');
  if (lines.length < 2) throw new Error('Batch contains no rows');

  const seen = new Set();
  const counts = { pass: 0, fail: 0, uninspected: 0 };
  for (let i = 1; i < lines.length; i++) {
    const row = /^([0-9]{3}),([0-9])$/.exec(lines[i]);
    if (!row) throw new Error('Invalid batch row at line ' + (i + 1));
    const [, id, status] = row;
    if (seen.has(id)) throw new Error('Duplicate product ID at line ' + (i + 1));
    if (!Object.hasOwn(codes, status)) throw new Error('Unknown status at line ' + (i + 1));
    seen.add(id);
    counts[codes[status]]++;
  }

  const inspected = counts.pass + counts.fail;
  return {
    passed: counts.pass,
    failed: counts.fail,
    uninspected: counts.uninspected,
    rate: inspected === 0 ? null : counts.pass / inspected,
  };
}
