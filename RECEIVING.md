# Receiving desk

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

## Receive a pack without rebuilding it

After installation, try `npm run receive`. This route uses only the published evidence, the receiver's pins and a [ledger](data/question.json). It can run without either source factory JSON, the CSV or a box build. For machine-readable JSON use `node scripts/receive.mjs my-ledger.json`. A failed check exits nonzero before any decision is written to stdout.

The [receiver](src/replay.mjs) replays and cites each archived search, mounts the two pinned images in turn, repeats the query and checks the returned object and range against the receipt before reading the cards over MCP. It also tests a range widened by one lot in either direction. A discrepancy calls for better records. Errors larger than one lot are outside that sensitivity check.

**Which label should the clerk recover?** Take lots `00`, `0`, `1` and exactly one shipment from A. All three possible records are below.

| Senders | Passing | At least 75%? |
| --- | --- | --- |
| ABB | 1 of 4 | No |
| BAB | 2 of 4 | No |
| BBA | 4 of 4 | Yes |

The first lot is largest, but a B label on it leaves both BAB and BBA. Recovering the third label settles the question either way. Allow zero to two lots from A instead and **no single label guarantees an answer**.

[Question selection](src/plan.mjs) first maximizes the number of sender answers that settle the decision, then minimizes the widest remaining pass-count interval, breaking ties in input order. Lot numbers start at 1. The two conditional witnesses can be checked just like the original extremes. This optimizes a single question. It assumes neither a probability distribution nor that repeating this choice minimizes the total number of questions.

### If the clerk can visit the archive only once

Use `oneTrip` for the shortest fixed list of lot numbers whose labels settle the decision regardless of what comes back. `[]` means no labels are needed. The [exact planner](src/trip.mjs) accepts up to 128 unknown lots and 4,096 inspected products in total. An undecided shipment outside these limits gets `null`, with bounds and an initial one-question suggestion still available. Choose the wider count interval if the count might be wrong by a lot.

For the three-lot example, the supplied count needs just lot 3. Try the [sample return](data/labels.json) from a clerk who found a B label on that lot.

```sh
node scripts/receive.mjs data/question.json data/labels.json
```

This gives `BELOW` under the supplied count and `ASK` under the wider interval. For trusted originals, set `source` to `"originals"` and return labels as `[lotNumber, "A" or "B"]` pairs with the original run's `ledgerSha256`. That digest binds the exact ledger bytes, including line endings. It cannot authenticate the clerk or distinguish identical paperwork for two different shipments. Check shipment identity independently. Repeated numbers, unknown senders, inconsistent counts and a different ledger all stop the calculation. Partial returns give conditional bounds. On a partial return, `oneTrip` lists the fewest further originals needed, using the original lot numbers. Include all previously confirmed labels with the new ones on each run. The receiver retains no session state.

Try `node scripts/receive.mjs data/question.json data/partial.json`. Lot 1 is known to be B. The exact count leaves BAB and BBA. Request lot 3. If the count is uncertain the clerk needs both remaining labels.

For the [machine output](src/desk.mjs), `supplied` uses the declared count and `ifCountOffByOne` widens both ends by one, clipped to the lot count. Missing label sheets yield a null `returnSha256`. Changed bytes give a new digest. The forms use a single JSON object with unique names and no nested objects. Keep the records private unless they are meant for publication.

### Why is the list shortest?

A fixed list works exactly when all assignments agreeing on those labels have the same verdict. Take any originals already supplied as fixed and subtract their A count from the allowed range.

- **A count interval with at least two values.** Any two compatible records that agree on the requested labels can be connected by changing one unchecked sender at a time. If at the lower bound, add an A first. If at the upper bound, remove one first. Exactly the labels whose single flip can change the verdict must be checked.
- **One exact count.** Swaps of A and B on unchecked lots connect the compatible records. Give each position the number of assignments that both meet the target and put A there. For two positions, records with A at both contribute equally. Pair the remaining records by swapping the two positions. The position with larger pass increment can only gain passing assignments. Its count increases strictly if and only if a swap can flip the verdict. Equal counts therefore form contiguous classes in increment order. Omit one largest class and request everything else. If two unchecked positions belonged to different classes, there would be two indistinguishable answers with different verdicts.

