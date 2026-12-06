# Sticky Jump Ninja

**Drag, fling, stick.** Help Kibo, a little ink ninja with a red headband, climb the Ember Spire, then cross the Rift: 30 hand-made levels in two worlds.

Play it: **https://zach-shirley.github.io/clingshot/**

![Sticky Jump Ninja](docs/screenshot.png)

## How to play in 30 seconds

- **Drag back** anywhere and let go to launch Kibo, like a slingshot. A longer drag means more power, and the dotted arc shows where you'll go.
- Kibo **sticks** to stone: floors, walls and ceilings. Chain launches to reach the glowing **gate**.
- **Ice** doesn't stick. Kibo bounces off it and slides along icy floors.
- In the Rift, **warp rings** come in pairs. Fly into one and you pop out of its twin (same colour) with the same speed and direction.
- **Spikes**, pits and **shades** send you back to the start of the level.
- Every level has 3 **glints** (gold coins) to collect and 3 **stars** to earn: one for clearing it, one for using no more launches than par, and one for beating the par time.

Keyboard: **← →** aim, **↑ ↓** power, **Space** launch, **R** restart, **Z** look around, **Esc** pause.

## The worlds

**World 1: The Ember Spire**, under a blood moon.

| Chapter | Levels | New idea |
|---|---|---|
| The Lower Steps | 1–6 | launching, walls, ceilings, pits, spikes |
| The Ice Halls | 7–9 | ice: bounces, bank shots, sliding |
| The Clockworks | 10–13 | moving platforms, lifts, an ice shaft |
| The Shade Gardens | 14–16 | shades that patrol and orbit |
| The Crown | 17–20 | everything at once |

**World 2: The Rift**, a violet sky split by a glowing tear. It opens once you have cleared 16 Spire levels.

| Chapter | Levels | New idea |
|---|---|---|
| First Rings | 21–23 | warp rings: through walls, keeping your speed |
| Rings and Ice | 24–25 | two ring pairs, banking into rings |
| Rings in Motion | 26–28 | rings with a ferry, a shade, ring loops |
| The Heart | 29–30 | everything in the Rift at once |

The level select shows each level's stars, best time and fewest launches (green when at or under par), with star totals for each world.

Progress (stars, best launches, best time, glints) is saved in your browser. It installs as an app and plays offline.

## Look

The art is an original ukiyo-e and ink-wash style, all drawn in code: washi-paper skies, sumi mountains with pagodas and pines, ink-stone blocks, ice, iron spikes, lacquered platforms, a torii gate at the end of every level and gold coins to collect. The Spire is set at dusk under a vermilion sun with drifting cherry petals. The Rift is set at night under a moon mended with gold, with waves and fireflies. Kibo crouches lower the harder you pull back.

## Built with

- TypeScript, Vite and the 2D canvas. No runtime dependencies.
- A small deterministic physics engine (`src/engine.ts`): a circle against tiles, sticky and slick contacts, warp rings, moving platforms and patrols on a fixed 120 Hz step.
- Every level is checked by a solver (`tests/solver.ts`). It searches launches through the real game physics and saves a route that collects every glint and reaches the gate. `npm test` replays each saved route, so every level is proven beatable. `npm run solve -- 7` re-solves level 7 (tall levels use `scripts/solve-waypoints.ts`, which chains searches through waypoints), and `python scripts/pars.py` sets every par from the solver results.
- Beatable is not the same as fair, so there is also a human check (`tests/robust.ts`). It only counts a launch if sloppy retries also land in the same place: aim off by 5°, power off by 8%, and release 0.15 s early or late on moving levels. `npm run robust -- 13` checks the gate and every glint and saves the forgiving launch count to `tests/routes/forgiving.json`. `pars.py` uses that count, so par never needs perfect shots. For the big levels, `npm run robust:follow -- 20` walks the saved route hop by hop.
- In `npm run dev`, every level is unlocked for play-testing. The built game unlocks them in order.
- The music and sound effects are synthesised in code with Web Audio: one theme for each world, with no audio files.

```
npm install
npm run dev      # http://127.0.0.1:5517
npm test
npm run build    # BASE_PATH=/play/clingshot/ npm run build for a sub-path
```

Pushes to `main` build and deploy to GitHub Pages (`.github/workflows/pages.yml`, base path `/clingshot/`). The build works at `/` or under any base path (`BASE_PATH` env or `vite build --base=/play/clingshot/`). The generated service worker uses scope-relative URLs.

## License

All rights reserved; source is public to read.
