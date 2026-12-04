// Every level is well-formed, and its saved solver route (tests/routes, made by `npm run solve`)
// replays through the real simulation to the gate with every glint collected.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { newSim, parseLevel } from '../src/engine';
import { replay, type Action } from './solver';

describe('levels', () => {
  it('has 30 levels in two worlds', () => expect(LEVELS.length).toBe(30));
  LEVELS.forEach((def, i) => {
    const n = i + 1;
    describe(`L${n} ${def.name}`, () => {
      it('is well-formed', () => {
        const w = def.map[0].length;
        for (const row of def.map) expect(row.length).toBe(w);
        const all = def.map.join('');
        expect(all.split('S').length - 1).toBe(1);
        expect(all.split('G').length - 1).toBe(1);
        expect(all.split('*').length - 1).toBe(3);
        expect(def.parJumps).toBeGreaterThan(0);
        expect(def.parTime).toBeGreaterThan(0);
      });
      it('starts Kibo safely on a surface', () => {
        const s = newSim(parseLevel(def));
        expect(['stuck', 'slide']).toContain(s.mode);
      });
      it('is beatable with every glint (saved route replays)', () => {
        const file = `tests/routes/L${String(n).padStart(2, '0')}.json`;
        expect(fs.existsSync(file), `${file} missing: run npm run solve -- ${n}`).toBe(true);
        const { path, minWin } = JSON.parse(fs.readFileSync(file, 'utf8')) as { path: Action[]; minWin: number };
        const s = replay(def, path);
        expect(s.mode).toBe('won');
        expect(s.got).toBe((1 << parseLevel(def).glints.length) - 1);
        // par is reachable: the solver reached the gate in no more launches than par
        expect(minWin ?? path.length).toBeLessThanOrEqual(def.parJumps);
      });
    });
  });
});
