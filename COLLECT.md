# Which original label should we request?

Three lots carry the status `1`. The factory cards disagree about that code. A treats it as a pass and B as a failure. This shipment has **exactly two lots from A**. Three reports claim the following totals.

| Report | Lots | Passes |
| --- | --- | ---: |
| Dock | 1 and 2 | 1 |
| Shift | 2 and 3 | 1 |
| Sample | 1 and 3 | 2 |

Only `ABA` satisfies all three. The receiver can settle the entire report by requesting **the original label on lot 2**. If it says B, lots 1 and 3 must be A. If it says A, the sample total is impossible. Checking just lot 1 would leave both `AAB` and `ABA` possible when the label says A.

After [installation](README.md#reproduce-locally), run

```sh
node scripts/reconcile.mjs --collect reports/collect.json reports/returned.json reports/contradicted.json
```

| Input | Result | What the receiver knows |
| --- | --- | --- |
| [No labels](reports/collect.json) | POSSIBLE · 1 of 3 | Request lot 2. |
| [Original says B](reports/returned.json) | CERTAIN · 1 of 1 | The claims hold in the remaining world. |
| [Original says A](reports/contradicted.json) | IMPOSSIBLE · 0 of 2 | Every remaining world contradicts the report. |

Compare [the same claims with a wider count](reports/possible.json). The difference comes from one trusted fact on the ledger. The three receipt bundles stay the same.

## Choose the question

| Command option | Question |
| --- | --- |
| No option | Which rows conflict, and what are the smallest sets of rows to recheck? See [report reconciliation](RECONCILE.md). |
| `--decide` | Can all claims hold for one shipment? Return the evidence that settles this question. |
| `--collect` | What is the minimum number of original sender labels to request in one trip? Recompute after any trusted originals arrive. |
| `--pair` | Can the search construct two assignments on opposite sides of the decision? |

All modes use the same report schema and check three pinned images over local MCP. Input values never become search terms. A receipt establishes which card was retrieved. Business conclusions still require a trusted ledger, correctly separated lots and the expected factories.

### Requesting originals

For a separate return form tied to one delivery, see [pickup tickets](TICKET.md). In the reconciliation command, only `--collect` accepts an optional `confirmed` field. Provide an array of pairs such as `[[2,"B"]]` using original one-based lot numbers. A copy that might be wrong is unsuitable here. The [transcription examples](HANDOFF.md) deal with that different problem.

* `pickup.minimum` counts additional original labels. Choose **one** of the arrays in `pickup.options`. Each is a smallest set guaranteed to settle the conjunction for every legal return. The empty option `[[]]` means the decision is already settled.
* A partial return can settle a particular shipment early. The receiver recomputes the answer from the actual returned values, checks the ledger and preserves the original lot order. It cannot authenticate a physical label.
* The goal is to decide whether all rows hold. Determining the truth of every individual row can require more labels. The plan assumes equal cost and a single trip.
* `pickup.state` can be `UNAVAILABLE` even when a count is available. An unavailable plan does not mean zero labels. Treat `INDETERMINATE` as an unanswered request.

For a fixed number of A lots, every completion with the same observations can be reached through swaps of unobserved senders. A pair of positions can both stay hidden only if their swap preserves the decision on every legal assignment. These interchangeable positions form classes. Leave a largest class hidden to get a smallest request. For an interval of counts, use legal single-label changes instead. The [implementation](src/joint.mjs) also checks the actual rounded decision on small shipments where several totals could display the same percentage.

### Deciding the whole report

```sh
node scripts/reconcile.mjs --decide reports/overlap.json reports/wrong-field.json reports/dense.json
```

Each result has a `basis`.

* `COUNT` provides exact integer counts, with supporting and contrary assignments when they exist.
* `CONTRADICTION` identifies an impossible field or a signed combination of rows. Translate rows to accepted pass totals before adding or subtracting them. This proves incompatibility without identifying who made an error.
* `PAIR` provides a supporting assignment and a counterexample. The number of compatible assignments remains unknown.
* `NONE` means the available procedures could not settle the question within their limits. The process exits with code 2 if any input is invalid or indeterminate.

The decision path combines [row checks](src/proof.mjs), [split counting](src/joint.mjs), [component counting](src/report.mjs) and [fixed-count exchanges](src/exchange.mjs). The latter tries a bounded neighborhood inspired by [local branching](https://link.springer.com/article/10.1007/s10107-003-0395-5). The component calculation connects independent groups through their A counts, a use of [cardinality constraints](https://proceedings.mlr.press/r10/tarlow12a.html).

The general split counter handles up to 38 unknown lots, 32 combinations of target counts and 4 million right-side lookups. A second counter for a fixed minority of up to seven lots limits the two enumeration sizes to 400,000 and 4 million. The rounded decision table handles up to 18 unknown lots. These are computational limits. A larger shipment may still be solved by an earlier check. No search failure establishes impossibility.

## Large reports with repeated lots

When the ordinary collection planner reaches its limit, [grouped counting](src/repeated.mjs) can still help. Two lots may share a group if changing their sender has the same effect on every row. Their fixed contributions are retained separately. If exactly three of six equivalent lots came from A, that single count represents twenty different sender assignments. The receiver includes this multiplicity and checks swaps or single-label changes against the rounded totals.

The fallback is limited to 500,000 combinations of group counts. It can cover large repeated shipments, including after some trusted labels arrive. A shipment with many distinct effects can still return an unavailable plan. The original report size limits remain in force.

## Checking a large pickup

```sh
node scripts/reconcile.mjs --collect reports/dense.json
```

The 48-lot example has 19 A labels. The receiver can leave lots **17 and 24** at the depot and must request the other 46. Those two lots have the same size, status codes and row membership. Swapping their labels cannot change any row. For every other pair, a supporting shipment in the certificate (possibly after exchanging 17 and 24) becomes a counterexample when that pair is swapped. Both assignments have the same number of A lots. No request hiding that pair could distinguish them. [The test](tests/decide.test.mjs) checks all 1,128 pairs directly.

Three additional outcomes can arise when the smaller counters reach their limits.

* `RESIDUAL_CONTRADICTION` means that a combination of up to three rows rules out every completion. The certificate uses pass totals after subtracting the confirmed lots.
* `DIAGRAM` gives exact counts and pickups. The [layered decision diagram](src/frontier.mjs) merges prefixes with the same remaining problem and discards failures. For a fixed count it compares the AB and BA branches for each candidate exchange. For an interval it compares A and B only where both are legal. It stops at 90,000 states or a budget of 1.5 million comparison steps. See [decision diagrams for Boolean constraints](https://arxiv.org/abs/1401.5860) and [variable symmetry](https://www.juestc.uestc.edu.cn/cn/article/Y2023/I1/102).
* `SWAP_COVER` gives an exact pickup **without** reporting `supporting` or `assignments`. The [search](src/cover.mjs) tries up to 52 rounds to separate lots on a fixed ledger. Equal changes across all rows define a group. If a swap breaks a claim, any pair across those two groups can be separated by permuting labels within each group first. For each group, add up the sizes of all groups still compatible with it, including itself. Any hidden set touching it must fit in that total. The certificate succeeds only if each total is smaller than the largest group or consists of just one largest group. Every largest group can then be left hidden, and all tied options are known.

These outcomes concern the whole report. If no method establishes a result, keep the request open. A failed search says nothing about whether the shipment is possible.
