// Canvas renderer in an original ukiyo-e / ink-wash style: washi skies, sumi mountains, ink-stone blocks,
// ice, iron spikes, lacquered platforms, a torii gate, coin glints, brush-circle warp rings, ink spirits and Kibo.
import { K, R, TILE, ENEMY_R, enemyPos, moverPos, type Level, type Sim } from './engine';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; grav: number; glow?: boolean; petal?: boolean; rot?: number }
export interface Aim { pts: { x: number; y: number }[]; power: number; angle: number }

const PRE = 1.5; // static level pre-render resolution (pixels per world unit)

interface Theme {
  night: boolean;
  sky: [string, string, string];
  sun: string; sunGlow: string;
  hills: string[]; // far to near
  mist: string;
  room: string; // wash over the play area so the backdrop stays soft behind the level
  stone: [string, string]; outline: string; hi: string;
  ice: [string, string]; iceLine: string;
  aim: string; // rgb triple for the aim dots
  fleck: string; // dust when Kibo sticks
  trail: string;
  vignette: string;
  grain: number;
}
const THEMES: Theme[] = [
  { // World 1: the Ember Spire at dusk, on warm washi paper
    night: false,
    sky: ['#f7ecd4', '#f2d2a6', '#e9a77e'], sun: '#d9442c', sunGlow: 'rgba(240, 120, 70, 0.35)',
    hills: ['rgba(176, 140, 135, 0.55)', 'rgba(132, 104, 104, 0.75)', 'rgba(74, 58, 60, 0.92)'], mist: 'rgba(250, 236, 214, 0.75)',
    room: 'rgba(252, 244, 228, 0.42)', stone: ['#433631', '#261d1a'], outline: '#16100d', hi: 'rgba(255, 226, 186, 0.55)',
    ice: ['rgba(226, 244, 250, 0.85)', 'rgba(170, 214, 232, 0.7)'], iceLine: '#3f7894',
    aim: '52, 32, 28', fleck: '#3b2a24', trail: 'rgba(30, 20, 18, 0.55)', vignette: 'rgba(110, 60, 30, 0.38)', grain: 0.07,
  },
  { // World 2: the Rift, an indigo night with a gold-mended moon
    night: true,
    sky: ['#0e1830', '#1a2d50', '#2c4a70'], sun: '#f3ead0', sunGlow: 'rgba(240, 220, 160, 0.22)',
    hills: ['rgba(46, 72, 108, 0.7)', 'rgba(30, 50, 82, 0.88)', 'rgba(16, 28, 50, 0.96)'], mist: 'rgba(120, 150, 190, 0.28)',
    room: 'rgba(14, 22, 42, 0.38)', stone: ['#46516c', '#283044'], outline: '#070a12', hi: 'rgba(206, 226, 255, 0.65)',
    ice: ['rgba(170, 214, 240, 0.55)', 'rgba(90, 140, 200, 0.4)'], iceLine: '#a9dcf5',
    aim: '246, 236, 210', fleck: '#cfd8ea', trail: 'rgba(220, 230, 250, 0.35)', vignette: 'rgba(0, 4, 16, 0.6)', grain: 0.05,
  },
];
const VERMILION = '#c8372d';
const RING = [{ c: '40, 168, 146', hi: '150, 240, 220' }, { c: '146, 96, 206', hi: '214, 180, 255' }]; // jade, wisteria

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export class Renderer {
  readonly cv: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  W = 0; H = 0; dpr = 1;
  cam = { x: 0, y: 0, s: 1 };
  private L: Level | null = null;
  private levelCv: HTMLCanvasElement | null = null;
  private hills: HTMLCanvasElement[] = [];
  private hillCache: HTMLCanvasElement[][] = [];
  private extras: (HTMLCanvasElement | null)[] = [];
  private world = 0;
  private theme: Theme = THEMES[0];
  private vignette: HTMLCanvasElement | null = null;
  private grain: CanvasPattern | null = null;
  private parts: Particle[] = [];
  private motes: { x: number; y: number; z: number; s: number; p: number }[] = [];
  private birds: { x: number; y: number; s: number; p: number }[] = [];
  private scarf: { x: number; y: number }[] = [];
  private squash = 0; private squashNx = 0; private squashNy = -1;
  private crouch = 0;
  private shake = 0;
  private time = 0;
  private trail: { x: number; y: number }[][] = [];
  peek = false;
  flash = 0;
  drag: { sx: number; sy: number; x: number; y: number } | null = null;
  introT = 0;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext('2d')!;
    this.resize();
    const r = rng(7);
    for (let i = 0; i < 46; i++) this.motes.push({ x: r(), y: r(), z: 0.25 + r() * 0.75, s: 0.7 + r() * 1.3, p: r() * 6.28 });
    for (let i = 0; i < 5; i++) this.birds.push({ x: r(), y: 0.12 + r() * 0.2, s: 0.6 + r() * 0.6, p: r() * 6.28 });
    this.setWorld(0);
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
    this.cv.style.width = `${this.W}px`; this.cv.style.height = `${this.H}px`;
    this.vignette = null;
  }

  // ---------- level setup ----------
  setWorld(w: number) {
    const i = Math.min(w, THEMES.length - 1);
    if (this.world !== i) this.vignette = null;
    this.world = i;
    this.theme = THEMES[i];
    if (!this.hillCache[i]) {
      const T = this.theme;
      this.hillCache[i] = T.hills.map((col, k) => this.makeHills(31 + i * 50 + k * 7, k, col, T.mist));
      this.extras[i] = i === 1 ? this.makeWaves() : this.makeBranch();
    }
    this.hills = this.hillCache[i];
  }

  setLevel(L: Level, sim: Sim, intro = true) {
    this.L = L;
    this.levelCv = this.prerender(L);
    this.parts = [];
    this.scarf = Array.from({ length: 7 }, () => ({ x: sim.x, y: sim.y }));
    this.trail = L.enemies.map(() => []);
    this.crouch = 0;
    this.introT = intro ? 1.3 : 0;
    const v = this.viewScale(false);
    if (intro) this.cam = { x: L.W / 2, y: L.H / 2, s: this.fitScale() };
    else this.follow(sim, 1, v);
  }

  fitScale() {
    const L = this.L!;
    return Math.min(this.W / (L.W + 40), (this.H - 70) / (L.H + 40));
  }
  private viewScale(peek: boolean) {
    const fit = this.fitScale();
    if (peek) return fit;
    const m = Math.min(this.W, this.H);
    // phones: portrait shows ~860 units across (most of a level), landscape zooms in a little
    const minS = this.H > this.W ? this.W / 860 : m / (m < 600 ? 620 : 1000);
    return Math.min(Math.max(fit, minS), 2.2);
  }

  private follow(sim: Sim, k: number, s: number) {
    const L = this.L!;
    const vw = this.W / s, vh = (this.H - 60) / s;
    let tx = sim.x + sim.vx * 0.18, ty = sim.y + sim.vy * 0.12;
    tx = vw >= L.W ? L.W / 2 : Math.max(vw / 2 - 20, Math.min(L.W - vw / 2 + 20, tx));
    ty = vh >= L.H ? L.H / 2 : Math.max(vh / 2 - 20, Math.min(L.H - vh / 2 + 20, ty));
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
    this.cam.s += (s - this.cam.s) * k;
  }

  // ---------- backdrop art (pre-rendered once per world) ----------
  /** A sumi-e mountain range: a soft ridge, darker at the top and washing out into mist below. */
  private makeHills(seed: number, layer: number, color: string, mist: string) {
    const c = document.createElement('canvas'); c.width = 1800; c.height = 700;
    const g = c.getContext('2d')!; const r = rng(seed);
    const base = 700 * (0.42 + layer * 0.12), amp = 700 * (0.28 - layer * 0.05);
    const ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
    const ridge = (x: number) => {
      const u = x / 1800 * Math.PI * 2;
      // integer frequencies keep the ridge seamless when tiled
      const v = Math.sin(u * 2 + ph[0]) * 0.5 + Math.sin(u * 3 + ph[1]) * 0.3 + Math.sin(u * 7 + ph[2]) * 0.14 + Math.sin(u * 13 + ph[3]) * 0.06;
      // sharpen peaks into Japanese-print mountain shapes
      return base - amp * Math.sign(v) * Math.abs(v) ** 0.8;
    };
    g.beginPath(); g.moveTo(0, 700);
    for (let x = 0; x <= 1800; x += 6) g.lineTo(x, ridge(x));
    g.lineTo(1800, 700); g.closePath();
    const gr = g.createLinearGradient(0, base - amp, 0, 700);
    gr.addColorStop(0, color); gr.addColorStop(0.55, color); gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = gr; g.fill();
    // dry-brush ink strokes down the slopes
    g.save(); g.clip();
    g.strokeStyle = 'rgba(0, 0, 0, 0.08)'; g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = r() * 1800, y = ridge(x) + 6 + r() * 40;
      g.lineWidth = 1 + r() * 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y + 30, x + (r() - 0.5) * 30, y + 60 + r() * 60); g.stroke();
    }
    g.restore();
    // mist band at the foot
    const m = g.createLinearGradient(0, 700 * 0.78, 0, 700);
    m.addColorStop(0, 'rgba(0, 0, 0, 0)'); m.addColorStop(1, mist);
    g.fillStyle = m; g.fillRect(0, 700 * 0.78, 1800, 700 * 0.22);
    const night = this.theme.night;
    const sil = layer === 2 ? (night ? '#0b1426' : '#352a2b') : color;
    if (layer === 1) {
      // a pagoda (dusk) or a torii on the hill (night)
      for (const fx of [0.23, 0.71]) {
        const x = 1800 * fx + r() * 80, y = ridge(x) + 4;
        if (!night) this.pagoda(g, x, y, 0.9 + r() * 0.3, sil);
        else this.toriiSil(g, x, y, 1.1, sil);
      }
    }
    if (layer === 2) {
      // pines along the near ridge, and lantern lights at night
      for (let i = 0; i < 9; i++) {
        const x = r() * 1800, y = ridge(x) + 2;
        this.pine(g, x, y, 0.7 + r() * 0.6, sil, r);
      }
      if (night) for (let i = 0; i < 26; i++) {
        const x = r() * 1800, y = ridge(x) + 30 + r() * 120;
        g.fillStyle = `rgba(255, ${190 + r() * 40}, 110, ${0.35 + r() * 0.4})`;
        g.beginPath(); g.arc(x, y, 1.6 + r() * 1.4, 0, 6.28); g.fill();
      }
    }
    return c;
  }
  private pagoda(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = col;
    let w = 46, top = 0;
    for (let i = 0; i < 5; i++) {
      const h = 15 - i;
      g.fillRect(-w * 0.32, top - h, w * 0.64, h);
      // upturned roof
      g.beginPath(); g.moveTo(-w * 0.62, top - h + 2); g.quadraticCurveTo(-w * 0.3, top - h - 2, 0, top - h - 8);
      g.quadraticCurveTo(w * 0.3, top - h - 2, w * 0.62, top - h + 2); g.quadraticCurveTo(0, top - h - 1, -w * 0.62, top - h + 2); g.fill();
      top -= h + 6; w *= 0.84;
    }
    g.fillRect(-1.5, top - 26, 3, 26);
    g.restore();
  }
  private toriiSil(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = col;
    g.fillRect(-14, -34, 4, 34); g.fillRect(10, -34, 4, 34); g.fillRect(-17, -28, 34, 3);
    g.beginPath(); g.moveTo(-22, -36); g.quadraticCurveTo(0, -33, 22, -36); g.lineTo(20, -40); g.quadraticCurveTo(0, -37, -20, -40); g.fill();
    g.restore();
  }
  private pine(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, r: () => number) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round';
    const lean = (r() - 0.5) * 16;
    g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(lean * 0.5, -30, lean, -62); g.stroke();
    // flat cloud-like needle pads, the classic Japanese pine silhouette
    for (let i = 0; i < 4; i++) {
      const py = -24 - i * 12, px = lean * (0.4 + i * 0.2) + (i % 2 ? 14 : -14), w = 30 - i * 5;
      g.beginPath(); g.ellipse(px, py, w, 6, 0, 0, 6.28); g.fill();
    }
    g.restore();
  }
  /** Night foreground: bands of seigaiha wave scales. */
  private makeWaves() {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 170;
    const g = c.getContext('2d')!;
    const rw = 40;
    for (let row = 0; row < 7; row++) {
      const y = 20 + row * 22, off = row % 2 ? rw / 2 : 0;
      for (let x = -rw + off; x < 1600 + rw; x += rw) {
        g.fillStyle = row < 1 ? '#203a60' : '#1a3152';
        g.beginPath(); g.arc(x, y + 22, rw / 2 + 2, Math.PI, 0); g.lineTo(x + rw / 2 + 2, 170); g.lineTo(x - rw / 2 - 2, 170); g.fill();
        g.strokeStyle = 'rgba(200, 220, 245, 0.42)'; g.lineWidth = 1.6;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x, y + 22, rw / 2 - 2 - k * 5, Math.PI, 0); g.stroke(); }
      }
    }
    return c;
  }
  /** Dusk foreground: a cherry branch reaching in from the corner. */
  private makeBranch() {
    const c = document.createElement('canvas'); c.width = 620; c.height = 360;
    const g = c.getContext('2d')!; const r = rng(99);
    g.strokeStyle = '#2b1d19'; g.lineCap = 'round'; g.lineJoin = 'round';
    const limb = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + ex) / 2 + (r() - 0.5) * 30, (y + ey) / 2 + (r() - 0.5) * 30, ex, ey); g.stroke();
      if (depth > 0) for (let i = 0; i < 2; i++) limb(ex, ey, a + (r() - 0.5) * 1.3, len * (0.55 + r() * 0.2), w * 0.62, depth - 1);
      else for (let i = 0; i < 4; i++) blossom(ex + (r() - 0.5) * 30, ey + (r() - 0.5) * 24, 4 + r() * 4);
    };
    const blossom = (x: number, y: number, s: number) => {
      for (let k = 0; k < 5; k++) {
        const a = k * 1.2566 + r();
        g.fillStyle = `rgba(${240 + r() * 15}, ${170 + r() * 30}, ${180 + r() * 25}, 0.95)`;
        g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.7, y + Math.sin(a) * s * 0.7, s * 0.65, s * 0.45, a, 0, 6.28); g.fill();
      }
      g.fillStyle = '#b8323e'; g.beginPath(); g.arc(x, y, s * 0.28, 0, 6.28); g.fill();
    };
    limb(-10, 20, 0.25, 230, 16, 3);
    limb(-10, 60, 0.55, 150, 10, 2);
    return c;
  }

  private prerender(L: Level) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(L.W * PRE); c.height = Math.ceil(L.H * PRE);
    const g = c.getContext('2d')!;
    g.scale(PRE, PRE);
    const T = this.theme;
    const kind = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) ? -1 : L.grid[ty * L.cols + tx];
    const r = rng(L.cols * 131 + L.rows * 7 + L.def.name.length);
    const rad = 13;
    // soft paper wash over the play area
    g.fillStyle = T.room; g.fillRect(0, 0, L.W, L.H);
    const stone = g.createLinearGradient(0, 0, 0, L.H);
    stone.addColorStop(0, T.stone[0]); stone.addColorStop(1, T.stone[1]);
    const shape = (tx: number, ty: number, k: number) => {
      const x = tx * TILE, y = ty * TILE;
      const same = (dx: number, dy: number) => kind(tx + dx, ty + dy) === k || (kind(tx + dx, ty + dy) === -1 && k === K.Stick);
      const u = same(0, -1), d = same(0, 1), l = same(-1, 0), rr = same(1, 0);
      const tl = !u && !l ? rad : 0, tr = !u && !rr ? rad : 0, br = !d && !rr ? rad : 0, bl = !d && !l ? rad : 0;
      g.beginPath(); g.roundRect(x, y, TILE, TILE, [tl, tr, br, bl]);
    };
    const isStone = (tx: number, ty: number) => kind(tx, ty) === K.Stick;
    // ink outline first (drawn slightly larger), then the stone body on top
    g.fillStyle = T.outline;
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (!isStone(tx, ty)) continue;
      g.save(); g.translate(tx * TILE + TILE / 2, ty * TILE + TILE / 2); g.scale(1.08, 1.08); g.translate(-tx * TILE - TILE / 2, -ty * TILE - TILE / 2);
      shape(tx, ty, K.Stick); g.fill(); g.restore();
    }
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (!isStone(tx, ty)) continue;
      shape(tx, ty, K.Stick); g.fillStyle = stone; g.fill();
    }
    // dry-brush texture
    g.lineCap = 'round';
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (!isStone(tx, ty)) continue;
      for (let i = 0; i < 3; i++) {
        const x = tx * TILE + 4 + r() * 26, y = ty * TILE + 5 + r() * 30;
        g.strokeStyle = r() < 0.45 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.2)';
        g.lineWidth = 1.5 + r() * 2.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + r() * 12, y + (r() - 0.5) * 3); g.stroke();
      }
      // the Rift: thin gold kintsugi seams through some stones
      if (T.night && r() < 0.09) {
        g.strokeStyle = 'rgba(232, 182, 74, 0.75)'; g.lineWidth = 1.3;
        let x = tx * TILE + r() * TILE, y = ty * TILE;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 16; y += TILE / 4; g.lineTo(x, y); }
        g.stroke();
      }
    }
    // highlight on exposed top edges, grass tufts at dusk
    const open = (tx: number, ty: number) => { const k = kind(tx, ty); return k === K.Empty || L.spikeAt.has(ty * L.cols + tx); };
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (!isStone(tx, ty)) continue;
      const x = tx * TILE, y = ty * TILE;
      const uOpen = open(tx, ty - 1), lOpen = open(tx - 1, ty), rOpen = open(tx + 1, ty);
      if (uOpen) {
        g.strokeStyle = T.hi; g.lineWidth = 2.5;
        g.beginPath();
        if (lOpen) g.arc(x + rad, y + rad, rad - 3, Math.PI, Math.PI * 1.5); else g.moveTo(x, y + 3);
        g.lineTo(x + TILE - (rOpen ? rad : 0), y + 3);
        if (rOpen) g.arc(x + TILE - rad, y + rad, rad - 3, Math.PI * 1.5, Math.PI * 2);
        g.stroke();
        if (!T.night && !L.spikeAt.has((ty - 1) * L.cols + tx) && r() < 0.4) {
          const gx = x + 8 + r() * 24;
          for (let k = 0; k < 4; k++) {
            g.strokeStyle = k % 2 ? '#6b7c40' : '#4f5f2e'; g.lineWidth = 1.6;
            const bx = gx + k * 2.5, h = 5 + r() * 6;
            g.beginPath(); g.moveTo(bx, y + 1); g.quadraticCurveTo(bx + 1, y - h * 0.6, bx + (k - 1.5) * 2, y - h); g.stroke();
          }
        }
      }
    }
    // ice: merge into rectangles (greedy) and draw each as one rounded pane
    const used = new Uint8Array(L.cols * L.rows);
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (kind(tx, ty) !== K.Slick || used[ty * L.cols + tx]) continue;
      let w = 1; while (kind(tx + w, ty) === K.Slick && !used[ty * L.cols + tx + w]) w++;
      let h = 1;
      const rowOk = (y: number) => { for (let i = 0; i < w; i++) if (kind(tx + i, y) !== K.Slick || used[y * L.cols + tx + i]) return false; return true; };
      while (rowOk(ty + h)) h++;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(ty + j) * L.cols + tx + i] = 1;
      this.icePane(g, tx * TILE + 2, ty * TILE + 2, w * TILE - 4, h * TILE - 4);
    }
    // iron spikes with red-lacquered tips
    for (const sp of L.spikes) {
      const x = sp.tx * TILE, y = sp.ty * TILE;
      g.save();
      g.translate(x + TILE / 2, y + TILE / 2);
      g.rotate({ up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[sp.dir]);
      g.fillStyle = '#1c1412';
      g.beginPath(); g.roundRect(-TILE / 2, TILE / 2 - 7, TILE, 7, 2); g.fill();
      for (let i = 0; i < 3; i++) {
        const bx = -TILE / 2 + 2 + i * 12, w = 12, h = 22 + (i === 1 ? 4 : 0), top = TILE / 2 - h;
        const gr = g.createLinearGradient(bx, 0, bx + w, 0);
        gr.addColorStop(0, '#2a2422'); gr.addColorStop(0.45, '#8d8a90'); gr.addColorStop(1, '#3a3433');
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(bx, TILE / 2 - 5); g.lineTo(bx + w / 2, top); g.lineTo(bx + w, TILE / 2 - 5); g.closePath(); g.fill();
        g.strokeStyle = '#120c0a'; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = VERMILION;
        g.beginPath(); g.moveTo(bx + w / 2 - 2.6, top + 6.5); g.lineTo(bx + w / 2, top); g.lineTo(bx + w / 2 + 2.6, top + 6.5); g.closePath(); g.fill();
      }
      g.restore();
    }
    return c;
  }
  private icePane(g: CanvasRenderingContext2D, x: number, y: number, pw: number, ph: number) {
    const T = this.theme;
    const gr = g.createLinearGradient(x, y, x + pw, y + ph);
    gr.addColorStop(0, T.ice[0]); gr.addColorStop(1, T.ice[1]);
    g.save();
    g.beginPath(); g.roundRect(x, y, pw, ph, 10);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = T.iceLine; g.lineWidth = 2; g.stroke();
    g.clip();
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)'; g.lineCap = 'round';
    const len = Math.max(pw, ph);
    for (let k = 0; k < len; k += 110) {
      const ox = pw >= ph ? x + k + 18 : x, oy = pw >= ph ? y : y + k + 18;
      g.lineWidth = 4; g.beginPath(); g.moveTo(ox + 4, oy + Math.min(ph, 50)); g.lineTo(ox + Math.min(pw, 50), oy + 4); g.stroke();
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(ox + 14, oy + Math.min(ph, 50) + 4); g.lineTo(ox + Math.min(pw, 50) + 10, oy + 8); g.stroke();
    }
    g.restore();
  }

  // ---------- effects ----------
  burst(x: number, y: number, n: number, color: string, speed = 200, size = 3, grav = 600, glow = false, petal = false) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      const life = 0.4 + Math.random() * 0.5;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: size * (0.5 + Math.random()), color, grav, glow, petal, rot: Math.random() * 6.28 });
    }
  }
  onStick(s: Sim) {
    this.squash = 1; this.squashNx = s.nx; this.squashNy = s.ny;
    for (let i = 0; i < 8; i++) {
      const tx = -s.ny, ty = s.nx, side = Math.random() < 0.5 ? -1 : 1, v = 60 + Math.random() * 120;
      const life = 0.35 + Math.random() * 0.3;
      this.parts.push({ x: s.x - s.nx * R, y: s.y - s.ny * R, vx: tx * v * side + s.nx * 40, vy: ty * v * side + s.ny * 40, life, max: life, size: 1.5 + Math.random() * 2, color: this.theme.fleck, grav: 200 });
    }
  }
  onDie(s: Sim) {
    this.shake = 0.45; this.flash = 0.5;
    this.burst(s.x, s.y, 34, '#120c0e', 380, 6, 900); // ink splash
    this.burst(s.x, s.y, 14, VERMILION, 260, 4, 300, false, true);
  }
  onWin(L: Level) {
    this.burst(L.goal.x, L.goal.y, 36, '#f0b23c', 380, 3, 120, true);
    this.burst(L.goal.x, L.goal.y, 26, '#f6b8c4', 260, 5, 60, false, true);
  }
  onGlint(x: number, y: number) { this.burst(x, y, 18, '#f3c34a', 220, 2.5, 100, true); }
  onWarp(L: Level, s: Sim) {
    const exit = L.portals[s.warpLock], from = L.portals[exit.pair];
    const col = `rgb(${RING[s.warpLock < 2 ? 0 : 1].hi})`;
    this.burst(from.x, from.y, 16, col, 220, 2.5, 0, true);
    this.burst(exit.x, exit.y, 20, col, 260, 2.5, 0, true);
  }

  // ---------- frame ----------
  draw(sim: Sim | null, dt: number, aim: Aim | null) {
    const g = this.g, L = this.L;
    this.time += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSky(g, dt);
    if (!L || !sim || !this.levelCv) { this.drawMotes(g, dt, 0, 0); this.drawFront(g); this.drawVignette(g); return; }

    if (this.introT > 0) this.introT = Math.max(0, this.introT - dt);
    const want = this.viewScale(this.peek);
    const s = this.introT > 0.5 ? this.fitScale() : want;
    this.follow(sim, 1 - Math.exp(-dt * (this.introT > 0 ? 3 : 7)), s);

    const sh = this.shake > 0 ? this.shake * 14 : 0;
    this.shake = Math.max(0, this.shake - dt);
    const cx = this.W / 2 - this.cam.x * this.cam.s + (Math.random() - 0.5) * sh;
    const cy = 54 + (this.H - 60) / 2 - this.cam.y * this.cam.s + (Math.random() - 0.5) * sh;

    this.drawFront(g);
    g.save();
    g.translate(cx, cy); g.scale(this.cam.s, this.cam.s);
    g.drawImage(this.levelCv, 0, 0, L.W, L.H);
    const t = sim.t;
    this.drawMovers(g, L, t);
    this.drawPortals(g, L);
    this.drawGoal(g, L);
    this.drawGlints(g, L, sim);
    this.drawEnemies(g, L, t, sim);
    if (aim) this.drawAim(g, sim, aim);
    if (sim.mode === 'air' && Math.hypot(sim.vx, sim.vy) > 380) {
      // flight trail: soft ink wisps
      const life = 0.4;
      this.parts.push({ x: sim.x + (Math.random() - 0.5) * 6, y: sim.y + (Math.random() - 0.5) * 6, vx: -sim.vx * 0.05, vy: -sim.vy * 0.05, life, max: life, size: 6, color: this.theme.trail, grav: 0 });
    }
    this.drawParticles(g, dt);
    if (sim.mode !== 'dead') this.drawKibo(g, sim, dt, aim);
    g.restore();
    this.drawMotes(g, dt, this.cam.x, this.cam.y);
    if (this.drag && aim) {
      // the pull: a brush stroke from where you pressed to your finger
      const { sx, sy, x, y } = this.drag;
      const ink = this.theme.night ? 'rgba(246, 236, 210, 0.6)' : 'rgba(40, 24, 20, 0.55)';
      g.save(); g.lineCap = 'round';
      g.strokeStyle = ink; g.lineWidth = 4; g.setLineDash([2, 9]);
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
      g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, 14, 0, 6.28); g.stroke();
      g.fillStyle = aim.power > 0.85 ? '#e0a530' : VERMILION;
      g.beginPath(); g.arc(x, y, 9, 0, 6.28); g.fill();
      g.strokeStyle = '#1a1210'; g.lineWidth = 1.5; g.stroke();
      g.restore();
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      g.fillStyle = `rgba(200, 40, 40, ${this.flash * 0.45})`; g.fillRect(0, 0, this.W, this.H);
    }
    this.drawVignette(g);
  }

  private drawSky(g: CanvasRenderingContext2D, dt: number) {
    const { W, H } = this;
    const T = this.theme;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, T.sky[0]); sky.addColorStop(0.6, T.sky[1]); sky.addColorStop(1, T.sky[2]);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    if (T.night) {
      // stars
      const r = rng(5);
      for (let i = 0; i < 80; i++) {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(this.time * (0.5 + r()) + i));
        g.fillStyle = `rgba(240, 236, 220, ${0.5 * tw * r()})`;
        g.fillRect(r() * W, r() * H * 0.6, 1.5, 1.5);
      }
    }
    // sun (dusk) or moon (night)
    const mx = W * 0.72 - this.cam.x * 0.015, my = H * 0.26 - this.cam.y * 0.015, mr = Math.min(W, H) * (T.night ? 0.12 : 0.14);
    const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.2);
    halo.addColorStop(0, T.sunGlow); halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = halo; g.fillRect(0, 0, W, H);
    g.fillStyle = T.sun; g.beginPath(); g.arc(mx, my, mr, 0, 6.28); g.fill();
    if (T.night) {
      // faint maria, then the rift mended in gold
      g.fillStyle = 'rgba(190, 180, 150, 0.25)';
      for (const [px, py, pr] of [[-0.3, -0.2, 0.28], [0.25, 0.15, 0.2], [-0.05, 0.4, 0.16]]) { g.beginPath(); g.arc(mx + px * mr, my + py * mr, pr * mr, 0, 6.28); g.fill(); }
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath(); g.arc(mx, my, mr, 0, 6.28); g.clip();
      const seam = (pts: number[][]) => { g.beginPath(); pts.forEach(([px, py], k) => { const x = mx + px * mr, y = my + py * mr; k ? g.lineTo(x, y) : g.moveTo(x, y); }); };
      const pulse = 0.8 + 0.2 * Math.sin(this.time * 1.6);
      for (const pts of [[[-1.1, -0.5], [-0.45, -0.2], [-0.55, 0.15], [0.1, 0.3], [-0.05, 0.6], [0.8, 1.1]], [[0.1, 0.3], [0.55, 0.05], [1.1, -0.1]]]) {
        seam(pts);
        g.strokeStyle = `rgba(255, 200, 90, ${0.3 * pulse})`; g.lineWidth = 8; g.stroke();
        g.strokeStyle = '#e8b64a'; g.lineWidth = 3; g.stroke();
        g.strokeStyle = '#fff2c4'; g.lineWidth = 1; g.stroke();
      }
      g.restore();
    } else {
      // horizontal cloud strokes across the sun, like a woodblock print
      g.fillStyle = 'rgba(247, 234, 214, 0.85)';
      for (const [ox, oy, w] of [[-1.6, 0.25, 2.2], [-0.4, 0.6, 2.6], [0.3, -0.35, 1.4]]) {
        g.beginPath(); g.roundRect(mx + ox * mr, my + oy * mr, w * mr, mr * 0.13, mr * 0.07); g.fill();
      }
      // birds
      g.strokeStyle = 'rgba(50, 32, 30, 0.6)'; g.lineWidth = 1.6; g.lineCap = 'round';
      for (const b of this.birds) {
        b.x += dt * 0.008 * b.s; if (b.x > 1.1) b.x = -0.1;
        b.p += dt * 6;
        const x = b.x * W - this.cam.x * 0.03, y = b.y * H + Math.sin(b.p * 0.2) * 6, s = 7 * b.s, f = Math.sin(b.p) * 3;
        g.beginPath(); g.moveTo(x - s, y - f); g.quadraticCurveTo(x - s * 0.4, y - 3, x, y); g.quadraticCurveTo(x + s * 0.4, y - 3, x + s, y - f); g.stroke();
      }
    }
    // mountain ranges in parallax
    this.hills.forEach((layer, i) => {
      const f = 0.04 + i * 0.05;
      const sc = Math.max(H / 700, 0.62) * (0.85 + i * 0.12);
      const lw = layer.width * sc, lh = layer.height * sc;
      let ox = -((this.cam.x * f) % lw); if (ox > 0) ox -= lw;
      const oy = H - lh + 30 * (i + 1) - this.cam.y * f * 0.3 + 40;
      for (let x = ox; x < W; x += lw) g.drawImage(layer, x, oy, lw, lh);
    });
  }

  /** Near decoration in screen space, behind the level: the cherry branch (dusk) or the waves (night). */
  private drawFront(g: CanvasRenderingContext2D) {
    const ex = this.extras[this.world];
    if (!ex) return;
    if (this.world === 1) {
      const sc = Math.max(0.7, Math.min(1.2, this.W / 1300)) * 0.8;
      const lw = ex.width * sc, lh = ex.height * sc;
      let ox = -((this.cam.x * 0.22 + this.time * 6) % lw); if (ox > 0) ox -= lw;
      const oy = this.H - lh * 0.55 + Math.sin(this.time * 0.8) * 3;
      g.globalAlpha = 0.9;
      for (let x = ox; x < this.W; x += lw) g.drawImage(ex, x, oy, lw, lh);
      g.globalAlpha = 1;
    } else {
      const sc = Math.max(0.6, Math.min(1.1, this.W / 1100));
      const x = -40 * sc - this.cam.x * 0.03, y = -6 * sc - Math.max(0, this.cam.y * 0.02);
      g.drawImage(ex, x, y, ex.width * sc, ex.height * sc);
    }
  }

  private drawMotes(g: CanvasRenderingContext2D, dt: number, camX: number, camY: number) {
    const { W, H } = this;
    const night = this.theme.night;
    for (const m of this.motes) {
      m.p += dt;
      if (night) { m.y -= dt * 0.01 * m.z; if (m.y < -0.05) m.y += 1.1; }
      else { m.y += dt * 0.035 * m.z; m.x += dt * 0.012 * m.z; if (m.y > 1.05) { m.y -= 1.1; } }
      const x = ((m.x * W - camX * m.z * 0.15 + Math.sin(m.p * 0.7) * 14) % W + W) % W;
      const y = ((m.y * H - camY * m.z * 0.1) % H + H) % H;
      if (night) {
        // fireflies
        const a = 0.25 + 0.6 * m.z * (0.5 + 0.5 * Math.sin(m.p * 2.3));
        g.fillStyle = `rgba(228, 244, 150, ${a * 0.25})`; g.beginPath(); g.arc(x, y, 5 * m.z + 2, 0, 6.28); g.fill();
        g.fillStyle = `rgba(240, 250, 190, ${a})`; g.beginPath(); g.arc(x, y, 1.4 * m.z + 0.6, 0, 6.28); g.fill();
      } else {
        // drifting cherry petals
        g.save(); g.translate(x, y); g.rotate(m.p * 1.3); g.scale(1, 0.55 + 0.45 * Math.sin(m.p * 2));
        g.fillStyle = `rgba(242, 168, 182, ${0.45 + 0.45 * m.z})`;
        g.beginPath(); g.ellipse(0, 0, 4.2 * m.z * m.s, 2.6 * m.z * m.s, 0, 0, 6.28); g.fill();
        g.restore();
      }
    }
  }

  private drawVignette(g: CanvasRenderingContext2D) {
    if (!this.vignette) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const vg = c.getContext('2d')!;
      const gr = vg.createRadialGradient(256, 256, 150, 256, 256, 370);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, this.theme.vignette);
      vg.fillStyle = gr; vg.fillRect(0, 0, 512, 512);
      this.vignette = c;
    }
    g.drawImage(this.vignette, 0, 0, this.W, this.H);
    if (!this.grain) {
      // washi paper fibres over everything
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const pg = c.getContext('2d')!; const r = rng(3);
      for (let i = 0; i < 2600; i++) { pg.fillStyle = r() < 0.5 ? '#000' : '#fff'; pg.globalAlpha = r() * 0.5; pg.fillRect(r() * 256, r() * 256, 1, 1); }
      pg.globalAlpha = 0.35; pg.strokeStyle = '#6b5a48'; pg.lineWidth = 0.6;
      for (let i = 0; i < 60; i++) { const x = r() * 256, y = r() * 256, a = r() * 6.28, l = 6 + r() * 18; pg.beginPath(); pg.moveTo(x, y); pg.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); pg.stroke(); }
      this.grain = this.g.createPattern(c, 'repeat');
    }
    if (this.grain) { g.globalAlpha = this.theme.grain; g.fillStyle = this.grain; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; }
  }

  private drawMovers(g: CanvasRenderingContext2D, L: Level, t: number) {
    const night = this.theme.night;
    for (const m of L.movers) {
      // track: a dotted ink line between the two stops
      g.save();
      const tc = night ? 'rgba(220, 230, 250, 0.35)' : 'rgba(60, 40, 34, 0.35)';
      g.strokeStyle = tc; g.lineWidth = 3; g.setLineDash([2, 10]); g.lineCap = 'round';
      g.beginPath(); g.moveTo(m.bx + m.w / 2, m.by + m.h / 2); g.lineTo(m.bx + m.dx + m.w / 2, m.by + m.dy + m.h / 2); g.stroke();
      g.setLineDash([]);
      g.fillStyle = tc;
      for (const [px, py] of [[m.bx, m.by], [m.bx + m.dx, m.by + m.dy]]) { g.beginPath(); g.arc(px + m.w / 2, py + m.h / 2, 4, 0, 6.28); g.fill(); }
      const p = moverPos(m, t);
      if (m.slick) {
        this.icePane(g, p.x + 1, p.y + 1, m.w - 2, m.h - 2);
      } else {
        // a lacquered wooden plank with black end caps and gold studs
        g.fillStyle = '#140d0b';
        g.beginPath(); g.roundRect(p.x - 1.5, p.y - 1.5, m.w + 3, m.h + 3, 12); g.fill();
        const gr = g.createLinearGradient(0, p.y, 0, p.y + m.h);
        gr.addColorStop(0, '#d2483a'); gr.addColorStop(0.5, '#a8302a'); gr.addColorStop(1, '#6e1c18');
        g.fillStyle = gr; g.beginPath(); g.roundRect(p.x, p.y, m.w, m.h, 11); g.fill();
        g.fillStyle = '#1e1513';
        g.beginPath(); g.roundRect(p.x, p.y, 10, m.h, [11, 0, 0, 11]); g.fill();
        g.beginPath(); g.roundRect(p.x + m.w - 10, p.y, 10, m.h, [0, 11, 11, 0]); g.fill();
        g.strokeStyle = 'rgba(255, 220, 190, 0.55)'; g.lineWidth = 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x + 14, p.y + 3); g.lineTo(p.x + m.w - 14, p.y + 3); g.stroke();
        g.fillStyle = '#e3b04b';
        for (let x = p.x + 24; x < p.x + m.w - 18; x += 40) { g.beginPath(); g.arc(x, p.y + m.h / 2 + 2, 2.6, 0, 6.28); g.fill(); }
      }
      g.restore();
    }
  }

  /** Warp rings: brush-drawn ensō circles that slowly turn, with an ink swirl inside. */
  private drawPortals(g: CanvasRenderingContext2D, L: Level) {
    const t = this.time, night = this.theme.night;
    L.portals.forEach((p, i) => {
      const { c, hi } = RING[i < 2 ? 0 : 1];
      g.save(); g.translate(p.x, p.y);
      const glow = g.createRadialGradient(0, 0, 6, 0, 0, 46);
      glow.addColorStop(0, `rgba(${hi}, ${night ? 0.4 : 0.32})`); glow.addColorStop(1, `rgba(${hi}, 0)`);
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 46, 0, 6.28); g.fill();
      // inner pool
      const core = g.createRadialGradient(0, 0, 2, 0, 0, 19);
      core.addColorStop(0, night ? '#06101e' : '#1a1416'); core.addColorStop(1, `rgba(${c}, 0.75)`);
      g.fillStyle = core; g.beginPath(); g.arc(0, 0, 19, 0, 6.28); g.fill();
      const dir = i % 2 ? -1 : 1;
      g.lineCap = 'round';
      for (let k = 0; k < 2; k++) {
        const a = t * 2 * dir + k * Math.PI;
        g.strokeStyle = `rgba(${hi}, 0.85)`; g.lineWidth = 1.8;
        g.beginPath();
        for (let u = 0; u <= 1.001; u += 0.1) { const rr = 3 + 13 * u, aa = a + u * 2.6 * dir; const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr; u ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
      // the ensō: a tapered brush circle with a small open gap
      const a0 = t * 0.9 * dir + i;
      const seg = 28;
      for (let k = 0; k < seg; k++) {
        const u = k / seg, a = a0 + u * Math.PI * 1.86 * dir, a2 = a0 + (u + 1 / seg) * Math.PI * 1.86 * dir;
        g.strokeStyle = night ? `rgb(${hi})` : `rgb(${c})`;
        g.lineWidth = 2 + 5 * Math.sin(Math.PI * Math.min(1, u * 1.15));
        g.beginPath(); g.arc(0, 0, 23, Math.min(a, a2), Math.max(a, a2) + 0.02); g.stroke();
      }
      g.strokeStyle = `rgba(${night ? '20, 14, 10' : '20, 14, 10'}, 0.6)`; g.lineWidth = 1;
      g.beginPath(); g.arc(0, 0, 27, 0, 6.28); g.stroke();
      g.restore();
    });
  }

  /** The goal: a vermilion torii with warm light inside. */
  private drawGoal(g: CanvasRenderingContext2D, L: Level) {
    const { x, y } = L.goal, t = this.time;
    g.save(); g.translate(x, y);
    const glow = g.createRadialGradient(0, 0, 3, 0, 0, 62);
    glow.addColorStop(0, 'rgba(255, 214, 130, 0.75)'); glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
    g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 62, 0, 6.28); g.fill();
    // light orb with turning rays
    g.save(); g.rotate(t * 0.5);
    g.fillStyle = 'rgba(255, 236, 180, 0.35)';
    for (let k = 0; k < 8; k++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(-2.5, 0); g.lineTo(0, -26); g.lineTo(2.5, 0); g.fill(); }
    g.restore();
    const orb = g.createRadialGradient(0, 0, 1, 0, 0, 11 + Math.sin(t * 3) * 1);
    orb.addColorStop(0, '#fffbe8'); orb.addColorStop(0.6, '#ffd26a'); orb.addColorStop(1, 'rgba(255, 170, 70, 0)');
    g.fillStyle = orb; g.beginPath(); g.arc(0, 0, 13, 0, 6.28); g.fill();
    // torii
    const ink = '#1a100d';
    g.fillStyle = VERMILION; g.strokeStyle = ink; g.lineWidth = 1.5;
    for (const sx of [-1, 1]) { g.beginPath(); g.roundRect(sx * 17 - 3, -22, 6, 42, 1.5); g.fill(); g.stroke(); }
    g.beginPath(); g.roundRect(-22, -15, 44, 4.5, 1.5); g.fill(); g.stroke(); // nuki
    g.beginPath(); g.roundRect(-2.5, -20, 5, 6, 1); g.fill(); g.stroke(); // gakuzuka
    // kasagi: the curved top beam
    g.fillStyle = ink;
    g.beginPath(); g.moveTo(-29, -26); g.quadraticCurveTo(0, -22, 29, -26); g.lineTo(27, -31); g.quadraticCurveTo(0, -27.5, -27, -31); g.closePath(); g.fill();
    g.fillStyle = VERMILION; g.beginPath(); g.roundRect(-25, -24, 50, 3.5, 1.5); g.fill();
    // feet
    g.fillStyle = ink; for (const sx of [-1, 1]) { g.beginPath(); g.roundRect(sx * 17 - 4, 16, 8, 4, 1); g.fill(); }
    g.restore();
  }

  /** Glints: spinning gold coins with a square hole. */
  private drawGlints(g: CanvasRenderingContext2D, L: Level, sim: Sim) {
    const t = this.time;
    L.glints.forEach((p, i) => {
      if (sim.got & (1 << i)) return;
      const y = p.y + Math.sin(t * 2.4 + i) * 4, a = t * 2 + i;
      g.save(); g.translate(p.x, y);
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, 24);
      glow.addColorStop(0, 'rgba(255, 210, 110, 0.55)'); glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 24, 0, 6.28); g.fill();
      const cw = Math.cos(a), w = Math.max(1.5, 11 * Math.abs(cw));
      g.fillStyle = '#7a4a10'; g.beginPath(); g.ellipse(cw > 0 ? 1 : -1, 0.5, w, 11, 0, 0, 6.28); g.fill(); // coin edge
      const gr = g.createLinearGradient(-w, -11, w, 11);
      gr.addColorStop(0, '#fff1b8'); gr.addColorStop(0.45, '#f1bb3c'); gr.addColorStop(1, '#b77818');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, w, 11, 0, 0, 6.28); g.fill();
      g.strokeStyle = 'rgba(120, 70, 10, 0.6)'; g.lineWidth = 1; g.beginPath(); g.ellipse(0, 0, w * 0.72, 8, 0, 0, 6.28); g.stroke();
      if (w > 3) { g.fillStyle = '#5a3408'; g.fillRect(-w * 0.26, -2.8, w * 0.52, 5.6); }
      g.fillStyle = 'rgba(255, 255, 255, 0.7)'; g.beginPath(); g.ellipse(-w * 0.35, -5, w * 0.18, 2.5, -0.4, 0, 6.28); g.fill();
      g.restore();
    });
  }

  /** Shades: smoky ink spirits wearing a white mask that watches Kibo. */
  private drawEnemies(g: CanvasRenderingContext2D, L: Level, t: number, sim: Sim) {
    L.enemies.forEach((e, i) => {
      const p = enemyPos(e, t);
      const tr = this.trail[i] ?? (this.trail[i] = []);
      tr.unshift(p); if (tr.length > 10) tr.pop();
      tr.forEach((q, j) => {
        if (!j) return;
        g.fillStyle = `rgba(40, 20, 44, ${0.16 * (1 - j / 10)})`;
        g.beginPath(); g.arc(q.x, q.y, ENEMY_R * (1 - j / 12), 0, 6.28); g.fill();
      });
      g.save(); g.translate(p.x, p.y);
      // spirit flame licking upward
      const T = this.time + i;
      g.fillStyle = 'rgba(200, 50, 60, 0.55)';
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2, wob = Math.sin(T * 7 + k * 1.7) * 3, up = Math.max(0, -Math.sin(a)) * 9;
        const rr = ENEMY_R + 5 + wob + up;
        k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr - up * 0.4) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
      // smoky body
      for (let k = 0; k < 6; k++) {
        const a = k * 1.047 + T * 1.5, rr = 4 + Math.sin(T * 3 + k) * 1.5;
        g.fillStyle = '#24121f'; g.beginPath(); g.arc(Math.cos(a) * rr, Math.sin(a) * rr, ENEMY_R - 4, 0, 6.28); g.fill();
      }
      g.fillStyle = '#170b14'; g.beginPath(); g.arc(0, 0, ENEMY_R - 2, 0, 6.28); g.fill();
      // mask, tilted toward Kibo
      const dx = sim.x - p.x, dy = sim.y - p.y, d = Math.hypot(dx, dy) || 1;
      const ex = (dx / d) * 3, ey = (dy / d) * 3;
      g.translate(ex, ey);
      g.fillStyle = '#f4ecdc'; g.beginPath(); g.ellipse(0, 0, 9.5, 11, 0, 0, 6.28); g.fill();
      g.strokeStyle = '#b8323e'; g.lineWidth = 1.6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-6, -7); g.lineTo(-2, -4.5); g.moveTo(6, -7); g.lineTo(2, -4.5); g.stroke(); // brow marks
      g.fillStyle = '#120a0c';
      g.beginPath(); g.ellipse(-3.6 + ex * 0.4, -1 + ey * 0.4, 2.4, 1.3, -0.3, 0, 6.28); g.fill();
      g.beginPath(); g.ellipse(3.6 + ex * 0.4, -1 + ey * 0.4, 2.4, 1.3, 0.3, 0, 6.28); g.fill();
      g.fillStyle = '#b8323e'; g.beginPath(); g.ellipse(0, 5.5, 2.6, 1.2, 0, 0, 6.28); g.fill();
      g.restore();
    });
  }

  private drawAim(g: CanvasRenderingContext2D, sim: Sim, aim: Aim) {
    const n = aim.pts.length;
    const k = 1 / Math.min(1, Math.max(0.45, this.cam.s));
    const ink = this.theme.aim;
    aim.pts.forEach((p, i) => {
      const f = 1 - i / Math.max(1, n);
      g.fillStyle = `rgba(${ink}, ${0.2 + 0.7 * f})`;
      g.beginPath(); g.arc(p.x, p.y, (1.8 + 3 * f) * k, 0, 6.28); g.fill();
    });
    // power arc around Kibo
    g.save();
    g.strokeStyle = `rgba(${ink}, 0.15)`; g.lineWidth = 4;
    g.beginPath(); g.arc(sim.x, sim.y, R + 10, 0, 6.28); g.stroke();
    g.strokeStyle = aim.power > 0.85 ? '#e0a530' : VERMILION;
    g.lineCap = 'round'; g.lineWidth = 4;
    g.beginPath(); g.arc(sim.x, sim.y, R + 10, aim.angle - Math.PI * aim.power, aim.angle + Math.PI * aim.power); g.stroke();
    g.restore();
  }

  private drawParticles(g: CanvasRenderingContext2D, dt: number) {
    this.parts = this.parts.filter(p => (p.life -= dt) > 0);
    for (const p of this.parts) {
      p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 1.5 * dt;
      const a = p.life / p.max;
      g.globalAlpha = a;
      if (p.glow) { g.shadowColor = p.color; g.shadowBlur = 8; }
      g.fillStyle = p.color;
      if (p.petal) {
        p.rot = (p.rot ?? 0) + dt * 6;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.beginPath(); g.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, 6.28); g.fill(); g.restore();
      } else { g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, 6.28); g.fill(); }
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
  }

  private drawKibo(g: CanvasRenderingContext2D, s: Sim, dt: number, aim: Aim | null) {
    const night = this.theme.night;
    // crouch: the harder you pull, the lower Kibo bends into the surface
    const grounded = s.mode === 'stuck' || s.mode === 'slide';
    const want = aim && grounded ? aim.power : 0;
    this.crouch += (want - this.crouch) * Math.min(1, dt * (want > this.crouch ? 18 : 30));
    const c = this.crouch;
    const nx = grounded ? s.nx : 0, ny = grounded ? s.ny : -1;
    // lean a little away from the launch direction along the surface
    let lean = 0;
    if (aim && grounded) lean = -(Math.cos(aim.angle) * -ny + Math.sin(aim.angle) * nx) * c * 4;
    const jit = c > 0.85 ? Math.sin(this.time * 70) * 0.7 : 0;
    const bx = s.x - nx * R * 0.3 * c + -ny * (lean + jit), by = s.y - ny * R * 0.3 * c + nx * (lean + jit);

    // scarf: a chain that trails behind
    const anchor = { x: bx - 4, y: by - 2 };
    this.scarf[0] = anchor;
    for (let i = 1; i < this.scarf.length; i++) {
      const a = this.scarf[i - 1], b = this.scarf[i];
      b.y += (s.mode === 'air' ? 30 : 60) * dt; // droop
      b.x += Math.sin(this.time * (5 + c * 8) + i) * (0.4 + c * 0.6);
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, Ls = 5.5;
      b.x = a.x + (dx / d) * Math.min(d, Ls); b.y = a.y + (dy / d) * Math.min(d, Ls);
    }
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 1; i < this.scarf.length; i++) {
      const a = this.scarf[i - 1], b = this.scarf[i], f = 1 - i / this.scarf.length;
      g.strokeStyle = `rgb(${180 + 30 * f}, ${36 + 14 * f}, ${38 + 10 * f})`; g.lineWidth = 3 + 5 * f;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.restore();

    this.squash = Math.max(0, this.squash - dt * 5);
    g.save(); g.translate(bx, by);
    // body deformation: crouch, squash against a surface, stretch in flight
    let ang = 0, sx = 1, sy = 1;
    if (s.mode === 'air') {
      const sp = Math.hypot(s.vx, s.vy);
      ang = Math.atan2(s.vy, s.vx); sx = 1 + Math.min(0.3, sp / 3000); sy = 1 / sx;
    } else if (c > 0.02) {
      ang = Math.atan2(ny, nx); sx = 1 - 0.36 * c; sy = 1 + 0.24 * c;
    } else if (this.squash > 0) {
      ang = Math.atan2(this.squashNy, this.squashNx); sx = 1 - 0.3 * this.squash; sy = 1 + 0.2 * this.squash;
    } else if (s.mode === 'stuck') {
      ang = Math.atan2(s.ny, s.nx); const b = Math.sin(this.time * 3) * 0.03; sx = 0.94 + b; sy = 1.04 - b;
    }
    g.rotate(ang); g.scale(sx, sy); g.rotate(-ang);
    if (night) { g.fillStyle = 'rgba(246, 236, 210, 0.16)'; g.beginPath(); g.arc(0, 0, R + 6, 0, 6.28); g.fill(); }
    g.fillStyle = night ? '#e9dfc6' : '#0c0708';
    g.beginPath(); g.arc(0, 0, R + 1.5, 0, 6.28); g.fill(); // ink outline (light rim at night)
    const body = g.createRadialGradient(-5, -6, 2, 0, 0, R);
    body.addColorStop(0, '#4a3a40'); body.addColorStop(0.65, '#16101a'); body.addColorStop(1, '#09060a');
    g.fillStyle = body; g.beginPath(); g.arc(0, 0, R, 0, 6.28); g.fill();
    // headband
    g.fillStyle = '#cf2f37';
    g.beginPath(); g.roundRect(-R + 1, -5, R * 2 - 2, 5, 2.5); g.fill();
    g.fillStyle = 'rgba(255, 210, 200, 0.35)'; g.fillRect(-R + 4, -4.6, R * 2 - 8, 1.1);
    // eyes look where Kibo is going or aiming, and narrow as the pull grows
    let lx = 0, ly = 0;
    if (aim) { lx = Math.cos(aim.angle); ly = Math.sin(aim.angle); }
    else if (s.mode === 'air') { const d = Math.hypot(s.vx, s.vy) || 1; lx = s.vx / d; ly = s.vy / d; }
    else { lx = s.nx * 0.6; ly = s.ny * 0.6; }
    const blink = (this.time % 3.7) < 0.12 ? 0.15 : 1;
    const squint = 1 - 0.38 * c;
    for (const side of [-1, 1]) {
      const ex = side * 5.5 + lx * 3, ey = 2 + ly * 2.5;
      g.fillStyle = '#fffaf0';
      g.beginPath(); g.ellipse(ex, ey, 3.6, 4.6 * blink * squint, 0, 0, 6.28); g.fill();
      g.fillStyle = '#170a12';
      g.beginPath(); g.arc(ex + lx * 1.4, ey + ly * 1.6, 1.8 * Math.min(blink, squint + 0.2), 0, 6.28); g.fill();
      if (c > 0.45) {
        // determined brows
        g.strokeStyle = '#fffaf0'; g.lineWidth = 1.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(ex - side * 3.5, ey - 5.5 * squint - 0.5); g.lineTo(ex + side * 2.5, ey - 4 * squint); g.stroke();
      }
    }
    g.restore();
  }
}
