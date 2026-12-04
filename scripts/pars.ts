// Sets each level's par from its solver result (tests/routes): launches = solver best + 1,
// time = solver flight time + 2.4 s of aiming per par launch + 3 s, rounded up.
import fs from 'node:fs';

const src = fs.readFileSync('src/levels.ts', 'utf8');
let i = 0;
const out = src.replace(/par: \[(\d+), (\d+)\]/g, (m) => {
  i++;
  const f = `tests/routes/L${String(i).padStart(2, '0')}.json`;
  if (!fs.existsSync(f)) return m;
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!r.minWin) return m;
  const winT = r.winTime ?? (r.suggest[1] - r.minWin * 1.6 - 2);
  const j = r.minWin + 1;
  const t = Math.ceil(winT + 2.4 * j + 3);
  console.log(`L${i}: par ${j} launches, ${t}s`);
  return `par: [${j}, ${t}]`;
});
fs.writeFileSync('src/levels.ts', out);
