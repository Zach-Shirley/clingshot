import './style.css';
import { DT, canLaunch, clampAim, launch, newSim, parseLevel, previewPath, step, type Level, type Sim } from './engine';
import { LEVELS, WORLDS } from './levels';
import { Renderer, type Aim } from './render';
import { getPrefs, setIntensity, setMusic, setSfx, setWorldMusic, sfx, unlock } from './audio';
import { load, record, starsFor, totalStars, useLevels, type Save } from './save';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const R = new Renderer(cv);
useLevels(LEVELS);
let save: Save = load();

type Screen = 'menu' | 'levels' | 'how' | 'play' | 'paused' | 'end';
let screen: Screen = 'menu';
let howFrom: Screen = 'menu';
let idx = 0;
let L: Level | null = null;
let sim: Sim | null = null;
let acc = 0;
let started = false, elapsed = 0;
let deadT = 0, wonT = 0;
let demo: Sim | null = null;
let aimNotch = -1;

// ---------- aiming ----------
const ptr = { active: false, id: -1, sx: 0, sy: 0, x: 0, y: 0 };
const kb = { angle: -Math.PI / 3, power: 0.6, shown: false, keys: new Set<string>() };
const maxDrag = () => Math.max(90, Math.min(220, Math.min(innerWidth, innerHeight) * 0.32));

function currentAim(): { angle: number; power: number } | null {
  if (!sim || !canLaunch(sim) || screen !== 'play') return null;
  if (ptr.active) {
    const dx = ptr.sx - ptr.x, dy = ptr.sy - ptr.y, d = Math.hypot(dx, dy);
    if (d < 14) return null;
    return { angle: Math.atan2(dy, dx), power: Math.min(1, d / maxDrag()) };
  }
  if (kb.shown) return { angle: kb.angle, power: kb.power };
  return null;
}

function doLaunch(angle: number, power: number) {
  if (!sim || !canLaunch(sim)) return;
  if (launch(sim, angle, power)) {
    if (!started) started = true;
    sfx('launch', power);
    hideHint();
    const d = clampAim(sim, angle); // keep keyboard aim pointing sensibly next time
    kb.angle = Math.atan2(d.dy, d.dx);
  }
}

cv.addEventListener('pointerdown', e => {
  unlock();
  if (screen !== 'play' || ptr.active) return;
  ptr.active = true; ptr.id = e.pointerId; ptr.sx = ptr.x = e.clientX; ptr.sy = ptr.y = e.clientY;
  kb.shown = false;
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (!ptr.active || e.pointerId !== ptr.id) return;
  ptr.x = e.clientX; ptr.y = e.clientY;
});
const endPtr = (e: PointerEvent, cancel: boolean) => {
  if (!ptr.active || e.pointerId !== ptr.id) return;
  ptr.x = e.clientX; ptr.y = e.clientY;
  const a = currentAim();
  ptr.active = false;
  if (!cancel && a) doLaunch(a.angle, a.power);
};
cv.addEventListener('pointerup', e => endPtr(e, false));
cv.addEventListener('pointercancel', e => endPtr(e, true));
cv.addEventListener('contextmenu', e => e.preventDefault());

addEventListener('keydown', e => {
  unlock();
  const k = e.key;
  if (screen === 'play') {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's', 'A', 'D', 'W', 'S'].includes(k)) {
      e.preventDefault();
      if (!kb.shown && sim && canLaunch(sim)) {
        kb.shown = true;
        // start the keyboard aim pointing away from the surface, angled up
        const up = Math.atan2(sim.ny - 0.9, sim.nx + (sim.nx === 0 ? 0.6 : 0));
        kb.angle = up;
      }
      kb.keys.add(k.toLowerCase());
    } else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (!kb.shown) { if (sim && canLaunch(sim)) { kb.shown = true; kb.angle = Math.atan2(sim.ny - 0.9, sim.nx + (sim.nx === 0 ? 0.6 : 0)); } }
      else { const a = currentAim(); if (a) doLaunch(a.angle, a.power); }
    } else if (k === 'r' || k === 'R') restartLevel();
    else if (k === 'Escape' || k === 'p' || k === 'P') pause();
    else if (k === 'z' || k === 'Z' || k === 'Tab') { e.preventDefault(); setPeek(true); }
  } else if (screen === 'paused' && (k === 'Escape' || k === 'p' || k === 'P')) resume();
  else if (screen === 'end' && k === 'Enter') { e.preventDefault(); $('end-primary').click(); }
  else if (screen === 'end' && (k === 'r' || k === 'R')) startLevel(idx);
  else if ((screen === 'levels' || screen === 'how') && k === 'Escape') show(howFrom === 'paused' && screen === 'how' ? 'paused' : 'menu');
});
addEventListener('keyup', e => {
  kb.keys.delete(e.key.toLowerCase());
  if (e.key === 'z' || e.key === 'Z' || e.key === 'Tab') setPeek(false);
});
addEventListener('blur', () => { kb.keys.clear(); if (screen === 'play') pause(); });

