// Builds the dashboard into dist/site: one app bundle, the PDF reader, styles, icons and sample CVs, the
// Shortlist helper as a download, and cloud.json (the accounts server address) when accounts are set up.
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'site');
execFileSync(process.execPath, [path.join(root, 'scripts', 'gen-kb.mjs')], { stdio: 'inherit' });
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });

await build({
  entryPoints: [path.join(root, 'src', 'app', 'main.ts')],
  outfile: path.join(out, 'app.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2020', 'safari15'],
  minify: true,
  legalComments: 'none',
  sourcemap: false,
  logLevel: 'warning',
  banner: { js: '/* Shortlist 0.5. Source: https://github.com/debashishkumarbora/shortlist (MIT) */' },
});

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, f.name);
    const b = path.join(to, f.name);
    if (f.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
};
copyDir(path.join(root, 'app'), out);
const pdf = path.join(root, 'node_modules', 'pdfjs-dist', 'legacy', 'build');
fs.copyFileSync(path.join(pdf, 'pdf.min.mjs'), path.join(out, 'vendor', 'pdf.min.mjs'));
fs.copyFileSync(path.join(pdf, 'pdf.worker.min.mjs'), path.join(out, 'vendor', 'pdf.worker.min.mjs'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');

// The mailer people install in their own Google account: its files go on the site as plain text, so the Outreach
// page can copy each one with a single button. Engine.gs is built from the same TypeScript the app runs.
execFileSync(process.execPath, [path.join(root, 'scripts', 'build-mailer.mjs')], { stdio: 'inherit' });

// Accounts: the deploy workflow writes the server address to config/cloud.json. Without it, Shortlist runs on its
// own in each browser, as before.
const cloud = path.join(root, 'config', 'cloud.json');
const cloudOut = path.join(out, 'cloud.json');
if (fs.existsSync(cloud)) {
  const c = JSON.parse(fs.readFileSync(cloud, 'utf8'));
  if (c && typeof c.url === 'string' && /^https:\/\//.test(c.url)) fs.writeFileSync(cloudOut, JSON.stringify({ url: c.url.replace(/\/+$/, '') }) + '\n');
  else if (fs.existsSync(cloudOut)) fs.rmSync(cloudOut);
} else if (fs.existsSync(cloudOut)) fs.rmSync(cloudOut);

// The helper download. The shipped copy talks only to Shortlist on GitHub Pages: the localhost entries are for tests.
const extDir = path.join(root, 'extension');
const files = {};
const addDir = (dir, base) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const a = path.join(dir, f.name);
    const rel = base ? base + '/' + f.name : f.name;
    if (f.isDirectory()) addDir(a, rel);
    else files['shortlist-helper/' + rel] = [new Uint8Array(fs.readFileSync(a)), { mtime: new Date('2026-11-01T00:00:00Z') }];
  }
};
addDir(extDir, '');
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
for (const cs of manifest.content_scripts) cs.matches = cs.matches.filter((m) => !/localhost|127\.0\.0\.1/.test(m));
files['shortlist-helper/manifest.json'] = [new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n'), { mtime: new Date('2026-11-01T00:00:00Z') }];
fs.writeFileSync(path.join(out, 'shortlist-helper.zip'), zipSync(files, { level: 9 }));
const stamp = Date.now().toString(36);
const html = path.join(out, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/\?v=1/g, '?v=' + stamp));
const kb = (f) => Math.round(fs.statSync(path.join(out, f)).size / 1024) + ' KB';
console.log('Built dist/site: app.js ' + kb('app.js') + ', app.css ' + kb('app.css') + ', pdf reader ' + kb('vendor/pdf.min.mjs') + ' + ' + kb('vendor/pdf.worker.min.mjs') + ', helper ' + kb('shortlist-helper.zip') + ', mailer ' + kb('mailer/Engine.gs.txt') + (fs.existsSync(cloudOut) ? ', accounts on' : ''));
if (!fs.existsSync(path.join(out, 'data', 'meta.json'))) console.log('No job data yet: run "npm run sample" for demo data, or "npm run radar" for a real crawl.');
