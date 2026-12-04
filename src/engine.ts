// Sticky Jump Ninja simulation. Pure and deterministic: no DOM, no randomness. The game and the
// level solver (tests/solver.ts) run exactly this code with the same fixed time step.

export const TILE = 40;
export const R = 14; // Kibo's radius
export const GRAV = 1500;
export const VMAX = 1080;
export const MIN_POWER = 0.18;
export const DT = 1 / 120;
const RESTITUTION = 0.38;
const MIN_NORMAL_DOT = 0.15;

export const enum K { Empty = 0, Stick = 1, Slick = 2 }
export type SpikeDir = 'up' | 'down' | 'left' | 'right';

export interface MoverDef {
  x: number; y: number; w: number; h: number; // tiles
  dx: number; dy: number; // travel, tiles
  period: number; phase?: number; slick?: boolean;
}
export interface EnemyDef {
  x: number; y: number; // centre, tiles
  dx?: number; dy?: number; // patrol travel, tiles
  orbit?: number; // orbit radius, tiles (instead of a patrol)
  period: number; phase?: number;
}
export interface LevelDef {
  name: string;
  hint?: string;
  map: string[];
  movers?: MoverDef[];
  enemies?: EnemyDef[];
  parJumps: number;
  parTime: number; // seconds
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Spike extends Rect { tx: number; ty: number; dir: SpikeDir }
export interface Mover { bx: number; by: number; w: number; h: number; dx: number; dy: number; period: number; phase: number; slick: boolean }
export interface Enemy { bx: number; by: number; dx: number; dy: number; orbit: number; period: number; phase: number }

export interface Portal { x: number; y: number; pair: number }
export const PORTAL_R = 18;

export interface Level {
  def: LevelDef;
  cols: number; rows: number; W: number; H: number;
  grid: Uint8Array;
  spikes: Spike[];
  spikeAt: Map<number, Spike>;
  start: { x: number; y: number };
  goal: { x: number; y: number };
  glints: { x: number; y: number }[];
  portals: Portal[]; // warp rings: 1↔2, 3↔4
  movers: Mover[];
  enemies: Enemy[];
  dynamic: boolean;
  cycle: number; // longest period, for the solver
}

export function parseLevel(def: LevelDef): Level {
  const rows = def.map.length;
  const cols = Math.max(...def.map.map(r => r.length));
  const grid = new Uint8Array(cols * rows);
  const spikes: Spike[] = [];
  const spikeAt = new Map<number, Spike>();
  const glints: { x: number; y: number }[] = [];
  const portalsRaw: { x: number; y: number; id: number }[] = [];
  let start = { x: TILE, y: TILE }, goal = { x: 2 * TILE, y: TILE };
  const dirs: Record<string, SpikeDir> = { '^': 'up', v: 'down', '<': 'left', '>': 'right' };
  for (let ty = 0; ty < rows; ty++) {
    const line = def.map[ty];
    for (let tx = 0; tx < cols; tx++) {
      const ch = line[tx] ?? '.';
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      if (ch === '#') grid[ty * cols + tx] = K.Stick;
      else if (ch === '~') grid[ty * cols + tx] = K.Slick;
      else if (ch === 'S') start = { x: cx, y: cy };
      else if (ch === 'G') goal = { x: cx, y: cy };
      else if (ch === '*') glints.push({ x: cx, y: cy });
      else if (ch >= '1' && ch <= '4') portalsRaw.push({ x: cx, y: cy, id: Number(ch) - 1 });
      else if (dirs[ch]) {
        const dir = dirs[ch], x = tx * TILE, y = ty * TILE, m = 7, d = 16;
        // Hitbox: the half of the tile the blades stand in, a little forgiving.
        const box: Rect = dir === 'up' ? { x: x + m, y: y + TILE - d, w: TILE - 2 * m, h: d }
          : dir === 'down' ? { x: x + m, y, w: TILE - 2 * m, h: d }
          : dir === 'left' ? { x: x + TILE - d, y: y + m, w: d, h: TILE - 2 * m }
          : { x, y: y + m, w: d, h: TILE - 2 * m };
        const s: Spike = { ...box, tx, ty, dir };
        spikes.push(s); spikeAt.set(ty * cols + tx, s);
      }
    }
  }
  portalsRaw.sort((a, b) => a.id - b.id);
  const portals: Portal[] = portalsRaw.map(p => ({ x: p.x, y: p.y, pair: portalsRaw.findIndex(q => q.id === (p.id ^ 1)) }));
  if (portals.some(p => p.pair < 0)) throw new Error(`${def.name}: warp ring without a partner`);
  const movers: Mover[] = (def.movers ?? []).map(m => ({
    bx: m.x * TILE, by: m.y * TILE, w: m.w * TILE, h: m.h * TILE, dx: m.dx * TILE, dy: m.dy * TILE,
    period: m.period, phase: m.phase ?? 0, slick: !!m.slick,
  }));
  const enemies: Enemy[] = (def.enemies ?? []).map(e => ({
    bx: e.x * TILE, by: e.y * TILE, dx: (e.dx ?? 0) * TILE, dy: (e.dy ?? 0) * TILE, orbit: (e.orbit ?? 0) * TILE,
    period: e.period, phase: e.phase ?? 0,
  }));
  const periods = [...movers.map(m => m.period), ...enemies.map(e => e.period)];
  return {
    def, cols, rows, W: cols * TILE, H: rows * TILE, grid, spikes, spikeAt, start, goal, glints, movers, enemies, portals,
    dynamic: periods.length > 0, cycle: periods.length ? Math.max(...periods) : 0,
  };
}

const ease = (t: number, period: number, phase: number) => (1 - Math.cos(2 * Math.PI * (t / period + phase))) / 2;
export function moverPos(m: Mover, t: number) {
  const f = ease(t, m.period, m.phase);
  return { x: m.bx + m.dx * f, y: m.by + m.dy * f };
}
export const ENEMY_R = 15;
export function enemyPos(e: Enemy, t: number) {
  if (e.orbit) {
    const a = 2 * Math.PI * (t / e.period + e.phase);
    return { x: e.bx + Math.cos(a) * e.orbit, y: e.by + Math.sin(a) * e.orbit };
  }
  const f = ease(t, e.period, e.phase);
  return { x: e.bx + e.dx * f, y: e.by + e.dy * f };
}

export type Mode = 'air' | 'slide' | 'stuck' | 'dead' | 'won';
export type SimEvent = 'stick' | 'bounce' | 'glint' | 'die' | 'win' | 'land-slick' | 'warp';

export interface Sim {
  L: Level;
  t: number;
  x: number; y: number; vx: number; vy: number;
  mode: Mode;
  nx: number; ny: number; // surface normal while stuck/sliding
  mover: number; ox: number; oy: number; // stuck to mover: index and offset
  slick: boolean; // resting on a slick surface
  got: number; // collected glints bitmask
  warpLock: number; // exit ring Kibo must leave before rings work again (-1 none)
  warps: number; // warps this flight (caps endless loops)
  jumps: number;
  airTime: number;
  events: SimEvent[];
  deathCause: string;
}

export function newSim(L: Level): Sim {
  const s: Sim = {
    L, t: 0, x: L.start.x, y: L.start.y, vx: 0, vy: 0, mode: 'air', nx: 0, ny: -1, mover: -1, ox: 0, oy: 0,
    slick: false, got: 0, warpLock: -1, warps: 0, jumps: 0, airTime: 0, events: [], deathCause: '',
  };
  // Drop onto the start surface.
  for (let i = 0; i < 240 && s.mode === 'air'; i++) step(s);
  s.events.length = 0;
  return s;
}

export function cloneSim(s: Sim): Sim {
  return { ...s, events: [] };
}

export function canLaunch(s: Sim) { return s.mode === 'stuck' || s.mode === 'slide'; }

/** Aim direction after keeping it pointed away from the surface Kibo is stuck to. */
export function clampAim(s: Sim, angle: number) {
  let dx = Math.cos(angle), dy = Math.sin(angle);
  if (s.mode === 'stuck' || s.mode === 'slide') {
    const d = dx * s.nx + dy * s.ny;
    if (d < MIN_NORMAL_DOT) {
      // Slide the direction along the surface until it leaves at the minimum angle.
      let tx = dx - d * s.nx, ty = dy - d * s.ny;
      const tl = Math.hypot(tx, ty);
      if (tl < 1e-6) { tx = -s.ny; ty = s.nx; } else { tx /= tl; ty /= tl; }
      const k = Math.sqrt(1 - MIN_NORMAL_DOT * MIN_NORMAL_DOT);
      dx = tx * k + s.nx * MIN_NORMAL_DOT; dy = ty * k + s.ny * MIN_NORMAL_DOT;
    }
  }
  return { dx, dy };
}

export function launch(s: Sim, angle: number, power: number) {
  if (!canLaunch(s)) return false;
  const p = Math.min(1, Math.max(MIN_POWER, power));
  const { dx, dy } = clampAim(s, angle);
  s.x += s.nx * 1.5; s.y += s.ny * 1.5;
  s.vx = dx * p * VMAX; s.vy = dy * p * VMAX;
  s.mode = 'air'; s.mover = -1; s.slick = false; s.airTime = 0; s.warps = 0;
  s.jumps++;
  return true;
}

function closest(r: Rect, x: number, y: number) {
  return { px: Math.max(r.x, Math.min(x, r.x + r.w)), py: Math.max(r.y, Math.min(y, r.y + r.h)) };
}
function circleRect(r: Rect, x: number, y: number, rad: number) {
  const { px, py } = closest(r, x, y);
  const dx = x - px, dy = y - py;
  return dx * dx + dy * dy < rad * rad;
}

interface Contact { pen: number; nx: number; ny: number; sticky: boolean; mover: number }
const tileRect: Rect = { x: 0, y: 0, w: TILE, h: TILE };

function findContact(s: Sim, rad = R): Contact | null {
  const L = s.L;
  let best: Contact | null = null;
  const consider = (r: Rect, sticky: boolean, mover: number) => {
    const { px, py } = closest(r, s.x, s.y);
    let dx = s.x - px, dy = s.y - py;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rad * rad) return;
    let d = Math.sqrt(d2), pen: number;
    if (d < 1e-6) {
      // Centre inside the rect: push out along the shallowest side.
      const l = s.x - r.x, ri = r.x + r.w - s.x, t = s.y - r.y, b = r.y + r.h - s.y;
      const m = Math.min(l, ri, t, b);
      dx = m === l ? -1 : m === ri ? 1 : 0; dy = m === t ? -1 : m === b ? 1 : 0;
      if (dx && dy) dy = 0;
      d = 1; pen = rad + m;
    } else pen = rad - d;
    const c: Contact = { pen, nx: dx / d, ny: dy / d, sticky, mover };
    // Sticky contact wins over slick so seams between the two feel sticky.
    if (!best || (sticky && !best.sticky) || (sticky === best.sticky && pen > best.pen)) best = c;
  };
  const x0 = Math.floor((s.x - rad) / TILE), x1 = Math.floor((s.x + rad) / TILE);
  const y0 = Math.floor((s.y - rad) / TILE), y1 = Math.floor((s.y + rad) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    if (ty < 0 || ty >= L.rows) continue;
    for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || tx >= L.cols) continue;
      const k = L.grid[ty * L.cols + tx];
      if (!k) continue;
      tileRect.x = tx * TILE; tileRect.y = ty * TILE;
      consider(tileRect, k === K.Stick, -1);
    }
  }
  for (let i = 0; i < L.movers.length; i++) {
    const m = L.movers[i], p = moverPos(m, s.t);
    consider({ x: p.x, y: p.y, w: m.w, h: m.h }, !m.slick, i);
  }
  return best;
}

