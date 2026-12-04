// Headless smoke test of a running build. Usage: node scripts/smoke.mjs <url>
// Plays level 1 from its saved solver route, checks the end card, saved progress, phone width,
// and an offline reload through the service worker.
import fs from 'node:fs';
import { chromium } from 'playwright';

const url = process.argv[2] || 'http://127.0.0.1:5518/';
const route = JSON.parse(fs.readFileSync('tests/routes/L01.json', 'utf8')).path;
const errors = [];
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) process.exitCode = 1; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(800);
ok(await page.isVisible('#menu'), 'menu shows');
await page.click('#play');
await page.waitForTimeout(500);
ok(await page.evaluate(() => window.__cling.screen) === 'play', 'Play starts level 1');
for (const a of route) {
  await page.waitForFunction(() => { const s = window.__cling.sim; return s && (s.mode === 'stuck' || s.mode === 'won' || (s.mode === 'slide' && s.vx === 0)); }, null, { timeout: 8000 });
  if (await page.evaluate(() => window.__cling.sim.mode) === 'won') break;
  await page.evaluate(([ang, p]) => window.__cling.launch(ang, p), [a.angle, a.power]);
  await page.waitForTimeout(100);
}
await page.waitForSelector('#end:not([hidden])', { timeout: 8000 }).catch(() => {});
ok(await page.isVisible('#end'), 'end card after reaching the gate');
const glints = await page.evaluate(() => window.__cling.save().best[0]?.glints);
ok(glints === 7, `all 3 glints saved (mask ${glints})`);
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(600);
ok((await page.textContent('#play')).includes('Level 2'), 'progress survives a reload (Continue · Level 2)');

// touch drag launches
await page.click('#play');
await page.waitForTimeout(400);
await page.mouse.move(640, 360); await page.mouse.down(); await page.mouse.move(560, 450, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__cling.sim.jumps) === 1, 'drag and release launches');
await page.waitForFunction(() => window.__cling.sim.mode === 'stuck', null, { timeout: 5000 }).catch(() => {});
await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150);
await page.keyboard.press('Space');
await page.waitForTimeout(200);
ok(await page.evaluate(() => window.__cling.sim.jumps) === 2, 'keyboard arrows + Space launches');

// phone width
const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
const pp = await phone.newPage();
await pp.goto(url, { waitUntil: 'load' });
await pp.waitForTimeout(500);
ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at 375px (menu)');
await pp.click('#play'); await pp.waitForTimeout(400);
ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#hud').getBoundingClientRect().right <= innerWidth), 'no sideways scroll at 375px (play)');
await pp.screenshot({ path: 'logs/phone.png' });

// world 2: play the first Rift level through its warp rings, then check the level select tabs
const r21 = JSON.parse(fs.readFileSync('tests/routes/L21.json', 'utf8')).path;
await page.evaluate(() => window.__cling.start(20));
await page.waitForTimeout(300);
let warped = 0;
for (const a of r21) {
  await page.waitForFunction(() => { const s = window.__cling.sim; return s && (s.mode === 'stuck' || s.mode === 'won' || (s.mode === 'slide' && s.vx === 0)); }, null, { timeout: 8000 });
  if (await page.evaluate(() => window.__cling.sim.mode) === 'won') break;
  await page.evaluate(([ang, p]) => window.__cling.launch(ang, p), [a.angle, a.power]);
  for (let k = 0; k < 20; k++) { await page.waitForTimeout(50); warped = Math.max(warped, await page.evaluate(() => window.__cling.sim.warps)); }
}
await page.waitForSelector('#end:not([hidden])', { timeout: 8000 }).catch(() => {});
ok(await page.isVisible('#end') && warped > 0, `Rift level 21 cleared through a warp ring (warps ${warped})`);
await page.click('#end-levels'); await page.waitForTimeout(300);
const tabs = await page.$$eval('.world-tab', els => els.map(e => e.textContent));
const cards = await page.$$eval('#level-grid .level', els => els.length);
const best21 = await page.$eval('#level-grid .level .bt', e => e.textContent);
ok(tabs.length === 2 && tabs[1].includes('Rift') && cards === 10 && /⏱ \d/.test(best21), `level select opens on the Rift: 2 tabs, 10 cards, best time on level 21 (${tabs.length}, ${cards}, "${best21}")`);
await pp.evaluate(() => { document.querySelector('#levels-btn')?.click(); });
await pp.goto(url, { waitUntil: 'load' }); await pp.waitForTimeout(400);
await pp.click('#levels-btn'); await pp.waitForTimeout(300);
ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.world-tab')].every(t => t.getBoundingClientRect().right <= innerWidth)), 'no sideways scroll at 375px (level select)');
await pp.screenshot({ path: 'logs/phone-levels.png' });

// offline
await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 }).catch(() => {});
await ctx.setOffline(true);
await page.reload({ waitUntil: 'load' }).catch(() => {});
await page.waitForTimeout(800);
ok(await page.isVisible('#menu').catch(() => false), 'loads offline from the service worker');
await ctx.setOffline(false);

ok(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await page.screenshot({ path: 'logs/desktop.png' });
await browser.close();
