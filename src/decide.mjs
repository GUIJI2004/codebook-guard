import { reconcile, grouped } from './report.mjs';
import { prove } from './proof.mjs';
import { joint, minority } from './joint.mjs';
import { exchange } from './exchange.mjs';
import { seek } from './witness.mjs';

// Answer just the conjunction. Each success names the type of evidence
// actually returned. A failed search never turns into a negative answer.
export function decide(input, books, dictionary) {
  const args = [input, books, dictionary];
  const quick = prove(...args, 2);
  if (quick.certificate) return { basis: 'CONTRADICTION', ...quick };

  const compact = joint(...args);
  if (compact.status !== 'INDETERMINATE') return { basis: 'COUNT', ...compact };
  const partition = grouped(...args);
  if (partition) return partition;

  const fixed = input.ledger.aCount[0] === input.ledger.aCount[1];
  if (fixed) {
    const candidate = exchange(...args);
    if (candidate.witness) return { basis: 'PAIR', ...candidate };
  }
  const longer = prove(...args, 8);
  if (longer.certificate) return { basis: 'CONTRADICTION', ...longer };
  if (fixed) {
    const candidate = exchange(...args, 3);
    if (candidate.witness) return { basis: 'PAIR', ...candidate };
  }
  const sparse = minority(...args);
  if (sparse.status !== 'INDETERMINATE') return { basis: 'COUNT', ...sparse };
  const fallback = seek(...args);
  if (fallback.witness) return { basis: 'PAIR', ...fallback };

  const full = reconcile(...args);
  if (full.status === 'INDETERMINATE') return { basis: 'NONE', ...full };
  const { status, assignments, supporting, witness, counterexample } = full;
  return { basis: 'COUNT', status, assignments, supporting, witness, counterexample };
}
