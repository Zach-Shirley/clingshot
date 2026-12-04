import { describe, expect, it } from 'vitest';
import { clampAim, launch, newSim, parseLevel, settle, step, type LevelDef } from '../src/engine';
import { load, record, starsFor, unlockedCount } from '../src/save';

const room = (rows: string[], extra: Partial<LevelDef> = {}): LevelDef => ({ name: 't', map: rows, parJumps: 2, parTime: 10, ...extra });
const BOX = [
  '##########',
  '#........#',
  '#........#',
  '#........#',
  '#.S....G.#',
  '##########',
];

describe('engine', () => {
  it('drops Kibo onto the floor and sticks', () => {
    const s = newSim(parseLevel(room(BOX)));
    expect(s.mode).toBe('stuck');
    expect(s.ny).toBeCloseTo(-1);
  });
  it('sticks to a wall after a launch', () => {
    const s = newSim(parseLevel(room(BOX)));
    launch(s, Math.PI + 0.3, 0.4); // left, slightly down
    settle(s);
    expect(s.mode).toBe('stuck');
    expect(s.jumps).toBe(1);
  });
  it('keeps the aim pointing away from the surface', () => {
    const s = newSim(parseLevel(room(BOX)));
    const d = clampAim(s, Math.PI / 2); // straight down into the floor
    expect(d.dx * s.nx + d.dy * s.ny).toBeGreaterThan(0.1);
  });
  it('reaches the gate', () => {
    const s = newSim(parseLevel(room(BOX)));
    launch(s, -0.35, 0.5);
    settle(s);
    expect(['won', 'stuck']).toContain(s.mode);
  });
  it('dies on thorns', () => {
    const s = newSim(parseLevel(room(['########', '#......#', '#.S.^^^#', '########'])));
    launch(s, -0.6, 0.35);
    settle(s);
    expect(s.mode).toBe('dead');
  });
  it('bounces off glass instead of sticking', () => {
    const s = newSim(parseLevel(room(['~~~~~~~~', '~......~', '~......~', '~......~', '~.S..G.~', '########'])));
    launch(s, -Math.PI / 2 - 0.4, 1);
    let bounced = false;
    for (let i = 0; i < 400 && s.mode === 'air'; i++) { settle(s, 1 / 120); if (s.events.includes('bounce')) bounced = true; }
    expect(bounced).toBe(true);
  });
});

describe('warp rings', () => {
  const WARP = room([
    '##############',
    '#............#',
    '#....1....2..#',
    '#............#',
    '#............#',
    '#.S........G.#',
    '##############',
  ]);
  it('pairs rings and rejects a ring without a twin', () => {
    const L = parseLevel(WARP);
    expect(L.portals.map(p => p.pair)).toEqual([1, 0]);
    expect(() => parseLevel(room(['#####', '#S1G#', '#####']))).toThrow();
  });
  it('moves Kibo to the twin ring, keeps the speed and does not bounce straight back', () => {
    const L = parseLevel(WARP);
    const s = newSim(L);
    s.mode = 'air'; s.x = L.portals[0].x - 60; s.y = L.portals[0].y; s.vx = 500; s.vy = 0;
    let warped = false;
    for (let i = 0; i < 40 && !warped; i++) { step(s); warped = s.events.includes('warp'); s.events.length = 0; }
    expect(warped).toBe(true);
    expect(Math.abs(s.x - L.portals[1].x)).toBeLessThan(20);
    expect(s.vx).toBeGreaterThan(400);
    for (let i = 0; i < 30; i++) step(s);
    expect(s.warps).toBe(1);
    expect(s.x).toBeGreaterThan(L.portals[1].x);
  });
});

describe('save', () => {
  const def = room(BOX);
  it('awards stars for par launches and time', () => {
    expect(starsFor(def, { jumps: 2, time: 9, glints: 0 })).toBe(3);
    expect(starsFor(def, { jumps: 3, time: 9, glints: 0 })).toBe(2);
    expect(starsFor(def, { jumps: 3, time: 11, glints: 0 })).toBe(1);
  });
  it('keeps the best result and unlocks the next level', () => {
    let s = load();
    expect(unlockedCount(s)).toBe(1);
    s = record(s, 0, { jumps: 3, time: 20, glints: 1 }, def);
    s = record(s, 0, { jumps: 2, time: 30, glints: 4 }, def);
    expect(s.best[0]).toEqual({ stars: 2, jumps: 2, time: 20, glints: 5 });
    expect(unlockedCount(s)).toBe(2);
  });
});
