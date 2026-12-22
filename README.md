# Turbo Taffy Grand Prix — 12 Karts, 96 Item Boxes, 8 Tracks, 3 Laps, 1 Golden Trophy

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/naipi11/kart-game/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/naipi11/kart-game/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A candy kart racer that runs entirely in your desktop browser — no downloads, no network, no build step. Every number in the title is literally in the game:

- **12 karts** — you (Pip) plus 11 named rivals with their own colours and driving personalities, lined up on a 2-wide × 6-row starting grid.
- **96 item boxes** — exactly 12 glowing `?` boxes on every track, in four rows of three around the lap.
- **8 tracks** — Candy Coast, Taffy Hills, Soda Lake, Peppermint Forest, Caramel Desert, Jelly Volcano, Mint Snowfield and the Golden Taffy Final, each a closed circuit with its own scenery and surface.
- **3 laps** per race, with a live lap counter, position readout, minimap, standings ticker and speedometer.
- **1 golden trophy** — win the 8-race cup on points and it is yours.

## How to play

Race the full **Cup Mode** (all 8 tracks in sequence, points after every race, trophy at the end) or pick any single track. Grab item boxes for one of **8 items**: Chili Boost, Soap Slick, Bubble Shield, Coin Magnet, Soda Rocket, Taffy Trap, Star Sprinkles and Coin Cache — the roulette favours defence at the front and comebacks at the back, and the AI rivals pick up and use items too. Collect coins to raise your top speed, hit boost pads, drift corners for a mini-boost, and time your launch for a rocket start (too eager and you false-start). Grass, sand, snow and ash all slow you down, so keep to the ribbon — unless the shortcut in your heart says otherwise.

| Control | Action |
| --- | --- |
| `W A S D` / Arrow keys | Drive and steer |
| `SHIFT` (hold in corners) | Drift — release for a mini-boost |
| `SPACE` or mouse click | Use item |
| Mouse | Menus, track select, buttons |
| `P` / `ESC` | Pause |
| `R` | Restart race |
| `M` | Mute |

Add `?seed=N` to the URL for a reproducible race (same grid, decor and item luck every time).

## Running it

The game is static files under `game/`; any static server works:

```sh
node serve.ts            # http://localhost:8080
# or: python3 -m http.server -d game 8080
```

Hand-in (copies `game/` + `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

```
game/index.html        page shell (1280x720 canvas, letterboxed)
game/style.css         page styling
game/src/data.js       pure logic: 8 tracks, 12 racers, 8 items, spline geometry
game/src/render.js     all canvas drawing (world, karts, HUD, screens)
game/src/main.js       state, physics, AI, items, input, staged ?shot= scenes
game/src/audio.js      synthesized WebAudio music + effects (no audio files)
main.ts                hand-in program (dossier via vendor/makefun-game.ts)
serve.ts               tiny static server for local play
screenshots/           1-cover, 2-race, 3-items, 4-finish (real renders)
shots.json             the ?shot= scene behind each screenshot
```

All art, names, music and code are original. MIT licensed — see `LICENSE`.