function setPeek(on: boolean) { R.peek = on; $('peek').classList.toggle('on', on); }
$('peek').addEventListener('click', () => setPeek(!R.peek));
$('restart-btn').addEventListener('click', () => restartLevel());
$('pause').addEventListener('click', () => pause());

// ---------- screens ----------
const overlays: Record<string, HTMLElement> = { menu: $('menu'), levels: $('levels'), how: $('how'), paused: $('paused'), end: $('end') };
function show(s: Screen) {
  screen = s;
  for (const [k, el] of Object.entries(overlays)) el.hidden = k !== s;
  $('hud').hidden = !(s === 'play' || s === 'paused' || s === 'end');
  setIntensity(s === 'play');
  if (s === 'menu') refreshMenu();
  if (s === 'levels') buildLevelGrid();
  const focus = overlays[s]?.querySelector<HTMLElement>('.btn.primary, .level.next, .btn');
  if (focus && matchMedia('(hover: hover)').matches) focus.focus({ preventScroll: true });
}

function refreshMenu() {
  const gl = Object.values(save.best).reduce((a, b) => a + popcount(b.glints), 0);
  $('stars-total').textContent = `★ ${totalStars(save)}/${LEVELS.length * 3} · ◆ ${gl}/${LEVELS.length * 3}`;
  const next = nextLevel();
  const anyCleared = Object.keys(save.best).length > 0;
  $('play').textContent = anyCleared ? `Continue · Level ${next + 1}` : 'Play';
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music));
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx));
}

const CHAPTERS = [[0, 'The Lower Steps'], [6, 'The Ice Halls'], [9, 'The Clockworks'], [13, 'The Shade Gardens'], [16, 'The Crown'],
  [20, 'First Rings'], [23, 'Rings and Ice'], [25, 'Rings in Motion'], [28, 'The Heart']] as const;