function hazards(s: Sim): boolean {
  const L = s.L;
  // Spikes
  const x0 = Math.floor((s.x - R) / TILE), x1 = Math.floor((s.x + R) / TILE);
  const y0 = Math.floor((s.y - R) / TILE), y1 = Math.floor((s.y + R) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) continue;
    const sp = L.spikeAt.get(ty * L.cols + tx);
    if (sp && circleRect(sp, s.x, s.y, R - 2)) { die(s, 'spikes'); return true; }
  }
  for (const e of L.enemies) {
    const p = enemyPos(e, s.t);
    const rr = ENEMY_R + R - 4;
    if ((p.x - s.x) ** 2 + (p.y - s.y) ** 2 < rr * rr) { die(s, 'shade'); return true; }
  }
  // Warp rings: touch one and pop out of its partner with the same velocity.
  if (s.mode !== 'stuck') {
    if (s.warpLock >= 0) {
      const p = L.portals[s.warpLock];
      if ((p.x - s.x) ** 2 + (p.y - s.y) ** 2 > (PORTAL_R + R + 2) ** 2) s.warpLock = -1;
    }
    for (let i = 0; i < L.portals.length; i++) {
      if (i === s.warpLock) continue;
      const p = L.portals[i];
      if ((p.x - s.x) ** 2 + (p.y - s.y) ** 2 < (PORTAL_R + R - 6) ** 2 && s.warps < 12) {
        const q = L.portals[p.pair];
        s.x = q.x; s.y = q.y; s.warpLock = p.pair; s.warps++;
        if (s.mode === 'slide') { s.mode = 'air'; s.mover = -1; }
        s.events.push('warp');
        break;
      }
    }
  }
  for (let i = 0; i < L.glints.length; i++) {
    if (s.got & (1 << i)) continue;
    const g = L.glints[i];
    if ((g.x - s.x) ** 2 + (g.y - s.y) ** 2 < (R + 13) ** 2) { s.got |= 1 << i; s.events.push('glint'); }
  }
  if ((L.goal.x - s.x) ** 2 + (L.goal.y - s.y) ** 2 < (R + 16) ** 2) {
    s.mode = 'won'; s.vx = s.vy = 0; s.events.push('win'); return true;
  }
  if (s.y > L.H + 160 || s.y < -600 || s.x < -240 || s.x > L.W + 240) { die(s, 'fall'); return true; }
  return false;
}

