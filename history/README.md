# Which decisions should we reopen?

Factory A sends a correction. Six decisions used **the same four rows**. One count changes. Two keep the right count but need a new reference. One rule was withdrawn. Which records can the receiver still explain after restarting?

From the [repository root](../README.md), use Node.js 24. The first command installs locked dependencies. The second runs locally without a model, account or network service.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/history.mjs
```

| Record | Day of inspection | What the receiver knew then | With all four notices | Action |
|---|---|---|---|---|
| Dock-12 | 12 | A1 gave 2 passes | A2 gives 1 | REOPEN |
| Dock-15 | 15 | A2 gave 1 | A3 also gives 1 | UPDATE_REFERENCE |
| Dock-16 | 16 | A3 gave 1 | Withdrawn | NO_RULE |
| Dock-09 | 9 or 10 | A1 gave 2 | Either 2 or 1 | ASK_DAY |
| Dock-20 | 20 | A1 gave 2 | Still A1 | UNCHANGED |
| Dock-14 | 14 or 15 | A2 gave 1 | A2 and A3 agree | UPDATE_REFERENCE |

**Try the wrong receipt.** In a copy of [orders.json](orders.json), give Dock-15 the recorded receipt from Dock-16. Run the command again. Both receipts verify, both give one pass, but A3 had not been published when Dock-15 was recorded. Expect `CHECK_RECORD` and exit code 2. Restore the file before running the test suite.

## How a correction takes effect

The [register](register.json) keeps two clocks. Each notice has a publication number. Each inspection has an effective day or a range of possible days. Use the latest notice already published at the cutoff that covers the day. Ranges include their first day and exclude their upper endpoint.

| Publication | Effective inspection days | Action |
|---|---|---|
| 1 | 1–30 | A1 counts code 1 as a pass |
| 2 | 10–19 | A2 corrects the mapping to code 0 |
| 3 | 15–17 | A3 reissues that mapping under a new revision |
| 4 | 16 only | Withdraw the rule. Never fall back to A2 |

For each order, the [reader](../src/history.mjs) splits the inspection window at notice boundaries and reconstructs the sources at `asOf` and at `through`. Each revision is loaded at most once per run. The receiver checks the original count and ordered receipt IDs before comparing decisions. It requests a date only if different covered days give different counts. A gap anywhere prevents a definitive count. These are counts for this batch, not per-product release decisions.

**Try a missing archive.** In a copy, set aside A2's files.v5 and rerun. Dock-12 needs A2 now. Dock-15 needs A2 to establish the original. Dock-16 still reports a withdrawal and Dock-20 is unchanged. Missing material gives `NEED_ARCHIVE` or `RESTORE_ORIGINAL` and exit code 2. Invalid material or a gap in the publication sequence stops the run with an error.

## Evidence and limits

Use `node scripts/history.mjs --json` for the original and current intervals, source revisions, object IDs, receipts and roots. Add `--rebuild` to rebuild A2 and A3 from their text with Knolo Box, repeat the local MCP searches and export, verify and cite fresh receipts with CLI 6.2.11. Fresh IDs can differ. The ordinary reader verifies and cites each required archived receipt and repeats its search and retrieval locally. The [full check](../README.md#reproduce-locally) also rebuilds A1.

| Revision | Image and source | Portable receipt | Archived CLI output |
|---|---|---|---|
| A1 | [image](../evidence/A/files.v5) · [source](../data/factory-a.json) | [receipt](../evidence/A/receipt.json) | [verify](../evidence/A/verify.json) · [cite](../evidence/A/cite.json) |
| A2 | [image](A2/files.v5) · [source](A2/codebook.txt) | [receipt](A2/receipt.json) | [verify](A2/verify.json) · [cite](A2/cite.json) |
| A3 | [image](A3/files.v5) · [source](A3/codebook.txt) | [receipt](A3/receipt.json) | [verify](A3/verify.json) · [cite](A3/cite.json) |

Pinned images from the [receiver register](register.json)

```text
A1 sha256    ea627ae0bc98a6cabe809db3bc3ddeb5e7bb96c521052fa5bcdd20c50f88f76a
   stateRoot sha256-e08e0cbc2d4880bacff3db6fa548652b73522ff599b120c194f4eb9a1a8bf82f
A2 sha256    8a49cb35a063e4cdbb6bbeb8ad4d09407552e57abff409ef5419239bec27cb6d
   stateRoot sha256-5ede9b7e708d3f67b56444064e754588386de63e3586a820253ad1690dc40315
A3 sha256    b99dbf42481d32613fa4fb2762dcbc0d9ccd92a8de87a82cce945ff8e337e4e8
   stateRoot sha256-890ed3857c690c3b6e3bd6b65535e917286eea58f34db7688f291f1b869b1bdd
```

The receiver must obtain the complete register, expected cutoff, batch identity and original decisions independently. The demo supplies synthetic examples together for reproducibility. A consistent rewrite of those trusted inputs, including an earlier cutoff, cannot be detected by these receipts. Knolo verifies the lookups. It does not authenticate a factory, establish when a notice was issued or certify that a correction is true.

OpenAI Codex produced the synthetic amendments, code, tests and documentation. [Apache-2.0](../LICENSE).
