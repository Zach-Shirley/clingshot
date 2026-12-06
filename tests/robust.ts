// "Human" solver: a breadth-first search like tests/solver.ts, but a launch only counts when a
// person could repeat it. Every launch is retried with sloppy inputs (aim off by a few degrees,
// power off a little, released a bit early or late on moving levels), and most of those retries
// must land safely in the same place. A level with no such route needs pixel-perfect play.
import { cloneSim, launch, newSim, parseLevel, settle, step, DT, TILE, type Level, type LevelDef, type Sim } from '../src/engine';
import type { Action } from './solver';

export const SLOP = { angle: 5 * Math.PI / 180, power: 0.08, wait: 0.15 };
const POWERS = [0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1];

function run(base: Sim, w: number, a: number, p: number) {
  const s = cloneSim(base);
  for (let t = 0; t < w - 1e-9; t += DT) step(s);
  if (s.mode !== 'stuck' && s.mode !== 'slide') return null;
  if (!launch(s, a, Math.max(0.18, Math.min(1, p)))) return null;
  settle(s, 4);
  return s;
}

/** Share of sloppy retries of (w, a, p) from `from` that end safely near where `target` ended. */
export function robustness(L: Level, from: Sim, w: number, a: number, p: number, target: Sim) {
  const tries: [number, number, number][] = [
    [w, a - SLOP.angle, p], [w, a + SLOP.angle, p], [w, a, p - SLOP.power], [w, a, p + SLOP.power],
    [w, a - SLOP.angle, p - SLOP.power], [w, a + SLOP.angle, p + SLOP.power],
  ];
  if (L.dynamic) tries.push([w + SLOP.wait, a, p], [Math.max(0, w - SLOP.wait), a, p]);
  let ok = 0;
  for (const [tw, ta, tp] of tries) {
    const s = run(from, tw, ta, tp);
    if (!s || s.mode === 'dead' || s.mode === 'air') continue;
    if (target.mode === 'won') { if (s.mode === 'won') ok++; continue; }
    if (s.mode === 'won') { ok++; continue; }
    const near = Math.hypot(s.x - target.x, s.y - target.y) < 2.5 * TILE || (target.mover >= 0 && s.mover === target.mover);
    if (near) ok++;
  }
  return ok / tries.length;
}

interface Node { s: Sim; d: number; parent: Node | null; act: Action | null; rob: number }

export function robustBfs(def: LevelDef, goal: (s: Sim) => boolean = s => s.mode === 'won',
  o: { maxJumps?: number; maxStates?: number; need?: number; start?: Sim } = {}) {
  const L = parseLevel(def);
  const need = o.need ?? 0.75, maxJumps = o.maxJumps ?? 14, maxStates = o.maxStates ?? Number(process.env.RMAXS || 6000);
  const aStep = 5 * Math.PI / 180;
  const waits = L.dynamic ? Array.from({ length: Math.ceil(Math.min(L.cycle, 3.2) / 0.25) }, (_, i) => i * 0.25 + 0.15) : [0];
  const key = (s: Sim) => {
    const tk = L.dynamic && s.mover >= 0 ? Math.round((s.t % L.cycle) / 0.25) : 0;
    return `${s.mover}|${Math.round(s.x / 12)}|${Math.round(s.y / 12)}|${s.got}|${tk}`;
  };
  const start = o.start ?? newSim(L);
  const root: Node = { s: start, d: 0, parent: null, act: null, rob: 1 };
  const seen = new Set<string>([key(start)]);
  let frontier = [root], states = 1;
  for (let d = 0; d < maxJumps && frontier.length; d++) {
    const next: Node[] = [];
    for (const n of frontier) {
      for (const w of waits) {
        for (let a = 0; a < Math.PI * 2 - 1e-9; a += aStep) {
          for (const p of POWERS) {
            const s = run(n.s, w, a, p);
            if (!s || s.mode === 'dead' || s.mode === 'air') continue;
            const win = goal(s);
            const k = key(s);
            if (!win && (s.mode === 'won' || seen.has(k))) continue;
            const rob = robustness(L, n.s, w, a, p, s);
            if (rob < need) continue;
            const node: Node = { s, d: d + 1, parent: n, act: { wait: w, angle: a, power: p }, rob };
            if (win) return { node, states };
            seen.add(k); states++;
            next.push(node);
            if (states > maxStates) return { node: null, states, capped: true };
          }
        }
      }
    }
    frontier = next;
  }
  return { node: null, states };
}

export function robustRoute(nd: Node | null) {
  const acts: (Action & { rob: number })[] = [];
  for (let x = nd; x && x.act; x = x.parent) acts.unshift({ ...x.act, rob: x.rob });
  return acts;
}