function die(s: Sim, cause: string) {
  s.mode = 'dead'; s.deathCause = cause; s.vx = s.vy = 0; s.events.push('die');
}

function stickTo(s: Sim, c: Contact) {
  s.x += c.nx * c.pen; s.y += c.ny * c.pen;
  s.vx = s.vy = 0; s.mode = 'stuck'; s.nx = c.nx; s.ny = c.ny; s.slick = false;
  s.mover = c.mover;
  if (c.mover >= 0) { const p = moverPos(s.L.movers[c.mover], s.t); s.ox = s.x - p.x; s.oy = s.y - p.y; }
  s.events.push('stick');
}

/** Advance one fixed step (DT). */
export function step(s: Sim) {
  if (s.mode === 'dead' || s.mode === 'won') return;
  s.t += DT;
  const L = s.L;

  if (s.mode === 'stuck') {
    if (s.mover >= 0) {
      const p = moverPos(L.movers[s.mover], s.t);
      s.x = p.x + s.ox; s.y = p.y + s.oy;
    }
    hazards(s);
    return;
  }

  if (s.mode === 'slide') {
    // Gliding along a slick floor: no gravity while supported, slow friction.
    if (s.mover >= 0) {
      const m = L.movers[s.mover], p0 = moverPos(m, s.t - DT), p1 = moverPos(m, s.t);
      s.x += p1.x - p0.x; s.y += p1.y - p0.y;
    }
    const f = Math.max(0, 1 - 0.9 * DT);
    s.vx *= f;
    s.x += s.vx * DT;
    if (Math.abs(s.vx) < 12) s.vx = 0;
    const c = findContact(s, R + 0.5);
    if (c && c.sticky) { stickTo(s, c); hazards(s); return; }
    if (c && c.ny < -0.7) {
      s.y += c.ny * (c.pen - 0.5); s.x += c.nx * (c.pen - 0.5);
      s.mover = c.mover;
    } else if (c && c.nx * s.vx >= 0) {
      // Rolling over the edge of the glass: drop off it.
      s.mode = 'air'; s.mover = -1; s.vy = 0;
    } else if (c) {
      // Hit a slick wall while gliding: bounce back.
      s.x += c.nx * c.pen; s.vx = -s.vx * RESTITUTION;
    } else {
      s.mode = 'air'; s.mover = -1;
    }
    hazards(s);
    return;
  }

  // Air
  s.airTime += DT;
  s.vy += GRAV * DT;
  const speed = Math.hypot(s.vx, s.vy);
  const n = Math.max(1, Math.ceil((speed * DT) / 5));
  const h = DT / n;
  for (let i = 0; i < n; i++) {
    s.x += s.vx * h; s.y += s.vy * h;
    const c = findContact(s);
    if (c) {
      if (c.sticky) { stickTo(s, c); hazards(s); return; }
      s.x += c.nx * c.pen; s.y += c.ny * c.pen;
      let mvx = 0, mvy = 0;
      if (c.mover >= 0) {
        const m = L.movers[c.mover], p0 = moverPos(m, s.t - DT), p1 = moverPos(m, s.t);
        mvx = (p1.x - p0.x) / DT; mvy = (p1.y - p0.y) / DT;
      }
      const rvx = s.vx - mvx, rvy = s.vy - mvy;
      const vn = rvx * c.nx + rvy * c.ny;
      if (vn < 0) {
        if (c.ny < -0.7 && -vn < 170) {
          // Settle onto a slick floor and glide.
          s.vx = rvx - vn * c.nx + mvx; s.vy = 0;
          s.mode = 'slide'; s.nx = 0; s.ny = -1; s.slick = true; s.mover = c.mover;
          s.events.push('land-slick');
          hazards(s);
          return;
        }
        s.vx = rvx - (1 + RESTITUTION) * vn * c.nx + mvx;
        s.vy = rvy - (1 + RESTITUTION) * vn * c.ny + mvy;
        if (-vn > 90) s.events.push('bounce');
      }
    }
    if (hazards(s)) return;
  }
}

/** Step until Kibo lands, dies or wins (or maxT passes). */
export function settle(s: Sim, maxT = 5) {
  const end = s.t + maxT;
  while ((s.mode === 'air' || (s.mode === 'slide' && s.vx !== 0)) && s.t < end) step(s);
  return s;
}

/** Points along the aim preview: until the first contact, at most maxT seconds. */
export function previewPath(s: Sim, angle: number, power: number, maxT = 0.85): { x: number; y: number }[] {
  const c = cloneSim(s);
  if (!launch(c, angle, power)) return [];
  const pts: { x: number; y: number }[] = [];
  let k = 0;
  while (c.mode === 'air' && c.airTime < maxT) {
    step(c);
    if (++k % 4 === 0) pts.push({ x: c.x, y: c.y });
    if (c.events.includes('bounce')) break;
    if (c.events.includes('warp')) break; // the last dot shows where Kibo pops out
  }
  pts.push({ x: c.x, y: c.y });
  return pts;
}
