# Skylark Isle — a complete flight game in the browser

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/m1651/makefun-best-flight-game-20261219/rank.svg)](https://make.fun/leaderboard)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/m1651/makefun-best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

You are the island pilot of Skylark Isle: one little red-and-cream Kestrel
propeller plane, one grass-green island with a lake, a harbour town, pine
forests and snow-capped peaks — and a job board of sorties that get harder
as the day wears on, from a morning ring slalom to a sunset cargo run.

Everything is procedural and offline: a real 3D-projected heightfield island
rendered on a 2D canvas, a polygon-built aircraft with banking, pitch and
moving control surfaces, a full glass-cockpit HUD (airspeed, altitude,
heading tape, artificial horizon, throttle, fuel, hull, vertical speed,
minimap), WebAudio engine/wind/warning sound, and no libraries, fonts,
images or network requests at all. Open `game/index.html` from any static
server and fly.

## How to play

- **Throttle:** `W` / `S` or `Shift` / `Ctrl`
- **Pitch & roll:** arrow keys (or `A` / `D` to roll); move the mouse to
  steer with the pointer instead
- **Rudder:** `Q` / `E` · **Flaps:** `F` · **Landing gear:** `G`
- **Brakes:** `B` · **Drop cargo:** `Space`
- **Camera (chase / cockpit):** `C` · **Pause:** `P` · **Help:** `H`
- **Restart sortie:** `R` · **Next sortie:** `Enter` on the results screen

Fly too slowly and the wing stalls — buffet first, then the nose drops, and
she only flies again once real speed is back; pull too hard and the G meter
complains. Ailerons go lazy at low speed, and ground effect cushions the
last metres of the flare. Fuel burns with throttle — land at the island
strip and slow to a stop to refuel and patch the hull. Hard arrivals bend
the aeroplane, and the island always collects its debt.

## The sorties

1. **Ring Slalom** — thread eight glowing rings over lake, town and ridge.
2. **Cargo Drop** — drop three supply crates onto marked clearings.
3. **Canyon Run** — low gates down the river valley; stay under the ceiling.
4. **Precision Landing** — a judged final approach: sink rate, alignment
   and touchdown point all count.
5. **Checkpoint Race** — a timed lap of the island against the clock.
6. **Sunset Delivery** — rings, a cargo drop and a landing before dark,
   on one tank of fuel.

Each sortie scores points and awards a bronze, silver or gold medal.

## Layout

- `game/index.html` — the page; loads `game/src/main.js` as an ES module.
- `game/src/` — one module per job: terrain, sky, world rendering, aircraft,
  flight model, HUD, instruments, minimap, missions, input and audio.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game.
