// Takes the handbook's pictures from the real app, on a computer and on a phone, and records where each numbered mark
// sits. Writes app/guide/<id>-d.webp, app/guide/<id>-m.webp and app/guide/shots.json.
// Run after a build with sample data: npm run build && npm run sample && npm run guide:shots
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAPTERS } from '../src/app/guide-content.ts';
import { startMailer, buildState } from './guide-state.mjs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'app', 'guide');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
const PORT = 4197;
const BASE = 'http://localhost:' + PORT + '/';
const ONLY = process.env.GUIDE_ONLY ? process.env.GUIDE_ONLY.split(',') : null;

const shots = [];
for (const c of CHAPTERS) for (const s of c.sections) for (const b of s.blocks) if (b.shot) shots.push(b.shot);
const want = (s) => !ONLY || ONLY.includes(s.id);
const DEVICES = [
  { v: 'd', width: 1280, height: 860, scale: 1, mobile: false },
  { v: 'm', width: 390, height: 844, scale: 2, mobile: true },
];

const app = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { cwd: root, stdio: 'ignore' });
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(BASE + 'data/meta.json')).ok) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 150));
}
const manifestFile = path.join(OUT, 'shots.json');
const manifest = fs.existsSync(manifestFile) && ONLY ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { v: '', shots: {} };
const browser = await chromium.launch();
const problems = [];

async function capture(page, shot, dev) {
  if (dev.mobile ? shot.phone === false : shot.desktop === false) return;
  if (!want(shot)) return;
  const focusSel = dev.mobile ? shot.phoneFocus || shot.focus : shot.focus;
  // Pages are taken in a tall window, so the picture can grow to show every mark.
  const CAP = dev.mobile ? 2000 : 1600;
  const tall = shot.tall || (focusSel ? dev.height : CAP);
  await page.setViewportSize({ width: dev.width, height: tall });
  await page.waitForTimeout(500);
  const focus = focusSel;
  let clip;
  if (focus) {
    const el = page.locator(focus).first();
    await el.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => window.scrollBy(0, -12));
    await page.waitForTimeout(250);
    const b = await el.boundingBox();
    if (!b) {
      problems.push(shot.id + '/' + dev.v + ': focus ' + focus + ' not found');
      return;
    }
    const pad = b.x < 4 ? 0 : 10;
    const x = Math.max(0, b.x - pad);
    const y = Math.max(0, b.y - pad);
    clip = { x, y, width: Math.min(dev.width - x, b.width + pad * 2), height: Math.min(tall - y, b.height + pad * 2) };
  } else {
    await page.evaluate(() => window.scrollTo(0, 0));
    if (shot.from) {
      const top = await page.locator(shot.from).first().evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
      await page.evaluate((y) => window.scrollTo(0, y - 12), top);
    }
    await page.waitForTimeout(300);
    // A picture that starts further down starts just above that part, wherever the scroll could take it.
    let y = 0;
    if (shot.from) {
      const fb = await page.locator(shot.from).first().boundingBox();
      if (fb) y = Math.max(0, Math.floor(fb.y - 12));
    }
    let x = 0;
    if (!dev.mobile && !shot.full) {
      const v = await page.locator('.view').first().boundingBox();
      x = v ? Math.max(0, Math.floor(v.x - 20)) : 0;
    }
    // As tall as asked, and tall enough for every mark.
    let bottom = Math.min(tall, y + (shot.height || (dev.mobile ? dev.height : 760)));
    for (const m of shot.marks) {
      if (dev.mobile ? m.phone === false : m.desktop === false) continue;
      const sel = (dev.mobile && typeof m.phone === 'string' && m.phone) || m.sel;
      try {
        const loc = page.locator(sel);
        const n = await loc.count();
        for (let i = 0; i < Math.min(n, 12); i++) {
          if (!(await loc.nth(i).isVisible())) continue;
          const b = await loc.nth(i).boundingBox();
          if (b) bottom = Math.max(bottom, Math.min(tall, b.y + Math.min(b.height, 400) + 24));
          break;
        }
      } catch {
        /* reported below */
      }
    }
    clip = { x, y, width: dev.width - x, height: bottom - y };
  }
  clip = { x: Math.round(clip.x), y: Math.round(clip.y), width: Math.round(clip.width), height: Math.round(clip.height) };
  const marks = [];
  for (const m of shot.marks) {
    const skip = dev.mobile ? m.phone === false : m.desktop === false;
    if (skip) {
      marks.push(null);
      continue;
    }
    const sel = (dev.mobile && typeof m.phone === 'string' && m.phone) || m.sel;
    let box = null;
    try {
      const loc = page.locator(sel);
      const n = await loc.count();
      for (let i = 0; i < Math.min(n, 12) && !box; i++) {
        const it = loc.nth(i);
        if (await it.isVisible()) box = await it.boundingBox();
      }
    } catch {
      box = null;
    }
    if (!box) {
      problems.push(shot.id + '/' + dev.v + ': mark "' + m.title + '" not found (' + sel + ')');
      marks.push(null);
      continue;
    }
    // The part of it inside the picture.
    const x1 = Math.max(box.x, clip.x);
    const y1 = Math.max(box.y, clip.y);
    const x2 = Math.min(box.x + box.width, clip.x + clip.width);
    const y2 = Math.min(box.y + box.height, clip.y + clip.height);
    if (x2 - x1 < 8 || y2 - y1 < 8) {
      problems.push(shot.id + '/' + dev.v + ': mark "' + m.title + '" is outside the picture');
      marks.push(null);
      continue;
    }
    marks.push({ x: Math.round(x1 - clip.x), y: Math.round(y1 - clip.y), w: Math.round(x2 - x1), h: Math.round(y2 - y1) });
  }
  const png = path.join(TMP, shot.id + '-' + dev.v + '.png');
  await page.screenshot({ path: png, clip });
  manifest.shots[shot.id] = manifest.shots[shot.id] || {};
  manifest.shots[shot.id][dev.v] = { w: clip.width, h: clip.height, marks };
  await page.setViewportSize({ width: dev.width, height: dev.height });
  console.log('  ' + shot.id + '-' + dev.v + ' ' + clip.width + 'x' + clip.height + ', ' + marks.filter(Boolean).length + ' of ' + shot.marks.length + ' marks');
}

