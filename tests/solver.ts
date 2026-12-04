// Breadth-first search over launches, using the real game simulation.
// - minWin: the fewest launches the search needs to reach the gate (used to set par).
// - path: a full route that collects every glint and reaches the gate, built as a chain of
//   short searches (glint, glint, glint, gate) over each glint order, keeping the shortest.
import { cloneSim, launch, newSim, parseLevel, settle, step, DT, type Level, type LevelDef, type Sim } from '../src/engine';

export interface Action { wait: number; angle: number; power: number }
export interface SolveResult {
  minWin: number | null;
  minAll: number | null;
  winTime: number | null;
  path: Action[] | null;
  states: number;
}

interface Node { s: Sim; d: number; parent: Node | null; act: Action | null }
const POWERS = [0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1];

export function bfs(L: Level, start: Sim, goal: (s: Sim) => boolean, opts: { maxJumps: number; maxStates: number; aStep: number }) {
  const ws = Number(process.env.WSTEP || 0.25);
  const waits = L.dynamic ? Array.from({ length: Math.ceil(Math.min(L.cycle, 3.2) / ws) }, (_, i) => i * ws) : [0];
  const key = (s: Sim) => {
    // KEYTIME=mover: only tell states apart by time while riding a platform (waits cover timing otherwise).
    const useT = L.dynamic && (process.env.KEYTIME !== 'mover' || s.mover >= 0);
    const tk = useT ? Math.round((s.t % L.cycle) / 0.25) : 0;
    return `${s.mover}|${Math.round(s.x / 12)}|${Math.round(s.y / 12)}|${s.got}|${tk}`;
  };
  const root: Node = { s: start, d: 0, parent: null, act: null };
  const seen = new Set<string>([key(start)]);
  let frontier = [root], states = 1;
  for (let d = 0; d < opts.maxJumps && frontier.length; d++) {
    const next: Node[] = [];
    for (const n of frontier) {
      for (const w of waits) {
        const base = cloneSim(n.s);
        for (let t = 0; t < w - 1e-9; t += DT) step(base);
        if (base.mode !== 'stuck' && base.mode !== 'slide') continue;
        for (let a = 0; a < Math.PI * 2 - 1e-9; a += opts.aStep) {
          for (const p of POWERS) {
            const s = cloneSim(base);
            if (!launch(s, a, p)) continue;
            settle(s, 4);
            if (s.mode === 'dead' || s.mode === 'air') continue;
            const node: Node = { s, d: d + 1, parent: n, act: { wait: w, angle: a, power: p } };
            if (goal(s)) return { node, states };
            if (s.mode === 'won') continue;
            const k = key(s);
            if (seen.has(k)) continue;
            seen.add(k); states++;
            next.push(node);
            if (states > opts.maxStates) return { node: null, states };
          }
        }
      }
    }
    frontier = next;
  }
  return { node: null, states };
}

export function route(nd: Node | null) {
  const acts: Action[] = [];
  for (let x = nd; x && x.act; x = x.parent) acts.unshift(x.act);
  return acts;
}

function perms(n: number): number[][] {
  if (n <= 1) return [[...Array(n).keys()]];
  const out: number[][] = [];
  const rec = (pre: number[], rest: number[]) => {
    if (!rest.length) { out.push(pre); return; }
    rest.forEach((v, i) => rec([...pre, v], rest.filter((_, j) => j !== i)));
  };
  rec([], [...Array(n).keys()]);
  return out;
}

export function solve(def: LevelDef, o: { maxJumps?: number; maxStates?: number; angleStep?: number } = {}): SolveResult {
  const L = parseLevel(def);
  const all = (1 << L.glints.length) - 1;
  const opts = { maxJumps: o.maxJumps ?? 14, maxStates: o.maxStates ?? Number(process.env.MAXS || 8000), aStep: (o.angleStep ?? Number(process.env.ASTEP || 5)) * Math.PI / 180 };
  const s0 = newSim(L);
  let states = 0;
  const w = bfs(L, s0, s => s.mode === 'won', opts);
  states += w.states;
  const minWin = w.node ? w.node.d : null;
  const winTime = w.node ? w.node.s.t : null;

  // Greedy first: from wherever Kibo is, take the nearest (fewest-launch) new glint, then the gate.
  let best: Action[] | null = null;
  {
    let cur = s0, acts: Action[] = [], ok = true;
    while (ok && cur.got !== all) {
      const have = cur.got;
      const r = bfs(L, cur, s => (s.got & ~have) !== 0 && (s.mode !== 'won' || s.got === all), opts);
      states += r.states;
      if (!r.node) ok = false; else { acts = acts.concat(route(r.node)); cur = r.node.s; }
    }
    if (ok && cur.mode !== 'won') {
      const r = bfs(L, cur, s => s.mode === 'won' && s.got === all, opts);
      states += r.states;
      if (r.node) acts = acts.concat(route(r.node)); else ok = false;
    }
    if (ok) best = acts;
  }
  // Fallback: try every glint order.
  for (const order of best ? [] : perms(L.glints.length)) {
    let cur = s0, acts: Action[] = [], ok = true;
    for (const gi of order) {
      if (cur.got & (1 << gi)) continue;
      const r = bfs(L, cur, s => (s.got & (1 << gi)) !== 0 && (s.mode !== 'won' || s.got === all), opts);
      states += r.states;
      if (!r.node) { ok = false; break; }
      acts = acts.concat(route(r.node)); cur = r.node.s;
      if (best && acts.length >= best.length) { ok = false; break; }
    }
    if (ok && cur.mode !== 'won') {
      const r = bfs(L, cur, s => s.mode === 'won' && s.got === all, opts);
      states += r.states;
      if (r.node) acts = acts.concat(route(r.node)); else ok = false;
    }
    if (ok && (!best || acts.length < best.length)) best = acts;
  }
  return { minWin, minAll: best ? best.length : null, winTime, path: best, states };
}

/** Replays a route through a fresh simulation, as the game would. */
export function replay(def: LevelDef, path: Action[]) {
  const s = newSim(parseLevel(def));
  for (const a of path) {
    for (let t = 0; t < a.wait - 1e-9; t += DT) step(s);
    launch(s, a.angle, a.power);
    settle(s, 4);
    if (s.mode === 'dead' || s.mode === 'won') break;
  }
  return s;
}
