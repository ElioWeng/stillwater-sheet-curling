# Stillwater Sheet — Championship Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/ElioWeng/stillwater-sheet-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/ElioWeng/stillwater-sheet-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete curling match in plain static files — no build step, no downloads,
no image or audio assets. The pebbled ice, granite stones, lantern-lit rink and
every clack and brush stroke are drawn or synthesised in code.

## The match

Six ends, eight stones a side, hammer carried the way the real game carries it:
score and you give it up, blank the end and you keep it, tied after six and an
extra end decides it. Amber is yours; Crimson is skipped by an AI that reads
the end — who is counting, who holds hammer, what the match score demands —
simulates a spread of candidate deliveries on the same physics you play on,
and calls its shot out loud ("Freeze to their stone. Dead weight.").

- **True curl.** A turning stone bends sideways harder as it slows, so the
  wide line comes back late — around a centre guard and onto the button. The
  aim planner's dotted ghost is simulated with the identical physics step, so
  the line it promises is the line the ice delivers.
- **Shot calls.** DRAW, GUARD, FREEZE and TAKE-OUT presets aim at the stone
  that matters; then fine-tune line (mouse), weight (wheel / W S, with guard /
  draw / take-out landmarks on the meter) and handle (A / D in-turn, out-turn).
- **Sweeping that matters.** Hold mouse or SPACE and wiggle while the stone
  slides: the brush trail polishes the ice, carrying the stone farther and
  holding it straighter, against a stamina bar. Sweep a draw the whole way
  and you will sail through the house — judgment is the game.
- **Living ice.** Every end is re-pebbled: keen, championship, heavy or swingy
  ice, with top and bottom lanes running a touch keener or heavier. Preset
  weights re-calibrate; the ghost always tells the truth.
- **Modes.** Match vs AI skip (Club / Provincial / World — execution error and
  search width, never different rules), two players on one keyboard, and a
  10-shot practice sheet scored by closeness to the button.
- **The rink.** Top-down sheet with house, hog and back lines, free-guard zone,
  counting stones ringed and numbered, a house-zoom inset, end-by-end table,
  match stats (draws in, take-outs landed, sweep carry), synthesised slide
  rumble, granite clacks, brush strokes and crowd.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Aim line (the skip's broom) |
| Wheel / W S | Weight |
| A / D | In-turn / out-turn handle |
| 1–4 | Shot call: draw, guard, freeze, take-out |
| Enter / Space | Deliver |
| Hold mouse / SPACE + wiggle | Sweep |
| Z | House zoom |
| F | Fast-forward ×2 |
| M | Mute |
| P / Esc | Pause |

## Run it

Serve `game/` with any static server, or from the repository root:

```sh
node serve.ts   # http://localhost:8080
```

Hand the entry in (copies `game/` and `screenshots/` out and writes the dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/src/config.js` — sheet measurements, teams, weights, ice reads, AI levels
- `game/src/physics.js` — friction, curl, collisions, sweeping, scoring, shot simulation
- `game/src/ai.js` — the opposing skip: candidate search and match strategy
- `game/src/render.js` — ice, house, stones, brush trail, scoreboard, overlays
- `game/src/audio.js` — synthesised rink sound, no audio files
- `game/src/shots.js` — staged screenshot scenes (`?shot=cover|takeout|score|planner`)
- `game/src/main.js` — input and the match state machine
- `main.ts` — hands the game in with the vendored make.fun dossier library

---

<sub>Entered on [make.fun](https://make.fun/?ref=22a9wfrs&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
