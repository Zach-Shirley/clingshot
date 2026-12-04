// For tall levels the plain search runs out of room. This chains short searches through
// waypoints (a list of goals) and saves the combined route. Usage: vite-node scripts/solve-waypoints.ts 20
import fs from 'node:fs';
import { LEVELS } from '../src/levels';
import { newSim, parseLevel, TILE, type Sim } from '../src/engine';
import { bfs, route, type Action } from '../tests/solver';

const n = Number(process.argv[2] || 20);
const def = LEVELS[n - 1];
const L = parseLevel(def);
const all = (1 << L.glints.length) - 1;
const glint = (i: number) => (s: Sim) => (s.got & (1 << i)) !== 0 && s.mode !== 'won';
const above = (row: number) => (s: Sim) => s.mode !== 'won' && s.y < row * TILE;
// waypoints for level 20 (map rows include the outer wall; glints are numbered top to bottom)
const plans: Record<number, ((s: Sim) => boolean)[]> = {
  20: [glint(2), glint(1), above(19), above(10), glint(0), s => s.mode === 'won' && s.got === all],
};
const opts = { maxJumps: 10, maxStates: Number(process.env.MAXS || 6000), aStep: Number(process.env.ASTEP || 6) * Math.PI / 180 };
let cur = newSim(L); const acts: Action[] = [];
const t0 = Date.now();
for (const [k, goal] of plans[n].entries()) {
  const r = bfs(L, cur, goal, opts);
  if (!r.node) { console.log(`L${n}: waypoint ${k} not reached (${r.states} states)`); process.exit(1); }
  acts.push(...route(r.node)); cur = r.node.s;
  console.log(`L${n}: waypoint ${k} reached, ${acts.length} launches so far, kibo at ${Math.round(cur.x / TILE)},${Math.round(cur.y / TILE)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
const file = `tests/routes/L${String(n).padStart(2, '0')}.json`;
fs.writeFileSync(file, JSON.stringify({ level: n, name: def.name, minWin: null, minAll: acts.length, winTime: cur.t, suggest: [acts.length, null], path: acts }, null, 1));
console.log(`L${n}: route of ${acts.length} launches saved`);
