// Human check for big levels, where the full forgiving search runs out of room.
// Replays the saved solver route to get its landing spots, then searches forgiving launches
// (see tests/robust.ts) from spot to spot. Reports each stretch that only exact play gets through.
// Usage: npm run robust:follow -- 17 18 19
import fs from 'node:fs';
import { LEVELS } from '../src/levels';
import { cloneSim, launch, newSim, parseLevel, settle, step, DT, TILE, type Sim } from '../src/engine';
import { robustBfs } from '../tests/robust';
import type { Action } from '../tests/solver';

for (const n of process.argv.slice(2).map(Number).filter(Boolean)) {
  const def = LEVELS[n - 1];
  const L = parseLevel(def);
  const { path } = JSON.parse(fs.readFileSync(`tests/routes/L${String(n).padStart(2, '0')}.json`, 'utf8')) as { path: Action[] };
  // Landing spots of the exact route.
  const spots: Sim[] = [];
  const s = newSim(L);
  for (const a of path) {
    for (let t = 0; t < a.wait - 1e-9; t += DT) step(s);
    launch(s, a.angle, a.power); settle(s, 4);
    spots.push(cloneSim(s));
    if (s.mode === 'won') break;
  }
  const near = (s: Sim, p: Sim) => (s.got & p.got) !== p.got ? false : p.mode === 'won' ? s.mode === 'won'
    : s.mode !== 'won' && ((p.mover >= 0 && s.mover === p.mover) || Math.hypot(s.x - p.x, s.y - p.y) < 2.5 * TILE);
  let cur = newSim(L), idx = -1, launches = 0;
  const hard: string[] = [];
  const t0 = Date.now();
  while (idx < spots.length - 1) {
    // Forgiving launches to any later spot (prefer the furthest one reached at the same depth).
    const r = robustBfs(def, x => spots.some((p, i) => i > idx && near(x, p)), { start: cur, maxJumps: 5, maxStates: 4000 });
    if (r.node) {
      let reached = idx;
      spots.forEach((p, i) => { if (i > idx && near(r.node!.s, p)) reached = i; });
      launches += r.node.d; cur = r.node.s; idx = reached;
      continue;
    }
    // No forgiving way on: note the stretch and take the exact launch to keep going.
    const p = spots[idx + 1];
    hard.push(`step ${idx + 2} (to ${(p.x / TILE - 1).toFixed(0)},${(p.y / TILE - 1).toFixed(0)})`);
    const a = path[idx + 1];
    cur = idx < 0 ? newSim(L) : cloneSim(spots[idx]);
    for (let t = 0; t < a.wait - 1e-9; t += DT) step(cur);
    launch(cur, a.angle, a.power); settle(cur, 4);
    idx++; launches++;
  }
  console.log(`L${n} ${def.name}: ${hard.length ? 'HARD at ' + hard.join(', ') : 'forgiving all the way'}; ${launches} launches with all glints (par ${def.parJumps}) [${((Date.now() - t0) / 1000).toFixed(0)}s]`);
}
