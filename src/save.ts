// Progress saved in localStorage. Stars: 1 for clearing, +1 at or under par launches, +1 at or under par time.
import type { LevelDef } from './engine';

export interface Best { stars: number; jumps: number; time: number; glints: number }
export interface Save { v: 1; best: Record<number, Best> }
export interface Result { jumps: number; time: number; glints: number }

const KEY = 'clingshot:v1';
const store = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function load(): Save {
  try {
    const raw = store()?.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); if (s && s.v === 1 && typeof s.best === 'object') return s; }
  } catch { /* fall through */ }
  return { v: 1, best: {} };
}
export function persist(s: Save) { try { store()?.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ } }

export function starsFor(def: LevelDef, r: Result) {
  return 1 + (r.jumps <= def.parJumps ? 1 : 0) + (r.time <= def.parTime ? 1 : 0);
}

export function record(s: Save, idx: number, r: Result, def?: LevelDef): Save {
  const stars = def ? starsFor(def, r) : starsForIdx(idx, r);
  const prev = s.best[idx];
  const best: Best = prev
    ? { stars: Math.max(prev.stars, stars), jumps: Math.min(prev.jumps, r.jumps), time: Math.min(prev.time, r.time), glints: prev.glints | r.glints }
    : { stars, jumps: r.jumps, time: r.time, glints: r.glints };
  const next: Save = { v: 1, best: { ...s.best, [idx]: best } };
  persist(next);
  return next;
}

let defsRef: LevelDef[] = [];
export function useLevels(defs: LevelDef[]) { defsRef = defs; }
function starsForIdx(idx: number, r: Result) { const d = defsRef[idx]; return d ? starsFor(d, r) : 1; }

/** Levels you may play: every cleared level plus the next one. */
export function unlockedCount(s: Save) {
  let n = 1;
  while (s.best[n - 1]) n++;
  return n;
}
export const totalStars = (s: Save) => Object.values(s.best).reduce((a, b) => a + b.stars, 0);