The planner only tests neighboring increments in the exact case. For each test it holds the one or two positions at B, then uses one bit set per possible A count among the rest. Bit p means p passes are reachable. Switch a lot to A by shifting its row by the signed pass increment, and merging into the next row in descending count order. Check whether a reachable total straddles the threshold under the two tested choices. This preserves gaps in the reachable totals. With m unknown lots and n inspected products, the planner takes at most O(m³) bitset operations on O(n) bits each and O(mn) bits for the table.

These guarantees require equally costly originals, pure lots, only the two declared factories and a contiguous count interval. Choosing the next request after seeing each answer may save labels at the price of additional trips.

### If someone copied the labels by hand

Declare `source` explicitly. The copy workflow accepts 1 to 18 typed labels. Use `"originals"` only when the labels themselves are trusted. A transcription with **at most one** A/B mistake can use `"copy"` with `maxErrors: 1` and `rechecked` pairs read independently from the originals.

```sh
node scripts/receive.mjs data/question.json data/copy.json
node scripts/receive.mjs data/question.json data/rechecked.json
```

In the [first return](data/copy.json), the clerk typed B for lot 3. It could be A, so the receiver asks for the original. In the [second](data/rechecked.json), the original says A. With the exact count the shipment meets the target. If the count might be off by one, more labels are still needed.

| Action | What to do |
| --- | --- |
| CHECK_ORIGINALS | Read the numbered lots in `recheck` from the original documents and append the pairs to `rechecked`. Keep the initial copy unchanged. |
| GET_MORE_LABELS | Even perfect transcription might leave the verdict unknown. Obtain more records. To switch to originals, include only independently checked labels. |
| SETTLED | Every feasible reading gives the same verdict under the stated assumptions. |

The [copy check](src/returns.mjs) with a one-error limit considers the typed values and each possible one-place correction. If the uncorrected copy is possible, every individual correction that could change its verdict must be rechecked. If the copy is impossible, exactly one label must change. Checking all positions in the smaller verdict group is sufficient and minimal. This shortest-list claim requires that the copied lots would settle the result if read correctly.

### When two labels may be wrong

Two transposed labels preserve the count. For lots `1` and `0` with one A, AB gives two passes and BA gives zero. The single-error assumption rules out the swap. If up to two copied values might be wrong, explicitly set `maxErrors` to 2. This also allows two changes in the same direction.

```sh
node scripts/receive.mjs data/question.json data/swap.json
node scripts/receive.mjs data/question.json data/checked-swap.json
```

The [copy](data/swap.json) says BBA. With exactly one A, a single typo is impossible. With a possible swap both ABB and BAB become feasible. Read lot 3. An [original B](data/checked-swap.json) leaves both of those records and rules out BBA, settling the shipment below target. You still do not know where the other error is.

For at most two errors the receiver tries the unchanged copy, each single change and every pair of changes. It filters them by the ledger and any trusted rechecks. At 18 copied labels this means at most 172 candidate readings. If any reading leaves an open question even after seeing all copied originals, the clerk needs additional records. Otherwise, each pair of readings with opposite verdicts rules out rechecking only the positions where they agree. Mark every such agreement set and every subset of it. A smallest unmarked set distinguishes every opposite pair. This last step uses O(k × 2^k) operations and O(2^k) space for k copied labels, capped at 18. The [direct test](tests/transcription.test.mjs) compares requests with all smaller subsets on short ledgers.

Choose the error bound before reading the result. Only the A/B values can be wrong in this model. The receiver cannot detect arbitrary errors, wrong lot numbers or unreliable originals. If the assumed bound or shipment identity is uncertain, establish them independently before using any decision.