const RIFT_OPENS = 16; // world-1 clears that open the Rift, so one tough level never blocks the new world
const worldOf = (i: number) => Math.max(0, WORLDS.findIndex(w => i >= w.start && i < w.start + w.count));
const clearedIn = (w: number) => { let n = 0; for (let i = WORLDS[w].start; i < WORLDS[w].start + WORLDS[w].count; i++) if (save.best[i]) n++; return n; };
// Local dev builds open every level for play-testing; production unlocks them in order.
const DEV_UNLOCK = import.meta.env.DEV;
function isUnlocked(i: number) {
  if (DEV_UNLOCK) return true;
  if (i === 0 || save.best[i] || save.best[i - 1]) return true;
  const w = worldOf(i);
  return w > 0 && i === WORLDS[w].start && clearedIn(w - 1) >= RIFT_OPENS;
}
function lockReason(i: number) {
  const w = worldOf(i);
  if (w > 0 && i === WORLDS[w].start) return `Clear ${RIFT_OPENS} Spire levels (${clearedIn(w - 1)}/${RIFT_OPENS})`;
  return `Clear level ${i}`;
}
/** The level Continue goes to: the first open level not yet cleared, else the last open one. */
function nextLevel() {
  let last = 0;
  for (let i = 0; i < LEVELS.length; i++) if (isUnlocked(i)) { if (!save.best[i]) return i; last = i; }
  return last;
}
let gridWorld = -1;
function buildLevelGrid() {
  if (gridWorld < 0) gridWorld = worldOf(nextLevel());
  const tabs = $('world-tabs');
  tabs.innerHTML = '';
  WORLDS.forEach((w, wi) => {
    const t = document.createElement('button');
    t.type = 'button'; t.className = 'world-tab' + (wi === gridWorld ? ' on' : '');
    t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(wi === gridWorld));
    let st = 0;
    for (let i = w.start; i < w.start + w.count; i++) st += save.best[i]?.stars ?? 0;
    const open = isUnlocked(w.start);
    t.innerHTML = `<b>${open ? '' : '🔒 '}${w.name}</b><span>${open ? `★ ${st}/${w.count * 3} · ${clearedIn(wi)}/${w.count} cleared` : lockReason(w.start)}</span>`;
    t.addEventListener('click', () => { sfx('click'); gridWorld = wi; buildLevelGrid(); });
    tabs.appendChild(t);
  });
  $('levels').dataset.world = String(gridWorld);
  const grid = $('level-grid');
  grid.innerHTML = '';
  const W = WORLDS[gridWorld], nxt = nextLevel();
  for (let i = W.start; i < W.start + W.count; i++) {
    const def = LEVELS[i];
    const ch = CHAPTERS.find(c => c[0] === i);
    if (ch) { const lab = document.createElement('div'); lab.className = 'section-label'; lab.textContent = ch[1]; grid.appendChild(lab); }
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'level';
    const best = save.best[i];
    const locked = !isUnlocked(i);
    if (i === nxt && !best) b.classList.add('next');
    const st = best?.stars ?? 0;
    const gl = best ? popcount(best.glints) : 0;
    const rec = best ? `<em class="bt"><span class="${best.time <= def.parTime ? 'ok' : ''}">⏱ ${best.time.toFixed(1)}s</span><span class="${best.jumps <= def.parJumps ? 'ok' : ''}">↗ ${best.jumps}</span></em>` : `<em class="bt dim"><span>par ${def.parTime}s</span><span>par ${def.parJumps}</span></em>`;
    b.innerHTML = `<b>${i + 1}</b><span>${def.name}</span>` + (locked
      ? `<em class="lock">🔒 ${lockReason(i)}</em>`
      : `<em class="st">${'★'.repeat(st)}<i>${'★'.repeat(3 - st)}</i></em>${rec}<em class="gm"><u>◆</u> ${gl}/3</em>`);
    b.disabled = locked;
    b.setAttribute('aria-label', locked ? `Level ${i + 1}, locked` : `Level ${i + 1}, ${def.name}, ${st} of 3 stars` + (best ? `, best ${best.time.toFixed(1)} seconds, ${best.jumps} launches` : ''));
    b.addEventListener('click', () => { sfx('click'); startLevel(i); });
    grid.appendChild(b);
  }
}
const popcount = (n: number) => { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; };

$('play').addEventListener('click', () => { unlock(); sfx('click'); startLevel(nextLevel()); });
$('levels-btn').addEventListener('click', () => { unlock(); sfx('click'); gridWorld = -1; show('levels'); });
$('levels-back').addEventListener('click', () => show('menu'));
$('how-btn').addEventListener('click', () => { unlock(); howFrom = 'menu'; show('how'); });
$('how-close').addEventListener('click', () => show(howFrom));
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); refreshMenu(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); refreshMenu(); sfx('click'); });
$('resume').addEventListener('click', () => resume());
$('restart').addEventListener('click', () => { show('play'); restartLevel(); });
$('to-levels').addEventListener('click', () => { gridWorld = worldOf(idx); show('levels'); });
$('quit').addEventListener('click', () => { sim = null; show('menu'); startDemo(); });
$('end-retry').addEventListener('click', () => startLevel(idx));
$('end-levels').addEventListener('click', () => { gridWorld = worldOf(idx); show('levels'); });
$('end-primary').addEventListener('click', () => {
  sfx('click');
  if (idx + 1 < LEVELS.length && isUnlocked(idx + 1)) startLevel(idx + 1); else { gridWorld = -1; show('levels'); }
});

let shareText = '';
$('end-share').addEventListener('click', async () => {
  const shareUrl = location.href.split('#')[0];
  try {
    if (navigator.share) { await navigator.share({ title: 'Sticky Jump Ninja', text: shareText, url: shareUrl }); return; }
    await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
    $('end-share').textContent = '✓ Copied to clipboard';
  } catch { /* share cancelled */ }
});

function pause() { if (screen !== 'play') return; ptr.active = false; setPeek(false); show('paused'); }
function resume() { show('play'); }

