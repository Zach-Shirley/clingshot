// Canvas renderer: cinematic night spire, rounded stone, glass, thorns, Kibo and friends.
import { K, R, TILE, ENEMY_R, enemyPos, moverPos, type Level, type Sim } from './engine';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; grav: number; glow?: boolean }
export interface Aim { pts: { x: number; y: number }[]; power: number; angle: number }

const PRE = 1.5;

interface Theme { sky: [string, string, string]; halo: string; moon: [string, string, string]; fog: string; room: string; skyline: [string, string]; mote: (z: number, a: number) => string; crack: boolean; rim: string; rimGlow: string; stone: [string, string] }
const THEMES: Theme[] = [
  { // World 1: the Ember Spire under a blood moon
    sky: ['#0a0309', '#1a0610', '#2a0812'], halo: 'rgba(255, 70, 70, 0.28)', moon: ['#ffd2c2', '#ff7a6a', '#b52a3a'],
    fog: 'rgba(255, 50, 70, 0.10)', room: 'rgba(120, 20, 40, 0.30)', skyline: ['#1a0a12', '#12060c'],
    mote: (z, a) => `rgba(255, ${120 + z * 80}, 90, ${a})`, crack: false, rim: '255, 92, 110', rimGlow: '#ff2d4a', stone: ['#3b2129', '#22121a'],
  },
  { // World 2: the Rift, a violet sky split by a glowing tear
    sky: ['#05030c', '#110826', '#1d0a30'], halo: 'rgba(160, 90, 255, 0.30)', moon: ['#f3e6ff', '#b07bff', '#3b1a7a'],
    fog: 'rgba(120, 80, 255, 0.12)', room: 'rgba(70, 30, 130, 0.32)', skyline: ['#140a26', '#0b0618'],
    mote: (z, a) => `rgba(${110 + z * 60}, ${220 - z * 40}, 255, ${a})`, crack: true, rim: '178, 128, 255', rimGlow: '#7a3dff', stone: ['#2a2140', '#150f24'],
  },
]; // static level pre-render resolution (pixels per world unit)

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
  private skyLayers: HTMLCanvasElement[] = [];
  private skyCache: HTMLCanvasElement[][] = [];
  private theme: Theme = THEMES[0];
  private vignette: HTMLCanvasElement | null = null;
  private parts: Particle[] = [];
  private motes: { x: number; y: number; z: number; s: number; p: number }[] = [];
  private scarf: { x: number; y: number }[] = [];
  private squash = 0; private squashNx = 0; private squashNy = -1;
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
    for (let i = 0; i < 70; i++) this.motes.push({ x: r(), y: r(), z: 0.2 + r() * 0.8, s: 0.6 + r() * 1.8, p: r() * 6.28 });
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
    this.theme = THEMES[i];
    this.skyCache[i] ??= [this.makeSkyline(11 + i * 40, 0.55, this.theme.skyline[0], 260), this.makeSkyline(23 + i * 40, 0.8, this.theme.skyline[1], 200)];
    this.skyLayers = this.skyCache[i];
  }

  setLevel(L: Level, sim: Sim, intro = true) {
    this.L = L;
    this.levelCv = this.prerender(L);
    this.parts = [];
    this.scarf = Array.from({ length: 7 }, () => ({ x: sim.x, y: sim.y }));
    this.trail = L.enemies.map(() => []);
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

  private makeSkyline(seed: number, h: number, color: string, step: number) {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 700;
    const g = c.getContext('2d')!; const r = rng(seed);
    g.fillStyle = color;
    let x = 0;
    g.beginPath(); g.moveTo(0, 700);
    while (x < 1600) {
      const w = 40 + r() * step * 0.5, top = 700 - (0.25 + r() * h) * 700;
      g.lineTo(x, top + 30);
      // spire roof
      g.quadraticCurveTo(x + w * 0.5, top - 40 - r() * 80, x + w, top + 30);
      x += w + r() * 30;
      g.lineTo(x, 700 - r() * 120);
    }
    g.lineTo(1600, 700); g.closePath(); g.fill();
    // lit windows
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(255, ${90 + r() * 80}, 60, ${0.15 + r() * 0.35})`;
      g.beginPath(); g.arc(r() * 1600, 380 + r() * 300, 1.5 + r() * 1.5, 0, 6.28); g.fill();
    }
    return c;
  }

  private prerender(L: Level) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(L.W * PRE); c.height = Math.ceil(L.H * PRE);
    const g = c.getContext('2d')!;
    g.scale(PRE, PRE);
    const kind = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) ? -1 : L.grid[ty * L.cols + tx];
    const r = rng(L.cols * 131 + L.rows * 7 + L.def.name.length);
    const rad = 13;
    // back wall: faint carved panels inside the room
    g.fillStyle = 'rgba(255, 60, 80, 0.025)';
    for (let ty = 0; ty < L.rows; ty += 3) for (let tx = (ty / 3) % 2 ? 1 : 0; tx < L.cols; tx += 4) {
      g.beginPath(); g.roundRect(tx * TILE + 6, ty * TILE + 6, TILE * 2 - 12, TILE * 2 - 12, 18); g.fill();
    }
    g.fillStyle = 'rgba(6, 1, 4, 0.5)'; g.fillRect(0, 0, L.W, L.H);
    const stone = g.createLinearGradient(0, 0, 0, L.H);
    const T = this.theme;
    stone.addColorStop(0, T.stone[0]); stone.addColorStop(1, T.stone[1]);
    const shape = (tx: number, ty: number, k: number, inset = 0) => {
      const x = tx * TILE + inset, y = ty * TILE + inset, s = TILE - inset * 2;
      const same = (dx: number, dy: number) => kind(tx + dx, ty + dy) === k || (kind(tx + dx, ty + dy) === -1 && k === K.Stick);
      const u = same(0, -1), d = same(0, 1), l = same(-1, 0), rr = same(1, 0);
      const tl = !u && !l ? rad : 0, tr = !u && !rr ? rad : 0, br = !d && !rr ? rad : 0, bl = !d && !l ? rad : 0;
      g.beginPath(); g.roundRect(x, y, s, s, [tl, tr, br, bl]);
      return { u, d, l, rr };
    };
    // stone body
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (kind(tx, ty) !== K.Stick) continue;
      shape(tx, ty, K.Stick);
      g.fillStyle = stone; g.fill();
    }
    // speckle texture
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (kind(tx, ty) !== K.Stick) continue;
      for (let i = 0; i < 3; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.18)';
        g.beginPath(); g.arc(tx * TILE + 6 + r() * 28, ty * TILE + 6 + r() * 28, 2 + r() * 5, 0, 6.28); g.fill();
      }
    }
    // rim light on exposed stone edges
    g.lineCap = 'round';
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (kind(tx, ty) !== K.Stick) continue;
      const open = (dx: number, dy: number) => { const k = kind(tx + dx, ty + dy); return k === K.Empty && !L.spikeAt.has((ty + dy) * L.cols + tx + dx) || L.spikeAt.has((ty + dy) * L.cols + tx + dx); };
      const x = tx * TILE, y = ty * TILE;
      const edge = (x1: number, y1: number, x2: number, y2: number, col: string, w: number, blur: number) => {
        g.save(); g.strokeStyle = col; g.lineWidth = w; g.shadowColor = '#ff2d4a'; g.shadowBlur = blur;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore();
      };
      const lOpen = open(-1, 0), rOpen = open(1, 0), uOpen = open(0, -1), dOpen = open(0, 1);
      const inL = uOpen && lOpen ? rad : 0, inR = uOpen && rOpen ? rad : 0;
      if (uOpen) edge(x + inL, y + 1.5, x + TILE - inR, y + 1.5, `rgba(${T.rim}, 0.85)`, 3, 10);
      if (lOpen) edge(x + 1.5, y + (uOpen ? rad : 0), x + 1.5, y + TILE - (dOpen ? rad : 0), `rgba(${T.rim}, 0.55)`, 2.5, 6);
      if (rOpen) edge(x + TILE - 1.5, y + (uOpen ? rad : 0), x + TILE - 1.5, y + TILE - (dOpen ? rad : 0), `rgba(${T.rim}, 0.55)`, 2.5, 6);
      if (dOpen) edge(x + (lOpen ? rad : 0), y + TILE - 1.5, x + TILE - (rOpen ? rad : 0), y + TILE - 1.5, 'rgba(200, 50, 70, 0.45)', 2, 0);
      if (uOpen && lOpen) { g.save(); g.strokeStyle = `rgba(${T.rim}, 0.7)`; g.lineWidth = 3; g.shadowColor = T.rimGlow; g.shadowBlur = 8; g.beginPath(); g.arc(x + rad, y + rad, rad - 1.5, Math.PI, Math.PI * 1.5); g.stroke(); g.restore(); }
      if (uOpen && rOpen) { g.save(); g.strokeStyle = `rgba(${T.rim}, 0.7)`; g.lineWidth = 3; g.shadowColor = T.rimGlow; g.shadowBlur = 8; g.beginPath(); g.arc(x + TILE - rad, y + rad, rad - 1.5, Math.PI * 1.5, Math.PI * 2); g.stroke(); g.restore(); }
    }
    // glass: merge into rectangles (greedy) and draw each as one rounded pane
    const used = new Uint8Array(L.cols * L.rows);
    for (let ty = 0; ty < L.rows; ty++) for (let tx = 0; tx < L.cols; tx++) {
      if (kind(tx, ty) !== K.Slick || used[ty * L.cols + tx]) continue;
      let w = 1; while (kind(tx + w, ty) === K.Slick && !used[ty * L.cols + tx + w]) w++;
      let h = 1;
      const rowOk = (y: number) => { for (let i = 0; i < w; i++) if (kind(tx + i, y) !== K.Slick || used[y * L.cols + tx + i]) return false; return true; };
      while (rowOk(ty + h)) h++;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(ty + j) * L.cols + tx + i] = 1;
      const x = tx * TILE + 2, y = ty * TILE + 2, pw = w * TILE - 4, ph = h * TILE - 4;
      const gr = g.createLinearGradient(x, y, x + pw, y + ph);
      gr.addColorStop(0, 'rgba(160, 230, 255, 0.34)'); gr.addColorStop(1, 'rgba(70, 120, 210, 0.16)');
      g.save();
      g.beginPath(); g.roundRect(x, y, pw, ph, 12);
      g.fillStyle = gr; g.fill();
      g.strokeStyle = 'rgba(200, 245, 255, 0.9)'; g.lineWidth = 2; g.shadowColor = '#7fdcff'; g.shadowBlur = 12; g.stroke();
      g.shadowBlur = 0;
      g.clip();
      g.strokeStyle = 'rgba(255, 255, 255, 0.2)'; g.lineCap = 'round';
      const len = Math.max(pw, ph);
      for (let k = 0; k < len; k += 120) {
        const ox = pw >= ph ? x + k + 20 : x, oy = pw >= ph ? y : y + k + 20;
        g.lineWidth = 6; g.beginPath(); g.moveTo(ox, oy + Math.min(ph, 60)); g.lineTo(ox + Math.min(pw, 60), oy); g.stroke();
        g.lineWidth = 2; g.beginPath(); g.moveTo(ox + 14, oy + Math.min(ph, 60) + 6); g.lineTo(ox + Math.min(pw, 60) + 12, oy + 4); g.stroke();
      }
      g.restore();
    }
    // thorns
    for (const sp of L.spikes) {
      const x = sp.tx * TILE, y = sp.ty * TILE;
      g.save();
      g.translate(x + TILE / 2, y + TILE / 2);
      g.rotate({ up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[sp.dir]);
      // base
      g.fillStyle = '#1a0d12';
      g.beginPath(); g.roundRect(-TILE / 2, TILE / 2 - 8, TILE, 8, 3); g.fill();
      for (let i = 0; i < 3; i++) {
        const bx = -TILE / 2 + 2 + i * 12, w = 12, h = 22 + (i === 1 ? 4 : 0);
        const gr = g.createLinearGradient(0, TILE / 2, 0, TILE / 2 - h);
        gr.addColorStop(0, '#5a4a55'); gr.addColorStop(0.6, '#d8cfd9'); gr.addColorStop(1, '#ff5468');
        g.fillStyle = gr; g.shadowColor = '#ff2d4a'; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(bx, TILE / 2 - 6); g.quadraticCurveTo(bx + w * 0.35, TILE / 2 - h * 0.5, bx + w / 2, TILE / 2 - h);
        g.quadraticCurveTo(bx + w * 0.65, TILE / 2 - h * 0.5, bx + w, TILE / 2 - 6); g.closePath(); g.fill();
      }
      g.restore();
    }
    return c;
  }

  // ---------- effects ----------
  burst(x: number, y: number, n: number, color: string, speed = 200, size = 3, grav = 600, glow = false) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      const life = 0.4 + Math.random() * 0.5;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: size * (0.5 + Math.random()), color, grav, glow });
    }
  }
  onStick(s: Sim) {
    this.squash = 1; this.squashNx = s.nx; this.squashNy = s.ny;
    for (let i = 0; i < 8; i++) {
      const tx = -s.ny, ty = s.nx, side = Math.random() < 0.5 ? -1 : 1, v = 60 + Math.random() * 120;
      const life = 0.35 + Math.random() * 0.3;
      this.parts.push({ x: s.x - s.nx * R, y: s.y - s.ny * R, vx: tx * v * side + s.nx * 40, vy: ty * v * side + s.ny * 40, life, max: life, size: 2 + Math.random() * 2, color: '#ff5a6e', grav: 200 });
    }
  }
  onDie(s: Sim) {
    this.shake = 0.45; this.flash = 0.5;
    this.burst(s.x, s.y, 34, '#0d0810', 380, 6, 900);
    this.burst(s.x, s.y, 18, '#ff3a52', 300, 3, 700, true);
  }
  onWin(L: Level) { this.burst(L.goal.x, L.goal.y, 60, '#ffd27a', 420, 3.5, 120, true); }
  onGlint(x: number, y: number) { this.burst(x, y, 20, '#ffe08a', 240, 2.5, 100, true); }

  // ---------- frame ----------
  draw(sim: Sim | null, dt: number, aim: Aim | null) {
    const g = this.g, L = this.L;
    this.time += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSky(g);
    if (!L || !sim || !this.levelCv) { this.drawMotes(g, dt, 0, 0); this.drawVignette(g); return; }

    if (this.introT > 0) this.introT = Math.max(0, this.introT - dt);
    const want = this.viewScale(this.peek);
    const s = this.introT > 0.5 ? this.fitScale() : want;
    this.follow(sim, 1 - Math.exp(-dt * (this.introT > 0 ? 3 : 7)), s);

    const sh = this.shake > 0 ? this.shake * 14 : 0;
    this.shake = Math.max(0, this.shake - dt);
    const cx = this.W / 2 - this.cam.x * this.cam.s + (Math.random() - 0.5) * sh;
    const cy = 54 + (this.H - 60) / 2 - this.cam.y * this.cam.s + (Math.random() - 0.5) * sh;
    this.drawMotes(g, dt, this.cam.x, this.cam.y);

    g.save();
    g.translate(cx, cy); g.scale(this.cam.s, this.cam.s);
    // room glow behind the level
    const rg = g.createRadialGradient(L.W / 2, L.H * 0.4, 50, L.W / 2, L.H * 0.4, Math.max(L.W, L.H) * 0.8);
    rg.addColorStop(0, this.theme.room); rg.addColorStop(1, 'rgba(20, 5, 12, 0.0)');
    g.fillStyle = rg; g.fillRect(0, 0, L.W, L.H);
    g.drawImage(this.levelCv, 0, 0, L.W, L.H);

    const t = sim.t;
    this.drawMovers(g, L, t);
    this.drawPortals(g, L);
    this.drawGoal(g, L);
    this.drawGlints(g, L, sim);
    this.drawEnemies(g, L, t, sim);
    if (aim) this.drawAim(g, sim, aim);
    if (sim.mode === 'air' && Math.hypot(sim.vx, sim.vy) > 380) {
      // flight trail: ink wisps and red sparks
      const life = 0.35;
      this.parts.push({ x: sim.x + (Math.random() - 0.5) * 6, y: sim.y + (Math.random() - 0.5) * 6, vx: -sim.vx * 0.05, vy: -sim.vy * 0.05, life, max: life, size: 5, color: 'rgba(20, 10, 22, 0.9)', grav: 0 });
      if (Math.random() < 0.5) this.parts.push({ x: sim.x, y: sim.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, life: 0.3, max: 0.3, size: 1.8, color: '#ff5a6e', grav: 0, glow: true });
    }
    this.drawParticles(g, dt);
    if (sim.mode !== 'dead') this.drawKibo(g, sim, dt, aim);
    g.restore();
    if (this.drag && aim) {
      const { sx, sy, x, y } = this.drag;
      g.save();
      g.strokeStyle = 'rgba(255, 90, 110, 0.5)'; g.lineWidth = 3; g.setLineDash([6, 8]); g.lineCap = 'round';
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(255, 255, 255, 0.35)'; g.lineWidth = 2;
      g.beginPath(); g.arc(sx, sy, 14, 0, 6.28); g.stroke();
      g.fillStyle = aim.power > 0.85 ? '#ffd166' : '#ff4d63'; g.shadowColor = g.fillStyle; g.shadowBlur = 12;
      g.beginPath(); g.arc(x, y, 9, 0, 6.28); g.fill();
      g.restore();
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      g.fillStyle = `rgba(255, 30, 60, ${this.flash * 0.5})`; g.fillRect(0, 0, this.W, this.H);
    }
    this.drawVignette(g);
  }

  private drawSky(g: CanvasRenderingContext2D) {
    const { W, H } = this;
    const sky = g.createLinearGradient(0, 0, 0, H);
    const T = this.theme;
    sky.addColorStop(0, T.sky[0]); sky.addColorStop(0.55, T.sky[1]); sky.addColorStop(1, T.sky[2]);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // blood moon
    const mx = W * 0.78 - this.cam.x * 0.02, my = H * 0.2 - this.cam.y * 0.02, mr = Math.min(W, H) * 0.11;
    const halo = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 4);
    halo.addColorStop(0, T.halo); halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = halo; g.fillRect(0, 0, W, H);
    const moon = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    moon.addColorStop(0, T.moon[0]); moon.addColorStop(0.6, T.moon[1]); moon.addColorStop(1, T.moon[2]);
    g.fillStyle = moon; g.beginPath(); g.arc(mx, my, mr, 0, 6.28); g.fill();
    if (T.crack) {
      // the rift: a jagged glowing tear across the moon
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath();
      const pts = [[-0.95, -0.55], [-0.45, -0.2], [-0.6, 0.12], [0.08, 0.3], [-0.08, 0.55], [0.7, 0.8]];
      pts.forEach(([px, py], k) => { const x = mx + px * mr, y = my + py * mr; k ? g.lineTo(x, y) : g.moveTo(x, y); });
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 2);
      g.strokeStyle = `rgba(95, 240, 255, ${0.25 * pulse})`; g.lineWidth = 14; g.stroke();
      g.strokeStyle = `rgba(150, 250, 255, ${0.55 * pulse})`; g.lineWidth = 6; g.stroke();
      g.strokeStyle = '#f2feff'; g.lineWidth = 2; g.stroke();
      g.restore();
    }
    // parallax spires
    this.skyLayers.forEach((layer, i) => {
      const f = 0.05 + i * 0.07;
      const sc = Math.max(H / 700, 0.6) * (0.9 + i * 0.15);
      const lw = layer.width * sc, lh = layer.height * sc;
      let ox = -((this.cam.x * f) % lw); if (ox > 0) ox -= lw;
      const oy = H - lh + 40 * (i + 1) - this.cam.y * f * 0.3 + 60;
      for (let x = ox; x < W; x += lw) g.drawImage(layer, x, oy, lw, lh);
    });
    // low fog
    const fog = g.createLinearGradient(0, H * 0.6, 0, H);
    fog.addColorStop(0, 'rgba(0, 0, 0, 0)'); fog.addColorStop(1, T.fog);
    g.fillStyle = fog; g.fillRect(0, H * 0.6, W, H * 0.4);
  }

  private drawMotes(g: CanvasRenderingContext2D, dt: number, camX: number, camY: number) {
    const { W, H } = this;
    for (const m of this.motes) {
      m.y -= dt * 0.012 * m.z; m.p += dt;
      if (m.y < -0.05) m.y += 1.1;
      const x = ((m.x * W - camX * m.z * 0.15 + Math.sin(m.p * 0.7) * 12) % W + W) % W;
      const y = ((m.y * H - camY * m.z * 0.1) % H + H) % H;
      g.fillStyle = this.theme.mote(m.z, 0.15 + 0.35 * m.z * (0.6 + 0.4 * Math.sin(m.p * 2)));
      g.beginPath(); g.arc(x, y, m.s * m.z, 0, 6.28); g.fill();
    }
  }

  private drawVignette(g: CanvasRenderingContext2D) {
    if (!this.vignette) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 512;
      const vg = c.getContext('2d')!;
      const gr = vg.createRadialGradient(256, 256, 140, 256, 256, 370);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.6)');
      vg.fillStyle = gr; vg.fillRect(0, 0, 512, 512);
      this.vignette = c;
    }
    g.drawImage(this.vignette, 0, 0, this.W, this.H);
  }

  private drawMovers(g: CanvasRenderingContext2D, L: Level, t: number) {
    for (const m of L.movers) {
      // track
      g.save();
      g.strokeStyle = m.slick ? 'rgba(150, 220, 255, 0.22)' : 'rgba(255, 180, 90, 0.22)';
      g.lineWidth = 3; g.setLineDash([2, 10]); g.lineCap = 'round';
      g.beginPath(); g.moveTo(m.bx + m.w / 2, m.by + m.h / 2); g.lineTo(m.bx + m.dx + m.w / 2, m.by + m.dy + m.h / 2); g.stroke();
      g.setLineDash([]);
      g.fillStyle = m.slick ? 'rgba(150, 220, 255, 0.4)' : 'rgba(255, 180, 90, 0.4)';
      for (const [px, py] of [[m.bx, m.by], [m.bx + m.dx, m.by + m.dy]]) { g.beginPath(); g.arc(px + m.w / 2, py + m.h / 2, 4, 0, 6.28); g.fill(); }
      const p = moverPos(m, t);
      if (m.slick) {
        const gr = g.createLinearGradient(p.x, p.y, p.x + m.w, p.y + m.h);
        gr.addColorStop(0, 'rgba(150, 225, 255, 0.4)'); gr.addColorStop(1, 'rgba(70, 120, 200, 0.2)');
        g.fillStyle = gr; g.shadowColor = '#7fdcff'; g.shadowBlur = 14;
        g.beginPath(); g.roundRect(p.x + 1, p.y + 1, m.w - 2, m.h - 2, 12); g.fill();
        g.strokeStyle = 'rgba(200, 245, 255, 0.9)'; g.lineWidth = 2; g.stroke();
      } else {
        const gr = g.createLinearGradient(0, p.y, 0, p.y + m.h);
        gr.addColorStop(0, '#3a2228'); gr.addColorStop(1, '#1b0e13');
        g.fillStyle = gr; g.shadowColor = '#ffae4a'; g.shadowBlur = 16;
        g.beginPath(); g.roundRect(p.x, p.y, m.w, m.h, 13); g.fill();
        g.shadowBlur = 8; g.strokeStyle = 'rgba(255, 190, 100, 0.9)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(p.x + 12, p.y + 1.5); g.lineTo(p.x + m.w - 12, p.y + 1.5); g.stroke();
        // rivets
        g.shadowBlur = 0; g.fillStyle = 'rgba(255, 190, 100, 0.55)';
        for (let x = p.x + 20; x < p.x + m.w - 10; x += 40) { g.beginPath(); g.arc(x, p.y + m.h / 2 + 3, 2.5, 0, 6.28); g.fill(); }
      }
      g.restore();
    }
  }

  onWarp(L: Level, s: Sim) {
    const exit = L.portals[s.warpLock], from = L.portals[exit.pair];
    const col = exit.pair < 2 && s.warpLock < 2 ? '#5ff0e0' : '#c58bff';
    this.burst(from.x, from.y, 18, col, 220, 2.5, 0, true);
    this.burst(exit.x, exit.y, 22, col, 260, 2.5, 0, true);
  }

  private drawPortals(g: CanvasRenderingContext2D, L: Level) {
    const t = this.time;
    L.portals.forEach((p, i) => {
      const teal = i < 2;
      const c1 = teal ? '95, 240, 224' : '197, 139, 255';
      g.save(); g.translate(p.x, p.y);
      const glow = g.createRadialGradient(0, 0, 4, 0, 0, 52);
      glow.addColorStop(0, `rgba(${c1}, 0.45)`); glow.addColorStop(1, `rgba(${c1}, 0)`);
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 52, 0, 6.28); g.fill();
      // dark core with an inward spiral
      const core = g.createRadialGradient(0, 0, 2, 0, 0, 18);
      core.addColorStop(0, '#05020a'); core.addColorStop(0.75, '#140a26'); core.addColorStop(1, `rgba(${c1}, 0.6)`);
      g.fillStyle = core; g.beginPath(); g.arc(0, 0, 18, 0, 6.28); g.fill();
      g.lineCap = 'round'; g.shadowColor = `rgb(${c1})`; g.shadowBlur = 14;
      const dir = i % 2 ? -1 : 1;
      for (let k = 0; k < 3; k++) {
        const a = t * 2.2 * dir + k * 2.094;
        g.strokeStyle = `rgba(${c1}, 0.85)`; g.lineWidth = 2;
        g.beginPath();
        for (let u = 0; u <= 1.001; u += 0.1) { const rr = 4 + 13 * u, aa = a + u * 2.4 * dir; u ? g.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr) : g.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
        g.stroke();
      }
      g.strokeStyle = `rgb(${c1})`; g.lineWidth = 3.5;
      g.beginPath(); g.arc(0, 0, 20 + Math.sin(t * 3 + i) * 1.2, 0, 6.28); g.stroke();
      g.lineWidth = 2; g.setLineDash([3, 9]); g.lineDashOffset = -t * 30 * dir;
      g.beginPath(); g.arc(0, 0, 27, 0, 6.28); g.stroke(); g.setLineDash([]);
      g.restore();
    });
  }

  private drawGoal(g: CanvasRenderingContext2D, L: Level) {
    const { x, y } = L.goal, t = this.time;
    g.save(); g.translate(x, y);
    const glow = g.createRadialGradient(0, 0, 4, 0, 0, 70);
    glow.addColorStop(0, 'rgba(255, 220, 140, 0.55)'); glow.addColorStop(1, 'rgba(255, 120, 60, 0)');
    g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 70, 0, 6.28); g.fill();
    const core = g.createRadialGradient(0, 0, 2, 0, 0, 20);
    core.addColorStop(0, '#fff6dc'); core.addColorStop(0.5, '#ffcc6a'); core.addColorStop(1, 'rgba(255, 120, 60, 0.15)');
    g.fillStyle = core; g.beginPath(); g.arc(0, 0, 20, 0, 6.28); g.fill();
    g.lineCap = 'round'; g.shadowColor = '#ffb347'; g.shadowBlur = 12;
    for (let i = 0; i < 3; i++) {
      const r = 22 + i * 7, a = t * (1.6 - i * 0.5) * (i % 2 ? -1 : 1) + i;
      g.strokeStyle = `rgba(255, ${230 - i * 40}, ${150 - i * 40}, ${0.9 - i * 0.22})`; g.lineWidth = 3 - i * 0.6;
      g.beginPath(); g.arc(0, 0, r, a, a + Math.PI * 1.2); g.stroke();
      g.beginPath(); g.arc(0, 0, r, a + Math.PI * 1.45, a + Math.PI * 1.75); g.stroke();
    }
    // inward sparks
    g.shadowBlur = 0;
    for (let i = 0; i < 8; i++) {
      const p = (t * 0.6 + i / 8) % 1, a = i * 2.4 + Math.floor(t * 0.6 + i / 8) * 1.3;
      const r = 50 * (1 - p);
      g.fillStyle = `rgba(255, 220, 150, ${p})`;
      g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 2, 0, 6.28); g.fill();
    }
    g.restore();
  }

  private drawGlints(g: CanvasRenderingContext2D, L: Level, sim: Sim) {
    const t = this.time;
    L.glints.forEach((p, i) => {
      if (sim.got & (1 << i)) return;
      const y = p.y + Math.sin(t * 2.4 + i) * 4, a = t * 1.5 + i;
      g.save(); g.translate(p.x, y);
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, 26);
      glow.addColorStop(0, 'rgba(255, 210, 120, 0.5)'); glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 26, 0, 6.28); g.fill();
      const w = 9 * Math.abs(Math.cos(a)) + 3;
      const gr = g.createLinearGradient(-w, -12, w, 12);
      gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.5, '#ffbf47'); gr.addColorStop(1, '#ff7b3a');
      g.fillStyle = gr; g.shadowColor = '#ffb347'; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(0, -13); g.lineTo(w, 0); g.lineTo(0, 13); g.lineTo(-w, 0); g.closePath(); g.fill();
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.moveTo(0, -13); g.lineTo(w * 0.5, -2); g.lineTo(0, 0); g.closePath(); g.fill();
      g.restore();
    });
  }

  private drawEnemies(g: CanvasRenderingContext2D, L: Level, t: number, sim: Sim) {
    L.enemies.forEach((e, i) => {
      const p = enemyPos(e, t);
      const tr = this.trail[i] ?? (this.trail[i] = []);
      tr.unshift(p); if (tr.length > 8) tr.pop();
      tr.forEach((q, j) => {
        if (!j) return;
        g.fillStyle = `rgba(170, 60, 255, ${0.12 * (1 - j / 8)})`;
        g.beginPath(); g.arc(q.x, q.y, ENEMY_R * (1 - j / 10), 0, 6.28); g.fill();
      });
      g.save(); g.translate(p.x, p.y);
      const pulse = 1 + Math.sin(this.time * 6 + i) * 0.06;
      // aura spikes
      g.rotate(this.time * 1.8 + i);
      g.fillStyle = '#3c1260'; g.shadowColor = '#b44dff'; g.shadowBlur = 16;
      g.beginPath();
      const n = 9;
      for (let k = 0; k < n * 2; k++) {
        const a = (k / (n * 2)) * Math.PI * 2, r = (k % 2 ? ENEMY_R : ENEMY_R + 8) * pulse;
        k ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fill();
      g.rotate(-(this.time * 1.8 + i));
      const body = g.createRadialGradient(-4, -4, 2, 0, 0, ENEMY_R);
      body.addColorStop(0, '#5a2386'); body.addColorStop(1, '#14061f');
      g.fillStyle = body; g.beginPath(); g.arc(0, 0, ENEMY_R - 1, 0, 6.28); g.fill();
      // eye tracks Kibo
      const dx = sim.x - p.x, dy = sim.y - p.y, d = Math.hypot(dx, dy) || 1;
      const ex = (dx / d) * 4, ey = (dy / d) * 4;
      g.shadowColor = '#ff4df0'; g.shadowBlur = 10;
      g.fillStyle = '#ffd6fb'; g.beginPath(); g.ellipse(ex, ey, 5.5, 4.5, 0, 0, 6.28); g.fill();
      g.fillStyle = '#ff2fd0'; g.beginPath(); g.arc(ex * 1.3, ey * 1.3, 2.4, 0, 6.28); g.fill();
      g.restore();
    });
  }

  private drawAim(g: CanvasRenderingContext2D, sim: Sim, aim: Aim) {
    const n = aim.pts.length;
    const k = 1 / Math.min(1, Math.max(0.45, this.cam.s));
    aim.pts.forEach((p, i) => {
      const f = 1 - i / Math.max(1, n);
      g.fillStyle = `rgba(255, ${200 - (1 - f) * 120}, ${190 - (1 - f) * 120}, ${0.25 + 0.7 * f})`;
      g.beginPath(); g.arc(p.x, p.y, (2 + 3 * f) * k, 0, 6.28); g.fill();
    });
    // power ring
    g.save();
    g.strokeStyle = 'rgba(255, 255, 255, 0.12)'; g.lineWidth = 4;
    g.beginPath(); g.arc(sim.x, sim.y, R + 10, 0, 6.28); g.stroke();
    g.strokeStyle = aim.power > 0.85 ? '#ffd166' : '#ff4d63'; g.shadowColor = g.strokeStyle; g.shadowBlur = 10;
    g.lineCap = 'round';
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
      g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, 6.28); g.fill();
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
  }

  private drawKibo(g: CanvasRenderingContext2D, s: Sim, dt: number, aim: Aim | null) {
    // scarf: a chain that trails behind
    const anchor = { x: s.x - 4, y: s.y - 2 };
    this.scarf[0] = anchor;
    for (let i = 1; i < this.scarf.length; i++) {
      const a = this.scarf[i - 1], b = this.scarf[i];
      b.y += (s.mode === 'air' ? 30 : 60) * dt; // droop
      b.x += Math.sin(this.time * 5 + i) * 0.4;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, L = 5.5;
      b.x = a.x + (dx / d) * Math.min(d, L); b.y = a.y + (dy / d) * Math.min(d, L);
    }
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 1; i < this.scarf.length; i++) {
      const a = this.scarf[i - 1], b = this.scarf[i], f = 1 - i / this.scarf.length;
      g.strokeStyle = `rgb(${200 + 55 * f}, ${30 + 20 * f}, ${50 + 20 * f})`; g.lineWidth = 3 + 5 * f;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.restore();

    this.squash = Math.max(0, this.squash - dt * 5);
    g.save(); g.translate(s.x, s.y);
    // body deformation: squash against a surface, stretch in flight
    let ang = 0, sx = 1, sy = 1;
    if (s.mode === 'air') {
      const sp = Math.hypot(s.vx, s.vy);
      ang = Math.atan2(s.vy, s.vx); sx = 1 + Math.min(0.3, sp / 3000); sy = 1 / sx;
    } else if (this.squash > 0) {
      ang = Math.atan2(this.squashNy, this.squashNx); sx = 1 - 0.3 * this.squash; sy = 1 + 0.2 * this.squash;
    } else if (s.mode === 'stuck') {
      ang = Math.atan2(s.ny, s.nx); const b = Math.sin(this.time * 3) * 0.03; sx = 0.94 + b; sy = 1.04 - b;
    }
    g.rotate(ang); g.scale(sx, sy); g.rotate(-ang);
    g.shadowColor = '#ff2d4a'; g.shadowBlur = 18;
    const body = g.createRadialGradient(-5, -6, 2, 0, 0, R);
    body.addColorStop(0, '#3a2a3c'); body.addColorStop(0.7, '#120b14'); body.addColorStop(1, '#070408');
    g.fillStyle = body; g.beginPath(); g.arc(0, 0, R, 0, 6.28); g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255, 80, 100, 0.65)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, R - 0.5, 0, 6.28); g.stroke();
    // headband knot
    g.fillStyle = '#ff3048';
    g.beginPath(); g.roundRect(-R + 1, -5, R * 2 - 2, 5, 2.5); g.fill();
    // eyes look where Kibo is going or aiming
    let lx = 0, ly = 0;
    if (aim) { lx = Math.cos(aim.angle); ly = Math.sin(aim.angle); }
    else if (s.mode === 'air') { const d = Math.hypot(s.vx, s.vy) || 1; lx = s.vx / d; ly = s.vy / d; }
    else { lx = s.nx * 0.6; ly = s.ny * 0.6; }
    const blink = (this.time % 3.7) < 0.12 ? 0.15 : 1;
    for (const side of [-1, 1]) {
      const ex = side * 5.5 + lx * 3, ey = 2 + ly * 2.5;
      g.fillStyle = '#ffffff'; g.shadowColor = '#ffffff'; g.shadowBlur = 6;
      g.beginPath(); g.ellipse(ex, ey, 3.6, 4.6 * blink, 0, 0, 6.28); g.fill();
      g.shadowBlur = 0; g.fillStyle = '#170a12';
      g.beginPath(); g.arc(ex + lx * 1.4, ey + ly * 1.6, 1.8 * blink, 0, 6.28); g.fill();
    }
    g.restore();
  }
}
