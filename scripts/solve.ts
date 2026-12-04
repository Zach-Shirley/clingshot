// Usage: npm run solve -- [level numbers, 1-based]
// Solves each level, prints the result and saves the route to tests/routes/LNN.json.
// tests/levels.test.ts replays every saved route to prove each level is beatable.
import fs from 'node:fs';
import { LEVELS } from '../src/levels';
import { solve } from '../tests/solver';

const args = process.argv.slice(2).map(Number).filter(n => n > 0);
const list = args.length ? args : LEVELS.map((_, i) => i + 1);
fs.mkdirSync('tests/routes', { recursive: true });
for (const n of list) {
  const def = LEVELS[n - 1];
  const t0 = Date.now();
  const r = solve(def);
  const sugJ = r.minWin ? Math.ceil(r.minWin * 1.25) : null;
  const sugT = r.winTime && r.minWin ? Math.ceil(r.winTime + r.minWin * 1.6 + 2) : null;
  console.log(`L${n} ${def.name}: minWin=${r.minWin} minAll=${r.minAll} winT=${r.winTime?.toFixed(1)} states=${r.states} ` +
    `(par now ${def.parJumps}j/${def.parTime}s, suggest ${sugJ}j/${sugT}s) ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (r.path) fs.writeFileSync(`tests/routes/L${String(n).padStart(2, '0')}.json`,
    JSON.stringify({ level: n, name: def.name, minWin: r.minWin, minAll: r.minAll, winTime: r.winTime, suggest: [sugJ, sugT], path: r.path }, null, 1));
}