const SETUPS = {
  async jobDetail(page, dev, state, shot) {
    await page.waitForSelector('.job-list .jcard', { timeout: 10000 });
    // On a phone the open job covers the list, so the list picture stays closed.
    if (dev.mobile && shot && shot.id === 'jobs') return page.waitForTimeout(600);
    await page.click('.job-list .jcard');
    await page.waitForSelector(dev.mobile ? '.sheet .dh-actions' : '.jobs-pane .dh-actions', { timeout: 8000 });
    await page.waitForTimeout(900);
  },
  async filters(page) {
    await page.waitForSelector('.filter-btn', { timeout: 10000 });
    await page.click('.filter-btn');
    await page.waitForSelector('.sheet', { timeout: 5000 });
    await page.waitForTimeout(500);
  },
  async kit(page, dev, state) {
    await page.goto(BASE + '#/studio?v=' + state.vid);
    await page.waitForSelector('.kit-head', { timeout: 10000 });
    if (dev.mobile) await page.click('.kit-tabs .seg[data-pane="cv"]');
    await page.waitForTimeout(900);
  },
  async replies(page) {
    await page.waitForSelector('.ox-mails', { timeout: 8000 });
    await page.click('.ox-mails .chip:has-text("Replies")');
    await page.waitForTimeout(400);
  },
};
const DURING = new Set(['first', 'setup', 'compose', 'practice']);

try {
  for (const dev of DEVICES) {
    console.log(dev.mobile ? 'Phone' : 'Computer');
    const mailer = await startMailer();
    const ctx = await browser.newContext({ viewport: { width: dev.width, height: dev.height }, deviceScaleFactor: dev.scale, isMobile: dev.mobile, hasTouch: dev.mobile, timezoneId: 'Asia/Kolkata', colorScheme: 'light', locale: 'en-IN' });
    await ctx.route('**/cloud.json', (r) => r.fulfill({ status: 404, body: '' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push('page error: ' + e.message));
    const hooks = {};
    for (const s of shots) if (s.setup && DURING.has(s.setup)) hooks[s.setup] = (p) => capture(p, s, dev);
    const state = await buildState(page, BASE, mailer, hooks);
    for (const s of shots) {
      if (s.setup && DURING.has(s.setup)) continue;
      if (dev.mobile ? s.phone === false : s.desktop === false) continue;
      if (!want(s)) continue;
      await page.setViewportSize({ width: dev.width, height: dev.height });
      await page.goto(BASE + '#/guide');
      await page.goto(BASE + '#/' + s.route);
      await page.waitForSelector('.view-' + s.route.split('?')[0], { timeout: 10000 });
      await page.waitForTimeout(1200);
      if (s.setup) await SETUPS[s.setup](page, dev, state, s);
      await capture(page, s, dev);
    }
    await ctx.close();
    mailer.server.close();
  }
} finally {
  await browser.close();
  app.kill();
}

// Small pictures: WebP, about a tenth of the PNG.
fs.mkdirSync(OUT, { recursive: true });
const pngs = fs.readdirSync(TMP).filter((f) => f.endsWith('.png'));
execFileSync('python3', ['-I', '-c', [
  'import sys, os',
  'from PIL import Image',
  'src, out = sys.argv[1], sys.argv[2]',
  'for f in sys.argv[3:]:',
  '    im = Image.open(os.path.join(src, f)).convert("RGB")',
  '    im.save(os.path.join(out, f[:-4] + ".webp"), "WEBP", quality=(72 if f.endswith("-m.png") else 80), method=6)',
].join('\n'), TMP, OUT, ...pngs]);
manifest.v = Date.now().toString(36);
fs.writeFileSync(manifestFile, JSON.stringify(manifest));
const size = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log('Wrote ' + pngs.length + ' pictures to app/guide (' + Math.round(size / 1024) + ' KB).');
if (problems.length) console.log('To look at:\n  ' + problems.join('\n  '));
