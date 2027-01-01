# Codebook Guard

A batch arrives with four inspection statuses, **1, 1, 0, 9**. Did two products pass, or just one? The answer depends on which factory sent the batch. Both factories can provide a valid Knolo search receipt.

This local demonstration for [Knolo Challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) uses two fictional deliveries with identical CSV bytes. The receiver selects the expected factory from a trusted delivery manifest before interpreting a row. [Lost the labels?](RECEIVING.md) A count of lots can sometimes settle a shipment-level question even then.

| Expected delivery | Code 1 | Code 0 | Code 9 | Correct pack | Other valid pack |
| --- | --- | --- | --- | --- | --- |
| A | Pass | Fail | Uninspected | 2/3 pass | Rejected |
| B | Fail | Pass | Uninspected | 1/3 pass | Rejected |

Uninspected products stay out of the denominator. If no products were inspected, the rate is undefined and the calculator returns null.

**What if the labels were lost?** Take three lots marked `00`, `0`, `1`. One comes from A. The third label alone settles whether at least three of the four products passed. A handwritten B on that label can still be wrong. Even a copy with exactly one A can have two labels swapped.

[See seven handoffs side by side](HANDOFF.md) · [Try your own ledger](RECEIVING.md) · [Check the two pins](#replay-the-archived-searches)

**Can three reports each look right and still contradict one another?** Three overlapping pairs of lots each claim one pass. Every pair of claims can be true. [Check all three together](RECONCILE.md) using the two original factory images and a third pinned dictionary for the report fields.

**Which original label should you request?** [Try three versions of one shipment](COLLECT.md). The same three report totals can be undecided, certain or impossible depending on the original label on lot 2.

**A correction arrived before the record it replaces. Is 100% still possible?** [Replay a retest log](RETESTS.md). Two products have conflicting tests, but checking just one of them settles the printed number.

**Which old decisions should we reopen?** [Replay six orders after a correction](history/README.md). Dock-12 changes from two passes to one. Dock-15 keeps one pass, but its new receipt could not have justified the original decision. Run `node scripts/history.mjs` after installation.

## Check a decision in your browser

Open [desk.html](desk.html) from a downloaded copy in a modern browser. The example runs offline with JavaScript and does not need npm. GitHub displays the file as source.

1. Leave lots 1 and 2 unchecked. Compare the eight reports before and after exchanging their labels. Both shipments agree on all 46 visible lots. Expand **View both assignments** to trace a pass total.
2. Try to find the one safe pair. The page checks all 1,128 exchanges against the two codebooks and the report dictionary. It uses supporting examples from the [pickup proof](COLLECT.md#checking-a-large-pickup) and never runs the optimizer.
3. Switch to **Two deliveries**. Return the ticket from the other truck. Even with the same report, a mismatched delivery reference must stop the decision.

The browser checks fixture arithmetic against an embedded snapshot. To check that snapshot against the images and receipt bundles, install as below and run **`node scripts/proof-desk.mjs`**. The [replay guide](DESK.md) explains which checks run where.

## Reproduce locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
```

The first command installs locked dependencies. The checks run locally without a model, API key, database or hosted service. Run `npm test` to check the calculator, delivery rules and archived evidence. Run `npm run verify` to rebuild the original factory images and exercise the live stdio server. The tests also rebuild the [two amendments](history/README.md) and replay the six orders.

For the receiver alone, run `npm run handoff`. This verifies both archived receipts, reads the two cards over MCP and checks [the published comparison](HANDOFF.md) against seven freshly computed results. It needs neither the factory source JSON nor a rebuild.

```sh
node scripts/receive.mjs
node scripts/receive.mjs data/question.json data/copy.json
node scripts/receive.mjs data/question.json data/rechecked.json
```

Look at `supplied` in the JSON. The first run requests lot 3. The second asks to recheck the copy. The last finds 4 of 4 under the supplied count. Under `ifCountOffByOne`, the same evidence still leaves the answer open. [The receiving guide](RECEIVING.md) explains the shortest request, partial returns and the error assumptions.

## Two identical reports, opposite decisions

After installation, run this single command to replay three pinned images and simulate two deliveries.

```sh
node scripts/dock.mjs
```

| Delivery | Original on lot 2 | Matching ticket | Other delivery’s ticket |
| --- | --- | --- | --- |
| DOCK-17 | B | CERTAIN | Rejected |
| DOCK-18 | A | IMPOSSIBLE | Rejected |

Both use **the same report bytes**. The receipts identify the definitions used for both deliveries. An independent delivery reference keeps the two returns apart. [Issue and return your own ticket](TICKET.md) or [inspect a 48-lot pickup proof](COLLECT.md#checking-a-large-pickup).

## What a full check does

1. [Build two V5 images](scripts/verify.mjs) with Knolo Box from the [A](data/factory-a.json) and [B](data/factory-b.json) mappings. Only the generated text card for that factory is in scope. Export checks run without overrides.
2. Start the local MCP server for each image. Search for `inspection status` and retrieve the matching object at the returned state root. Compare the complete card with its source.
3. Export each search receipt with caller redaction, then verify and cite it against its own exported image with Knolo CLI 6.2.11. The public query text remains visible.
4. [Check the delivery](src/assess.mjs) against the [fixed pins and CSV digest](data/manifest.json). Try both correct pairings and both swaps. Only matching deliveries reach the [calculator](src/quality.mjs).

The archived evidence lives in [evidence/A](evidence/A/) and [evidence/B](evidence/B/). A fresh run writes only to a new directory under `.local/`. The check compares the rebuilt images and policies with the archived copies. The images must match the pinned digests across runs. Receipt IDs and timestamps may vary. Keep machine-specific configurations and raw audit directories local.

## Replay the archived searches

After installing the locked dependencies, run the commands below to check the archived evidence. Each pair uses its own pinned V5 image. The query is public and the caller has been redacted.

### Factory A

```text
sha256     ea627ae0bc98a6cabe809db3bc3ddeb5e7bb96c521052fa5bcdd20c50f88f76a
stateRoot  sha256-e08e0cbc2d4880bacff3db6fa548652b73522ff599b120c194f4eb9a1a8bf82f
```

[Image](evidence/A/files.v5) · [Receipt](evidence/A/receipt.json) · [Verify](evidence/A/verify.json) · [Cite](evidence/A/cite.json)

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/A/receipt.json --pack evidence/A/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/A/receipt.json --pack evidence/A/files.v5
```

### Factory B

```text
sha256     85d553d9a532ef582c50f5f1ed0682ddae693771a82331fb7729c41dae288c08
stateRoot  sha256-a2a5b7d2d88d0f21fc9caedc2ef8713a5a62d85715fd08250e04b22900050552
```

[Image](evidence/B/files.v5) · [Receipt](evidence/B/receipt.json) · [Verify](evidence/B/verify.json) · [Cite](evidence/B/cite.json)

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/B/receipt.json --pack evidence/B/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/B/receipt.json --pack evidence/B/files.v5
```

## What the checks establish

The CLI replays a search. The citation identifies its bundle and image. The application checks factory, revision, batch bytes and both image pins. Tests check the arithmetic separately. The same batch digest cannot identify the sender here. The manifest and the selection of the delivery are trusted inputs. This demonstration does not authenticate the sender or determine whether the source definitions are true.

The example accepts a two-column CSV with a fixed header, unique three-digit IDs and one status digit per row. A different byte encoding or line ending changes the batch digest even when the CSV parser alone could read it.

## Credits and license

The example data and mappings are synthetic. OpenAI Codex designed, implemented and tested this example and produced the synthetic data and documentation. Project code and data use [Apache-2.0](LICENSE).

Knolo references include [sharing an image](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt bundles](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified citations](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md).
