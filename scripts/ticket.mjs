import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import { receiveReports } from '../src/report-pack.mjs';
import { ReportError } from '../src/report.mjs';
import { ticket } from '../src/ticket.mjs';

function read(path) {
  const fd = openSync(path, 'r');
  try {
    if (!fstatSync(fd).isFile()) throw new ReportError('Expected a regular file');
    const buffer = Buffer.alloc(131073);
    let n = 0;
    while (n < buffer.length) {
      const used = readSync(fd, buffer, n, buffer.length - n, null);
      if (!used) break;
      n += used;
    }
    if (n === buffer.length) throw new ReportError('File exceeds 128 KiB');
    return buffer.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 2 && args.length !== 3)
    throw new ReportError('Usage: node scripts/ticket.mjs DELIVERY REPORT [RETURN]');
  const [delivery, report, reply] = args;
  const bytes = read(report);
  const returned = reply === undefined ? null : read(reply);
  const archive = await receiveReports(resolve(import.meta.dirname, '..'));
  console.log(JSON.stringify(ticket(archive, delivery, bytes, returned), null, 2));
} catch (e) {
  console.error(e instanceof ReportError ? e.message : 'Check the input files and local archives');
  process.exitCode = 2;
}