// ---------- level flow ----------
let hintTimer = 0;
function showHint(text: string, ms = 6000) {
  const h = $('hint'); h.textContent = text; h.classList.add('show');
  clearTimeout(hintTimer); hintTimer = window.setTimeout(hideHint, ms);
}
function hideHint() { $('hint').classList.remove('show'); }
function banner(html: string) {
  const b = $('banner'); b.innerHTML = html; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

function startLevel(i: number, quiet = false) {
  idx = i;
  demo = null;
  L = parseLevel(LEVELS[i]);
  sim = newSim(L);
  acc = 0; started = false; elapsed = 0; deadT = 0; wonT = 0;
  ptr.active = false; kb.shown = false; setPeek(false);
  R.setWorld(worldOf(i)); setWorldMusic(worldOf(i));
  R.setLevel(L, sim, !quiet);
  $('lvl-num').textContent = String(i + 1);
  $('lvl-name').textContent = LEVELS[i].name;
  $('par-j').textContent = `/ ${LEVELS[i].parJumps}`;
  $('par-t').textContent = `/ ${LEVELS[i].parTime}s`;
  updateHud();
  show('play');
  if (!quiet) {
    const W = WORLDS[worldOf(i)];
    banner(i === W.start ? `<small>${W.name}</small>${LEVELS[i].name}` : `<small>Level ${i + 1}</small>${LEVELS[i].name}`);
    const portrait = innerHeight > innerWidth * 1.1;
    const hint = LEVELS[i].hint;
    if (hint) setTimeout(() => { if (sim && !started && screen === 'play' && idx === i) showHint(hint + (portrait ? ' Tip: turn your phone sideways to see the whole level, or tap ⤢.' : '')); }, 1300);
  }
}
function restartLevel() { if (L) startLevel(idx, true); }

function updateHud() {
  if (!sim || !L) return;
  $('jumps').textContent = String(sim.jumps);
  $('jumps').style.color = sim.jumps > LEVELS[idx].parJumps ? '#ff8a96' : '';
  $('time').textContent = elapsed.toFixed(1);
  $('time').style.color = elapsed > LEVELS[idx].parTime ? '#ff8a96' : '';
  const gems = $('gems');
  if (gems.childElementCount !== L.glints.length) gems.innerHTML = L.glints.map(() => '<i class="gem"></i>').join('');
  [...gems.children].forEach((g, i) => g.classList.toggle('on', !!(sim!.got & (1 << i))));
}

function finishLevel() {
  if (!sim || !L) return;
  const def = LEVELS[idx];
  const res = { jumps: sim.jumps, time: elapsed, glints: sim.got };
  const stars = starsFor(def, res);
  const prev = save.best[idx]?.stars ?? 0;
  const all = (1 << L.glints.length) - 1;
  const w = worldOf(idx), W = WORLDS[w];
  const last = idx === W.start + W.count - 1;
  const closedWorlds = WORLDS.filter(x => !isUnlocked(x.start));
  const prevBest = save.best[idx];
  save = record(save, idx, res, def);
  const opened = closedWorlds.find(x => isUnlocked(x.start));
  $('end-title').textContent = last ? (w === 0 ? 'You climbed the Spire!' : 'You crossed the Rift!') : stars === 3 ? 'Flawless!' : 'Gate reached!';
  $('end-stars').innerHTML = [0, 1, 2].map(k => k < stars ? `<span style="animation-delay:${0.15 + k * 0.18}s">★</span>` : `<i>★</i>`).join('');
  stars && [0, 1, 2].slice(0, stars).forEach(k => setTimeout(() => sfx('star', k), 150 + k * 180));
  const rule = (on: boolean, l: string, r: string, plain = false) => `<div class="rule${on ? ' on' : ''}${plain ? ' plain' : ''}"><span class="l">${l}</span><span>${r}</span></div>`;
  $('end-rules').innerHTML =
    rule(true, 'Gate reached', '') +
    rule(sim.jumps <= def.parJumps, `Launches ${sim.jumps}`, `par ${def.parJumps}`) +
    rule(elapsed <= def.parTime, `Time ${elapsed.toFixed(1)}s`, `par ${def.parTime}s`) +
    rule(sim.got === all, `◆ Glints ${popcount(sim.got)}/${L.glints.length}`, sim.got === all ? 'perfect clear!' : '', true) +
    (stars > prev && prev > 0 ? rule(true, 'New best', `${'★'.repeat(stars)}`, true) : '') +
    (prevBest && res.time < prevBest.time ? rule(true, 'Best time', `${res.time.toFixed(1)}s`, true) : '') +
    (opened ? rule(true, `${opened.name} is open!`, '', true) : '') +
    (last ? (() => { let st = 0; for (let i = W.start; i < W.start + W.count; i++) st += save.best[i]?.stars ?? 0; return rule(true, `${W.name} complete`, `★ ${st}/${W.count * 3}`, true); })() : '');
  if (last) { R.onWin(L); setTimeout(() => L && R.onWin(L), 350); }
  const hasNext = idx + 1 < LEVELS.length && isUnlocked(idx + 1);
  $('end-primary').textContent = hasNext ? (last ? `Enter ${WORLDS[w + 1].name}` : 'Next level') : 'Back to levels';
  shareText = `I cleared level ${idx + 1} (${def.name}) of Sticky Jump Ninja with ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} in ${sim.jumps} launches and ${elapsed.toFixed(1)}s. Can you beat it?`;
  $('end-share').textContent = '↗ Share my run';
  show('end');
}

// ---------- loop ----------
let lastT = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (sim && L && screen === 'play') {
    // keyboard aim
    if (kb.shown && kb.keys.size) {
      const k = kb.keys;
      const turn = (k.has('arrowleft') || k.has('a') ? -1 : 0) + (k.has('arrowright') || k.has('d') ? 1 : 0);
      const pw = (k.has('arrowup') || k.has('w') ? 1 : 0) + (k.has('arrowdown') || k.has('s') ? -1 : 0);
      kb.angle += turn * dt * 2.4;
      kb.power = Math.min(1, Math.max(0.2, kb.power + pw * dt * 0.8));
    }
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      step(sim);
      if (started && sim.mode !== 'won' && sim.mode !== 'dead') elapsed += DT;
      handleEvents();
    }
    if (sim.mode === 'dead') { deadT += dt; if (deadT > 0.75) restartLevel(); }
    if (sim.mode === 'won') { wonT += dt; if (wonT > 0.9 && screen === 'play') finishLevel(); }
    updateHud();
  } else if (demo && screen !== 'play') {
    runDemo(dt);
  }
  const a = screen === 'play' ? currentAim() : null;
  let aim: Aim | null = null;
  if (a && sim) {
    const d = clampAim(sim, a.angle);
    aim = { angle: Math.atan2(d.dy, d.dx), power: a.power, pts: previewPath(sim, a.angle, a.power) };
    const notch = Math.floor(a.power * 8); // soft tick as the power crosses each eighth
    if (notch !== aimNotch) { if (aimNotch >= 0) sfx('aim', a.power); aimNotch = notch; }
  } else aimNotch = -1;
  R.drag = ptr.active ? { sx: ptr.sx, sy: ptr.sy, x: ptr.x, y: ptr.y } : null;
  R.draw(sim ?? demo, dt, aim);
  requestAnimationFrame(frame);
}

