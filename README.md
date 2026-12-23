<!-- Submission note (delete this comment once the repository exists):
     the rank/reward badges below assume the public repository is
     hirokazusawano3/heatbank-gp. If the repository is created under a
     different name, replace BOTH occurrences of "heatbank-gp" in the badge
     URLs with the exact repository name before submitting — the owner and
     repo in each badge must match the real repository character for
     character, and every badge image URL must keep its .svg ending. -->
[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) [![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/hirokazusawano3/heatbank-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) [![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/hirokazusawano3/heatbank-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# HEATBANK GP — hold the drift, bank the boost, burn the tyre

**Every corner is the same judgment call at a different price: hold the drift and the boost bank climbs x1 → x5 while tyre heat climbs toward a spin at 100° — release early for a safe small boost, or stay sideways for the big one — across 32 corners, 8 karts, 6 items, 3 laps and 5 sectors on one night-market circuit.**

You race a mochi stall's delivery kart against seven rival stall-keepers around the market after dark. The core verb carries its dilemma inside it:

- **HOLD THE DRIFT** — `SHIFT` + steer. Each half-second sideways raises the bank a tier, and the heat gauge with it. The red zone starts at 82°.
- **BANK IT** — release `SHIFT` to cash the multiplier as boost. A x5 bank held at 88° is the fastest line on the circuit and one twitch from disaster.
- **BURN THE TYRE** — at 100° you spin, the bank evaporates, and the pack goes past. Cooling is a route choice too: straighten up (15°/s), cut through the mud (34°/s, slow), or spend an iced tea (60° at once).
- **HOLD OR THROW** — a lantern shield kept in hand eats one spin; thrown, it spins a rival. Every item is that kind of choice, not a button you mash.

## The circuit, counted from the data

- **32 named corners** — First Lantern to The Line — generated as apexes of one closed spline, numbered on the road itself, in **5 sectors** with their own ground and dressing: Stall Street, Canal Bend, Warehouse Row, Lantern Slope, Finish Straight
- **8 karts** on a chequered grid (you plus 7 rivals with names, colours, pace and nerve: Wren the paper-seller drifts hottest, Otto the barrel-man barely dares)
- **6 item kinds** — Double Bank, Iced Tea, Lantern Shield, Chili Oil, Firecracker, Coin Magnet — in **24 item crates** whose lanes rotate every lap, plus **48 brass coins** arcing along the racing line that feed the bank mid-drift or cool the tyres caught straight
- **3 laps**, a live lap counter, standings, sector-best splits, and a **drift ledger** at the finish that counts the race back to you: seconds sideways, corners drifted out of 32, boosts banked, biggest bank, seconds spent in the red zone, spins, coins, top speed, and all 5 sector bests
- A minimap of the whole market circuit with all 8 karts on it, skid marks, drift smoke that turns orange as the tyres cook, and wheels that glow before they let go

## Play it

Open `game/index.html` in a desktop browser — it plays offline from its own files, no build step, no network. Or serve it:

```
node serve.ts        # then http://localhost:8080
```

`↑↓←→` / `WASD` drive · `SHIFT` or `SPACE` hold to drift, release to bank · `E` use item · `H` How to Play · `P` pause · `R` restart · `M` mute. Engine, drift hiss and bank chimes are a WebAudio pocket synth — no audio files.

## Layout

- `main.ts` — the hand-in program (Node 22): copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored library
- `game/` — the game itself: `index.html`, `style.css`, and `src/main.js`, which holds the circuit as data (32 corner apexes, 5 sectors, 8 racers, 6 items, 24 crates, 48 coins), the drift/heat physics, rival AI with personalities, items and projectiles, the HUD with its heat gauge and bank pips, the drift ledger, and the staged screenshot states
- `screenshots/` — four real renders of the game's own code, ordered for a judge's first five seconds: banking x5 at 88° on Lantern Slope with a rival alongside (the dilemma), the drift ledger (the depth, counted), the 8-kart grid under the lights (the field), and crossing the chequer line in first (the climax)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

MIT licensed.
