// Builds the Shortlist mailer for Apps Script: mailer/Engine.gs from the same TypeScript the app runs (no template
// literals, readable line breaks), checks Code.gs and the engine parse, and copies all three files into the site so
// the Outreach page can offer them with one Copy button each.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'scripts', 'gen-kb.mjs')], { stdio: 'inherit' });
const dir = path.join(root, 'mailer');
const res = await build({
  entryPoints: [path.join(root, 'src', 'mailer', 'engine.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'ShortlistEngine',
  platform: 'neutral',
  target: ['es2019'],
  minifySyntax: true,
  minifyIdentifiers: true,
  minifyWhitespace: false,
  legalComments: 'none',
  charset: 'ascii',
  supported: { 'template-literal': false },
  logLevel: 'warning',
});
const code = res.outputFiles[0].text;
if (code.includes('`')) throw new Error('Engine.gs must not contain backticks.');
if (/[\u2014]/.test(code)) throw new Error('Engine.gs must not contain em dashes.');
const head = '// Shortlist mailer engine 0.5. Generated from the Shortlist source by scripts/build-mailer.mjs: do not edit by hand.\n// https://github.com/debashishkumarbora/shortlist (MIT)\n';
fs.writeFileSync(path.join(dir, 'Engine.gs'), head + code);
// Both files must parse as plain JavaScript, the way Apps Script reads them.
for (const f of ['Code.gs', 'Engine.gs']) new Function(fs.readFileSync(path.join(dir, f), 'utf8'));
const out = path.join(root, 'dist', 'site', 'mailer');
if (fs.existsSync(path.join(root, 'dist', 'site'))) {
  fs.mkdirSync(out, { recursive: true });
  for (const f of ['Code.gs', 'Engine.gs', 'appsscript.json']) fs.copyFileSync(path.join(dir, f), path.join(out, f + '.txt'));
}
console.log('Built mailer/Engine.gs ' + Math.round(Buffer.byteLength(code) / 1024) + ' KB');
