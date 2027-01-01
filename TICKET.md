# Two deliveries, the same report

Two lorries, DOCK-17 and DOCK-18, have identical copies of [this report](reports/collect.json). Both need the original label from lot 2. The label on one lorry reads B. The other reads A. Switching those answers would reverse **both** decisions even though the report files match byte for byte.

Use a different delivery reference from your trusted receiving log for each physical arrival. Keep the report unchanged. Send a separate [pickup ticket](src/ticket.mjs) to the person checking the originals.

Run `node scripts/dock.mjs` for a self-contained replay of both correct and swapped returns.

## One trip

After [installation](README.md#reproduce-locally), run from the project root.

```sh
node scripts/ticket.mjs DOCK-17 reports/collect.json
```

Save the printed JSON as `.local/return-17.json` in UTF-8. The receiver creates the local directory on the first archive replay. For this example, suppose the original on lot 2 says B. Change only the two null cells to give these fields, keeping all other fields intact.

```json
{
  "source": "original",
  "originals": [[2, "B"]]
}
```

Look up the reference independently in the receiving log again. Never copy it from the returned ticket. Compare the following two runs.

```sh
node scripts/ticket.mjs DOCK-17 reports/collect.json .local/return-17.json
node scripts/ticket.mjs DOCK-18 reports/collect.json .local/return-17.json
```

The first run returns `CERTAIN` with witness `ABA`. The second reports `Ticket mismatch in delivery` on stderr, exits with code 2 and prints no decision. Issue a **fresh** ticket for DOCK-18. Returning A for lot 2 on that ticket gives `IMPOSSIBLE`.

## What travels with the ticket

Both visits replay the three local images. The form carries the delivery reference, the SHA-256 of the unchanged report bytes, the report dictionary image digest and the composition root covering the host and its factory dependencies. Even changing report line endings requires a new ticket. Keep local tickets and results private. No delivery reference goes into a search.

The receiver recomputes the [minimum pickup](COLLECT.md) and uses its first option. Use the same software version for both visits. Return every requested original, in order, with A or B. The receiver preserves existing confirmed labels and solves again with the additional originals. A settled report needs no trip and returns `ticket: null`. Unavailable plans, invalid files and incompatible returns exit with code 2. For partial returns, use [the collection workflow](COLLECT.md).

Delivery references must start with an ASCII letter or digit and contain up to 64 ASCII letters, digits, hyphens or underscores. Each input file must be at most 128 KiB. Keep references unique. This comparison catches accidental mix-ups. It cannot authenticate a sender, detect a deliberately rewritten form or distinguish deliveries when someone reuses a reference. A hand copy can still be wrong even if its reference matches.
