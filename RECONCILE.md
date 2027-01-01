# Can these reports describe one shipment?

Three lots each contain one product marked `1`. A treats it as a pass and B as a failure. A dock clerk reports one pass in lots 1 and 2. A shift report says the same of 2 and 3, and a sample report says the same of 1 and 3. Could all three people be right?

**No.** Adding their totals gives three passes. Each product was counted twice, so the sum must be even. Every pair of reports can still be right. There are three ways to pick one row to recheck, with no way to infer which person made a mistake.

From the project root after [installation](README.md#reproduce-locally), try

```sh
node scripts/reconcile.mjs --check
node scripts/reconcile.mjs reports/overlap.json reports/possible.json
```

The first command verifies all three archives and checks the six examples. The second prints JSON with shared citations and two results. In the second report, changing the sample total to two yields one compatible assignment, `ABA`. A counterexample is still possible because the ledger only says that one or two lots came from A.

| Example | Compatible assignments | Interpretation |
| --- | --- | --- |
| [gap](reports/gap.json) | 0 of 3 | The extreme totals are 1 and 4. Only 1, 2 and 4 are reachable. |
| [overlap](reports/overlap.json) | 0 of 6 | Each row is possible for four assignments. All three together conflict. |
| [possible](reports/possible.json) | 1 of 6 | One consistent story exists. It may be false. |
| [certain](reports/certain.json) | 1 of 1 | Two passed among three inspected and four delivered. |
| [wrong-field](reports/wrong-field.json) | 0 of 1 | 67% fits inspected products. The delivered share is 50%. |
| [omitted](reports/omitted.json) | 0 of 3 | A whole uninspected lot still uses a sender slot. |

## Read the output

One letter in a witness corresponds to each lot in input order. `assignments` counts legal sender strings, and `supporting` counts strings satisfying every row. These integer strings have no assumed probability distribution.

* `CERTAIN` means all assignments support the claim. `POSSIBLE` includes a witness and a counterexample. `IMPOSSIBLE` means none support it.
* `individual` checks each row separately. `conflicts` lists every inconsistent group whose proper subsets are consistent. For each member, `relax` shows what works if that member is omitted from **that group**.
* `review` lists every smallest set of rows one could set aside to make **all remaining rows** consistent. `exampleReadings` are hypothetical values under that witness. The receiver changes no records.
* `INVALID` flags an unsupported or unreadable report. `INDETERMINATE` means the request could not be decided. Either sets exit code 2 while other files still run. A failed archive check stops the batch before any results are printed.

## Try a report

Copy a sample and edit its ledger and claims. Provide up to 64 local UTF-8 JSON files of at most 128 KiB each. Use unique keys and plain nonnegative integer literals for numeric fields. No extra fields are accepted.

| Field | Meaning |
| --- | --- |
| `ledger.pureLots`, `ledger.closedPair` | Both must be true. A single sender per lot, only the two pinned factories. |
| `ledger.lots` | 1–128 nonempty strings using 0, 1 and 9. Up to 4,096 products, at least one inspected in the shipment. |
| `ledger.aCount` | Inclusive lower and upper counts of A lots, including wholly uninspected lots. |
| `claims` | 1–8 rows. Each has a distinct `id`, a `field`, a nonempty list of distinct one-based `lots` and a `value`. IDs start with an ASCII letter, followed by up to 31 letters, digits, underscores or hyphens. |

The [report dictionary](data/report-fields.json) defines GOOD as passes and FAIL as inspected failures. YIELD divides passes by inspections and SHARE divides by products delivered. Both percentages round to the nearest integer with halves up. An empty inspected denominator makes a YIELD row invalid. Only whole lots can be selected. All rows share one sender assignment.

## When the exact computation is too large

The receiver groups lots that affect the same rows when this reduces estimated overlap. It merges partial assignments with the same remaining constraints, adding their counts and keeping one example. A completed row needs just a truth value. Once every continuation satisfies the ledger, the precise running count of A can also be forgotten. The final table records which subsets hold. More than 30,000 states in one layer or 300,000 overall returns `INDETERMINATE`.

For a separate question, try the following on the [48-lot example](reports/dense.json).

```sh
node scripts/reconcile.mjs --pair reports/dense.json
```

This bounded search seeks one supporting assignment and one counterexample. It rechecks both against the ledger and every reported value before returning `POSSIBLE`. It provides no counts or conflict diagnosis. Failure returns `INDETERMINATE`, even for some easy inputs. Search uses deterministic restarts, single and paired label changes, and larger penalties for persistent violations. The idea of weighted constraint repair draws on [Feasibility Jump](https://link.springer.com/article/10.1007/s12532-023-00234-8). No solver is required.

## Replay the third card

The report dictionary is the host. Its [composition](report/composition.json) cites the [two factory images](README.md#replay-the-archived-searches) as dependencies, without modifying their bytes. The host has these [pins](report/pin.json).

| Identifier | Value |
| --- | --- |
| SHA-256 | `0a25575e9ebc61316c2721762e9f01776e159737ba4c66161bdb2f153357703c` |
| stateRoot | `sha256-fe566395120db23916f0bc5073fea9fac6ec7f9f2b75342338062cb714455a83` |

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify report/receipt.json --pack report/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite report/receipt.json --pack report/files.v5
npm run check:reports
```

Compare [verification](report/verify.json), [citation](report/cite.json) and the [unsigned cited statement](report/cited.json). The last command rebuilds the host from its source and verifies the composition with material present. The receiver alone needs the three archived images, receipts, policies, reference outputs and trusted pins. It retrieves the cards through local MCP with fixed queries once per invocation. Report inputs stay out of search queries. Output includes identifiers, report data, input digests for readable in-limit files and example assignments. Treat that output as sensitive.

Receipt replay checks retrieval. The unsigned statement records a citation. Neither authenticates the publisher, proves source truth, validates a physical shipment nor certifies the arithmetic. Trust the reference pins and ledger independently. The [tests](tests/report.test.mjs) check application behavior separately. All examples are synthetic.
