// Usage: npm run robust -- [level numbers, 1-based]
// For each level: can a person (sloppy aim, power and timing) reach the gate, and can they get
// every glint? Prints one line per level; "HARD" means only near-pixel-perfect play gets through.
// Saves the forgiving launch counts to tests/routes/forgiving.json; scripts/pars.py uses them.
import fs from 'node:fs';
import { LEVELS } from '../src/levels';
import { parseLevel } from '../src/engine';
import { robustBfs, robustRoute } from '../tests/robust';

const args = process.argv.slice(2).map(Number).filter(n => n > 0);
const FILE = 'tests/routes/forgiving.json'; // level -> launches on the forgiving route (used by pars.py)
const saved: Record<string, number | null> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const list = args.length ? args : LEVELS.map((_, i) => i + 1);
for (const n of list) {
  const def = LEVELS[n - 1];
  const L = parseLevel(def);
  const t0 = Date.now();
  const win = robustBfs(def);
  let line = `L${n} ${def.name}: `;
  if (!win.node) line += `HARD gate (no forgiving route, ${win.states} states${win.capped ? ', capped' : ''})`;
  else line += `gate in ${win.node.d} forgiving launches (par ${def.parJumps})`;
  // Each glint on its own: forgiving route from the start that picks it up and survives.
  const missing: number[] = [];
  for (let g = 0; g < L.glints.length; g++) {
    const r = robustBfs(def, s => (s.got & (1 << g)) !== 0 && s.mode !== 'dead', { maxJumps: 10, maxStates: 4000 });
    if (!r.node) missing.push(g);
  }
  line += missing.length ? `; HARD glints ${missing.map(g => `(${L.glints[g].x / 40 - 1 - 0.5},${L.glints[g].y / 40 - 1 - 0.5})`).join(' ')}` : '; all glints forgiving';
  line += `  [${((Date.now() - t0) / 1000).toFixed(0)}s]`;
  if (win.node && process.env.SHOW) line += '\n  ' + robustRoute(win.node).map(a => `w${a.wait.toFixed(2)} a${Math.round(a.angle * 180 / Math.PI)} p${a.power} r${a.rob.toFixed(2)}`).join(' | ');
  console.log(line);
  saved[n] = win.node ? win.node.d : null;
  fs.writeFileSync(FILE, JSON.stringify(saved, null, 1) + '\n');
}
