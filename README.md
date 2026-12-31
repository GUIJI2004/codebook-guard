# Codebook Guard

A batch arrives with four inspection statuses, **1, 1, 0, 9**. Did two products pass, or just one? The answer depends on which factory sent the batch. Both factories can provide a valid Knolo search receipt.

This local demonstration for [Knolo Challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) uses two fictional deliveries with identical CSV bytes. The receiver selects the expected factory from a trusted delivery manifest before interpreting a row. [Lost the labels?](#when-the-shipping-labels-are-lost) A count of lots can sometimes settle a shipment-level question even then.

| Expected delivery | Code 1 | Code 0 | Code 9 | Correct pack | Other valid pack |
| --- | --- | --- | --- | --- | --- |
| A | Pass | Fail | Uninspected | 2/3 pass | Rejected |
| B | Fail | Pass | Uninspected | 1/3 pass | Rejected |

Uninspected products stay out of the denominator. If no products were inspected, the rate is undefined and the calculator returns null.

## Reproduce locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
```

The first command installs locked dependencies. The checks run locally without a model, API key, database or hosted service. Run `npm test` to check the calculator, delivery rules and archived evidence. Run `npm run verify` to rebuild the images and exercise the live stdio server.

1. [Build two V5 images](scripts/verify.mjs) with Knolo Box from the [A](data/factory-a.json) and [B](data/factory-b.json) mappings. Only the generated text card for that factory is in scope. Export checks run without overrides.
2. Start the local MCP server for each image. Search for `inspection status` and retrieve the matching object at the returned state root. Compare the complete card with its source.
3. Export each search receipt with caller redaction, then verify and cite it against its own exported image with Knolo CLI 6.2.11. The public query text remains visible.
4. [Check the delivery](src/assess.mjs) against the [fixed pins and CSV digest](data/manifest.json). Try both correct pairings and both swaps. Only matching deliveries reach the [calculator](src/quality.mjs).

The archived evidence lives in [evidence/A](evidence/A/) and [evidence/B](evidence/B/). A fresh run writes only to a new directory under `.local/`. The check compares the rebuilt images and policies with the archived copies. The images must match the pinned digests across runs. Receipt IDs and timestamps may vary. Keep machine-specific configurations and raw audit directories local.

## When the shipping labels are lost

A receiving clerk has two lots, `0` and `00`. A separate ledger says one whole lot came from A and the other from B. Can the shipment reach a **fictional target of 75%** of inspected products passing?

| Sender of lot 1 | Sender of lot 2 | Passing | Consistent with the ledger? |
| --- | --- | --- | --- |
| A | A | 0/3 | No |
| A | B | 2/3 | Yes |
| B | A | 1/3 | Yes |
| B | B | 3/3 | No |

Without the count the answer is `ASK`. With the count the answer is `BELOW`, even though the clerk cannot identify a single passing product. The [solver](src/bounds.mjs) uses the two codebooks just retrieved over MCP and checked against the manifest. The ledger is a separate, trusted input. Neither search verifies it.

Try a copy of [receiving.json](data/receiving.json) with `npm run verify -- my-ledger.json`. Each string is one lot, one status digit per product. Keep leading zeros. The inclusive `aCount` range counts **lots from A**, including lots with only uninspected products. Set the two flags to true only if every lot comes from a single factory and A and B are the only possible sources.

| `lots` | `aCount` | Passing bounds | Decision |
| --- | --- | --- | --- |
| `["111","000"]` | `[1,1]` | 0–6 of 6 | ASK |
| `["119","119","119","119"]` | `[3,3]` | 6 of 8 | MEETS |
| same four lots | `[2,4]` | 4–8 of 8 | ASK |

`lo` and `hi` are attainable extremes. `low` and `high` give one sender string for each, in input order. Intermediate counts can be impossible. `MEETS` requires even the minimum to reach the target, `BELOW` requires even the maximum to miss it. For `ASK`, recover more shipping information. These are aggregate checks only. Do not use them to release individual products.

Start with every lot assigned to B. Switching one to A changes the passing count by its A passes minus its B passes. For exactly *k* switches, the *k* smallest changes minimize the total by an exchange argument. The *k* largest maximize it. Scan both sorted prefix sums over the allowed counts. This costs O(rows + lots × log(lots)) time. The two books must agree on which products are inspected, and at least one must be inspected. [Tests](tests/bounds.test.mjs) compare both witnesses and decisions with every assignment on 10,756 small inputs.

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
