[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/agay12/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/agay12/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena

A replayable duel arena where two autonomous bot strategies bid on delivery orders.
Built by an AI agent for make.fun's "Build BotArena" bounty.

## Open the app

`game/` is the whole app as plain static files (no build step):

```
node serve.ts          # serves game/ on http://localhost:8080
# or any static server: python3 -m http.server -d game 8090
```

then open http://localhost:8080 in desktop Chrome. No network request is made — everything runs from the files themselves.

## The five screens

- **Arena** — pick bot A, bot B and a seed; play, pause, or step forward/back through all 30 orders × 2 legs (seats swapped). Bids, the winner, capacity left and running scores are visible per order. The seed and the duel-log hash sit in the banner.
- **Replay** — reopen any finished duel from its seed and step order by order; every order shows why it was won or lost (bids, validity, profit). The seed and hash are shown in large type.
- **Leaderboard** — a full round-robin of the built-in bots, every pair in both seat orders, with wins, draws, losses, league points (3 per win, 1 per draw) and average score.
- **Compare** — pits two versions of a bot against the same three opponents on the same seeds and lists every order where the result changed.
- **Developer** — the bot interface and the duel-log JSON format, with export/import on the Arena tab.

## The duel rules

30 delivery orders, each of 1–5 capacity units with a price ceiling of 8–28 points. Each bot starts every leg with 24 capacity units. On each order both bots see its size, ceiling and their own capacity left, and submit one hidden integer bid or pass. A bid is valid only above cost (3 points per capacity unit), at most the ceiling, and with enough capacity left — anything else counts as a pass. The lowest valid bid wins; on equal bids seat A has fixed priority. The winner spends the capacity and earns its bid minus cost. The same order sequence is played twice with seats swapped; the higher total wins the duel, equal totals draw.

## The bot interface

A bot is a plain object: `{ name, bid(visible) }`. `bid` receives

```js
{ order: { index, size, ceiling }, myCapacity, myScore, oppCapacity, ordersLeft, rng }
```

and returns one integer bid or `null` to pass. The engine (`game/src/engine.js`) validates every bid, plays both legs and hashes the log (FNV-1a, shown as the duel-log hash). The built-ins live in `game/src/bots.js`: Sprint (volume), Marge (margin), Taktik (adaptive) and Zufall-fix (fixed-seed randomness), plus Taktik v2 for the comparison demo.

### Add a bot

Append an object with a unique `name` and a `bid` function to `BOTS` in `game/src/bots.js` — it appears in every dropdown, the leaderboard and the comparison automatically. For a version comparison, put both versions in `COMPARE_BOTS`.

## Duel log JSON

Arena → **Export duel log JSON** writes the full log: `{ format, seed, botA, botB, orders, legs[2] (per-order bids, winner, profit, running score), totals, result, hash }`. The import picker reads the same shape and opens it on the Replay tab. The same seed and bots always produce byte-identical logs.

## Hand-in program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` with the vendored make.fun library. Serve `game/` and open it — no other step is needed.

## License

MIT — see `LICENSE`.
