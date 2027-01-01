# What changes when a label is copied?

Three lots arrive marked **00**, **0**, **1**. Factory A passes 1 and B passes 0. The ledger says A sent one lot. Can at least three of the four inspected products pass under every possible assignment?

Read each row as a separate scenario. Each correction applies only to the copy just above it. The two right columns use exactly the same Knolo evidence.

| Available records | Exactly one A lot | Zero to two A lots |
|---|---|---|
| [Ledger only](data/question.json) | **ASK** 1–4/4 · Get lot 3 | **ASK** 0–4/4 · Get lots 1, 2, 3 |
| [Original B for lot 1](data/partial.json) | **ASK** 2–4/4 · Get lot 3 | **ASK** 2–4/4 · Get lots 2, 3 |
| [Original B for lot 3](data/labels.json) | **BELOW** 1–2/4 · Settled | **ASK** 0–3/4 · Get lots 1, 2 |
| [Copied B for lot 3](data/copy.json) | **ASK** 1–4/4 · Recheck lot 3 | **ASK** 0–4/4 · Need more records |
| [Original corrects the copy to A](data/rechecked.json) | **MEETS** 4/4 · Settled | **ASK** 2–4/4 · Need more records |
| [Copied BBA with up to two errors](data/swap.json) | **ASK** 1–4/4 · Recheck lot 3 | **ASK** 1–4/4 · Recheck lots 1, 2, 3 |
| [Original corrects lot 3 to B](data/checked-swap.json) | **BELOW** 1–2/4 · Settled | **ASK** 1–3/4 · Recheck lots 1, 2 |

**Get** lists one shortest set of original labels guaranteed to settle the question in one trip. **Recheck** lists copied entries to read again at the source, under the stated error limit. **ASK** means two compatible records give different verdicts.

**Why a matching count can mislead.** The last copy, BBA, contains exactly one A. If only one letter could be wrong, that count would rule out every change. With two possible errors, ABB and BAB also fit. Reading just the third original settles the exact-count case. If lot 3 came from B, the remaining possibilities are ABB and BAB, both below target.

## Check the extremes yourself

Each letter gives the sender of one lot, from left to right. For example, BBA means both zero lots came from B and the final 1 came from A.

| Records | Fewest passes with exactly one A | Most passes with exactly one A |
|---|---|---|
| Ledger only | ABB · 1 | BBA · 4 |
| Original B for lot 1 | BAB · 2 | BBA · 4 |
| Original B for lot 3 | ABB · 1 | BAB · 2 |
| Copied B for lot 3 | ABB · 1 | BBA · 4 |
| Original corrects the copy to A | BBA · 4 | BBA · 4 |
| Copied BBA with up to two errors | ABB · 1 | BBA · 4 |
| Original corrects lot 3 to B | ABB · 1 | BAB · 2 |

## What the receipts cover

Both searches were verified, cited and replayed locally. The receiver read the matching objects over MCP. Neither receipt authenticates the shipment, the count, the labels or the calculations.

- Factory A · [qr_88775cf3935b456fb837ff20](evidence/A/receipt.json) · [Citation](evidence/A/cite.json) · Object sha256-25d2ad44eaedc571d062dbb98cdc4bd800ef8037dbbd840833b6d0af591145f9
- Factory B · [qr_3f4e9c70cd064ef19fafed0d](evidence/B/receipt.json) · [Citation](evidence/B/cite.json) · Object sha256-e41cdd5a225f0e1b9a0635fb6d9834b2cc1cf43bae22248bde8b296a846db8ee

Ledger SHA-256 · e9fbaf275170d9d043c460f073d7611a687221757f85ca3aa7fe11b61bb46c56

After [installation](README.md#reproduce-locally), run `npm run handoff` to check this file against a fresh replay. Run `node scripts/receive.mjs data/question.json data/copy.json` for the full JSON, including both evidence references and the exact input digests.
