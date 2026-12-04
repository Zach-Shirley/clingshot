// Captures docs/screenshot.png from a running server. Usage: node scripts/shot.mjs <url>
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:5517/';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await p.goto(url); await p.waitForTimeout(1000);
await p.evaluate(() => window.__cling.start(13));
await p.waitForTimeout(1800);
await p.mouse.move(640, 360); await p.mouse.down(); await p.mouse.move(560, 450, { steps: 6 });
await p.waitForTimeout(400);
await p.screenshot({ path: 'docs/screenshot.png' });
await b.close();
