# What to check when a product was tested twice

A receiving team has a printed **100% YIELD** and the complete test log for one lot from factory A. Product 001 has a correction, but the old test appears *last* in the export. Two products have conflicting results. Which originals does the team need?

After [installing dependencies](README.md#reproduce-locally), run this from the repository root.

```sh
node scripts/reconcile.mjs --retests reports/retests.json
```

Read `results[0]` below the shared [Knolo evidence](RECONCILE.md). The receiver replays both factory packs and the report dictionary, including the links between them. The example uses the trusted factory selection to interpret the codes and the dictionary to choose the denominator and rounding.

| Product | Live events in the [log](reports/retests.json) | Meaning at A |
| --- | --- | --- |
| 001 | a1 or a2, each replacing a0 | Pass or uninspected |
| 002 | b1 or b2 | Fail or uninspected |
| 003 | c1 | Pass |

Only **002** can settle this particular question. If b1 is right, at least one inspected item failed. If b2 is right, every inspected item passed. Product 003 guarantees a nonzero denominator either way. The output lists the events to check in `recheck`.

Try these changes separately on a copy.

| Edit | Verdict | Why |
| --- | --- | --- |
| None | POSSIBLE | a2, b2, c1 gives 1/1. Switching only to b1 gives 1/2. |
| Set `yieldPercent` to 60 | IMPOSSIBLE | The only printed values are 50, 67 and 100. |
| Set `factory` to B | IMPOSSIBLE | The same codes now give 0, 33 or 50. |
| Add the confirmed event below | CERTAIN | Neither b1 nor b2 is live anymore. |

```json
{ "id": "b3", "product": "002", "status": "9", "replaces": ["b1", "b2"] }
```

Add corrections only on independent evidence. Never choose a test because it would make the paperwork agree. For a plain CSV the [original rule](README.md) still rejects duplicate products.

## Bring a lot

Use the exact [example fields](reports/retests.json) in a UTF-8 JSON file. Pass up to 64 files per invocation, each at most 128 KiB. Inputs are local. The output includes a digest of the file and repeats product and event IDs. Keep it private for real deliveries.

- A trusted manifest must identify a single factory A or B and list the entire lot in `products` as unique three-digit strings. Supply at least one test per product. The claim is an integer literal from 0 to 100.
- Each test has a unique event ID of 1 to 48 ASCII letters, digits, underscores or hyphens, a listed product, a string status (`"0"`, `"1"` or `"9"`) and a list of distinct earlier event IDs it replaces for that product. Record order is irrelevant. Repeated deliveries of the same event count once, ignoring the order of its replacement list. At most 2,048 input events including repeats.
- Supply `complete: true` and `independent: true` only if the export is complete, exactly one live test applies per product, and **every combination across products is allowed**. An event is live if no other event replaces it. Two unrelated live events for one product are alternatives. Do not use this model if, for instance, one lab recall would invalidate several tests together.
- The caller vouches for those assumptions and for replacement authority. The replay checks the codebooks and the YIELD rule. It cannot authenticate a log, discover omitted records or prove which test is true.

## Reading the decision

`possiblePercents` contains every attainable rounded integer. `mayBeUndefined` flags a possible zero denominator. An undefined value never matches a number. For a mixed set, even one undefined alternative prevents CERTAIN. If **all** interpretations lack inspected items the result is UNDEFINED. A malformed log, missing reference, conflicting event ID or cycle yields INVALID and exit code 2. A pack verification error stops the batch. Read the verdict even when the command succeeds.

The two examples called `supporting` and `opposing` each list one live event per product in `productOrder`. A missing example is null. They show possibility, not likelihood. Only a POSSIBLE verdict needs more information to decide whether the printed number matches. Ask for the authoritative live result of each product in `recheck`. The list is minimal for a single trip that must decide **this claim** under every outcome. It need not settle the exact rate.

## Why this fits without enumerating histories

For each outcome (pass, fail, uninspected), count the products that **require** it and the products that **allow** it. Three counts between those bounds summing to the lot size are attainable. To see why, match one slot per requested outcome to a distinct eligible product. By [Hall's theorem](https://math.mit.edu/~goemans/18433S13/matching-notes.pdf#page=6), each subset of slots needs enough eligible products. One outcome uses its upper bound. Two outcomes can use all products except those forced to the third, which is exactly the third lower bound. All three cover the lot. This shortcut depends on having only three outcomes.

The [solver](src/retests.mjs) visits feasible counts, rounds half up over inspected products with integer arithmetic, then reconstructs examples by keeping the remaining counts feasible. It checks at most one representative of each of the four ambiguous outcome sets. Products sharing a set have identical influence on this claim.

A product is necessary if changing just its live choice can change whether the claim matches. Without checking it, those two possibilities look identical. Checking every necessary product also suffices. Any two remaining explanations can be connected by changing one unchecked choice at a time. None of those changes can flip the verdict. The [tests](tests/retests.test.mjs) independently enumerate all triples of nonempty outcome sets and compare the claim, witnesses and pickup list.
