// Builds the dashboard into dist/site: one app bundle, the PDF reader, styles, icons and sample CVs.
import { build } from 'esbuild';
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
  banner: { js: '/* Shortlist, Phase 1. Source: https://github.com/debashishkumarbora/shortlist (MIT) */' },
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
const stamp = Date.now().toString(36);
const html = path.join(out, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/\?v=1/g, '?v=' + stamp));
const kb = (f) => Math.round(fs.statSync(path.join(out, f)).size / 1024) + ' KB';
console.log('Built dist/site: app.js ' + kb('app.js') + ', app.css ' + kb('app.css') + ', pdf reader ' + kb('vendor/pdf.min.mjs') + ' + ' + kb('vendor/pdf.worker.min.mjs'));
if (!fs.existsSync(path.join(out, 'data', 'meta.json'))) console.log('No job data yet: run "npm run sample" for demo data, or "npm run radar" for a real crawl.');