function handleEvents() {
  if (!sim) return;
  for (const ev of sim.events) {
    if (ev === 'stick') { sfx('stick'); R.onStick(sim); }
    else if (ev === 'bounce') sfx('bounce');
    else if (ev === 'land-slick') sfx('bounce');
    else if (ev === 'warp') { sfx('warp'); R.onWarp(sim.L, sim); }
    else if (ev === 'glint') { sfx('glint'); R.onGlint(sim.x, sim.y); }
    else if (ev === 'die') { sfx('die'); R.onDie(sim); banner(sim.deathCause === 'fall' ? 'Oops! Fell in' : sim.deathCause === 'shade' ? 'Caught by a shade!' : 'Ouch, spikes!'); }
    else if (ev === 'win') { sfx('win'); R.onWin(sim.L); }
  }
  sim.events.length = 0;
}

// Menu backdrop: level 1 with Kibo hopping about on its own.
let demoT = 0;
function startDemo() {
  const l = parseLevel(LEVELS[0]);
  demo = newSim(l); demoT = 0;
  R.setWorld(0); setWorldMusic(0);
  R.setLevel(l, demo);
  R.peek = true;
}
function runDemo(dt: number) {
  if (!demo) return;
  for (let t = 0; t < dt; t += DT) step(demo);
  demo.events.length = 0;
  demoT += dt;
  if (demo.mode === 'dead' || demo.mode === 'won') { startDemo(); return; }
  if (canLaunch(demo) && demoT > 1.6) {
    demoT = 0;
    const a = Math.atan2(demo.ny, demo.nx) + (Math.random() - 0.5) * 1.6;
    launch(demo, a, 0.45 + Math.random() * 0.4);
  }
}

addEventListener('resize', () => R.resize());
startDemo();
show('menu');
requestAnimationFrame(frame);

// Test hook for automated play-tests.
(window as unknown as { __cling: unknown }).__cling = {
  get sim() { return sim; }, get screen() { return screen; }, start: (i: number) => startLevel(i, true),
  launch: (angle: number, power: number) => doLaunch(angle, power), levels: LEVELS.length, save: () => save,
};

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
