# Hand the proof to someone else

The receiver can check the 48-lot decision on a laptop without a package manager or a network. Give the reviewer **desk.html** from a trusted copy. Keep the repository for a separate source replay. Nothing in the page needs a local server, a browser extension, an account or a model.

## What is being checked?

| Question | Where to check | Evidence and limit |
| --- | --- | --- |
| Could a different pair stay behind? | Open the first view | The offline reader counts products from both sides of each swap, using the embedded cards. It checks every pair and compares the unique answer with the proposed pickup. |
| Why did the total change? | Expand **View both assignments** | Pick a report. Check its lot numbers and add the lengths of the lots supplied by A. Every status is 1 in this example. |
| Can identical reports share a return? | Select **Two deliveries** | The page shows two previously computed ticket results and recounts the remaining assignments. An arrival ID must come from an independent log. |
| Did these examples use the supplied images? | Run the command below | The local replay checks the CLI verify and cite outputs, reads the three cards over MCP, checks the composition, runs the solver and ticket workflows and compares the **data and reader** with the snapshot. |
| Are the labels genuine? | Check the originals at the dock | The software cannot establish physical origin. |

## Reproduce

From the project root with Node 24, use the locked dependencies. After installation the following checks run locally.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/proof-desk.mjs
node --test tests/proof-desk.test.mjs
```

[The export script](scripts/proof-desk.mjs) uses only [the dense fixture](reports/dense.json), [the three-lot report](reports/collect.json) and the fixed public archive. A changed export stops the check. Only a maintainer intentionally refreshing the example should pass `--refresh`. Review that diff separately. The source check does not sign the HTML or check arbitrary changes to its display code.

## Why one pair is safe

A one-trip request must settle the truth of the entire report for **every** legal return, including an unfavorable one. With 19 lots from A, once 46 labels are known the two remaining labels are either forced or can trade places. Lots 17 and 24 are identical in length, codes and membership in all eight rows. Their exchange has no effect on any row.

For each of the other 1,127 pairs the reader finds a supporting assignment and a second assignment that changes only those two labels and breaks a claim. Any request that leaves that pair behind can receive the same visible labels in both cases. It cannot settle the report. Omitting three labels would omit at least one such pair.

[The reader](src/desk-proof.mjs) is deliberately specific to these public examples. It compares actual product counts and accepts neither a bare minimum nor an incomplete set of examples. The general-purpose [collection command](COLLECT.md) handles other reports and may return an unavailable plan.

The examples, code and text were created and tested with OpenAI Codex. They are synthetic and covered by the repository's [Apache-2.0 license](LICENSE).
