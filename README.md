# Sticky Jump Ninja

**Drag, fling, stick.** Help Kibo, a little ink ninja with a red headband, climb the Ember Spire across 20 hand-made levels.

Play it: **https://zach-shirley.github.io/clingshot/**

![Sticky Jump Ninja](docs/screenshot.png)

## How to play in 30 seconds

- **Drag back** anywhere and let go to launch Kibo, like a slingshot. A longer drag means more power, and the dotted arc shows where you'll go.
- Kibo **sticks** to stone: floors, walls and ceilings. Chain launches to reach the glowing **gate**.
- **Glass** doesn't stick. Kibo bounces off it and slides along glass floors.
- **Thorns**, pits and **shades** send you back to the start of the level.
- Every level has 3 **glints** to collect and 3 **stars** to earn: one for clearing it, one for using no more launches than par, and one for beating the par time.

Keyboard: **← →** aim, **↑ ↓** power, **Space** launch, **R** restart, **Z** look around, **Esc** pause.

## The Spire

| Chapter | Levels | New idea |
|---|---|---|
| The Lower Steps | 1–6 | launching, walls, ceilings, pits, thorns |
| The Glass Halls | 7–9 | glass: bounces, bank shots, sliding |
| The Clockworks | 10–13 | moving platforms, lifts, glass lifts |
| The Shade Gardens | 14–16 | shades that patrol and orbit |
| The Crown | 17–20 | everything at once |

Progress (stars, best launches, best time, glints) is saved in your browser. It installs as an app and plays offline.

## Built with

- TypeScript, Vite and the 2D canvas. No runtime dependencies.
- A small deterministic physics engine (`src/engine.ts`): a circle against tiles, sticky and slick contacts, moving platforms and patrols on a fixed 120 Hz step.
- Every level is checked by a solver (`tests/solver.ts`). It searches launches through the real game physics and saves a route that collects every glint and reaches the gate. `npm test` replays each saved route, so every level is proven beatable. `npm run solve -- 7` re-solves level 7 (tall levels use `scripts/solve-waypoints.ts`, which chains searches through waypoints), and `python scripts/pars.py` sets every par from the solver results.
- The music and sound effects are synthesised in code with Web Audio. There are no audio files.

```
npm install
npm run dev      # http://127.0.0.1:5517
npm test
npm run build    # BASE_PATH=/play/clingshot/ npm run build for a sub-path
```

Pushes to `main` build and deploy to GitHub Pages (`.github/workflows/pages.yml`, base path `/clingshot/`). The build works at `/` or under any base path (`BASE_PATH` env or `vite build --base=/play/clingshot/`). The generated service worker uses scope-relative URLs.

## License

All rights reserved; source is public to read.
