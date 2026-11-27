// Makes the ATS test set: the same people written in layouts that real parsers find easy or hard.
// PDFs are printed by Chromium (like Google Docs or Canva exports); Word files are written as real .docx XML.
// Run: node scripts/make-test-cvs.mjs   (needs Playwright with Chromium)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { zipSync, strToU8 } from 'fflate';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/npm-tools/node_modules/playwright'));
}

const dir = path.resolve('test/cvs');
const people = JSON.parse(fs.readFileSync(path.join(dir, 'personas.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dash = ' – ';

const css = `body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;font-size:10.5pt;line-height:1.35}
h1{font-size:22pt;margin:0 0 4px}h2{font-size:11pt;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid #999;margin:14px 0 6px;padding-bottom:2px}
ul{margin:3px 0 8px 18px;padding:0}li{margin:1px 0}.muted{color:#444}.row{display:flex;justify-content:space-between;gap:12px}.role{margin-top:8px}`;

function sections(p, opts = {}) {
  const roles = p.roles.map((r) => {
    if (opts.style === 'modern') {
      return `<div class="role"><b>${esc(r.title)}</b><div>${esc(r.company)} | ${esc(r.location)}</div><div class="muted"><i>${esc(r.start)}${dash}${esc(r.end)}</i></div><ul>${r.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>`;
    }
    if (opts.style === 'datesleft') {
      return `<div class="role" style="display:grid;grid-template-columns:120px 1fr;gap:14px"><div class="muted">${esc(r.start)}${dash}${esc(r.end)}</div><div><b>${esc(r.title)}</b>, ${esc(r.company)}, ${esc(r.location)}<ul>${r.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div></div>`;
    }
    return `<div class="role"><div class="row"><span><b>${esc(r.title)}</b> | ${esc(r.company)} | ${esc(r.location)}</span><span>${esc(r.start)}${dash}${esc(r.end)}</span></div><ul>${r.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>`;
  }).join('');
  const edu = p.education.map((e) => `<div class="role"><div class="row"><span><b>${esc(e.degree)}</b>, ${esc(e.school)}</span><span>${e.year}</span></div>${e.grade ? `<div class="muted">${esc(e.grade)}</div>` : ''}</div>`).join('');
  const projects = p.projects ? `<h2>Projects</h2><ul>${p.projects.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const certs = p.certs.length ? `<h2>Certifications</h2><ul>${p.certs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  return { roles, edu, projects, certs };
}

function htmlClassic(p, style) {
  const s = sections(p, { style });
  return `<html><head><style>${css}body{margin:36px 44px}</style></head><body>
<h1>${esc(p.name)}</h1><div>${esc(p.headline)}</div>
<div class="muted">${esc(p.location)} | ${esc(p.phone)} | ${esc(p.email)} | ${esc(p.linkedin)}</div>
<h2>Summary</h2><p>${esc(p.summary)}</p>
<h2>Experience</h2>${s.roles}
<h2>Education</h2>${s.edu}
<h2>Skills</h2><p>${p.skills.map(esc).join(', ')}</p>
${s.projects}${s.certs}
<h2>Languages</h2><p>${p.languages.join(', ')}</p></body></html>`;
}

function htmlSidebar(p) {
  const s = sections(p, {});
  return `<html><head><style>${css}.wrap{display:grid;grid-template-columns:190px 1fr;min-height:100vh}.side{background:#eef2f5;padding:34px 18px}.main{padding:34px 30px}.side h2{font-size:10pt}</style></head><body><div class="wrap">
<div class="side"><h2>Contact</h2><div>${esc(p.phone)}</div><div>${esc(p.email)}</div><div>${esc(p.location)}</div><div>${esc(p.linkedin)}</div>
<h2>Skills</h2>${p.skills.map((x) => `<div>${esc(x)}</div>`).join('')}
<h2>Education</h2>${p.education.map((e) => `<div><b>${esc(e.degree)}</b></div><div>${esc(e.school)}</div><div>${e.year}</div>`).join('')}
<h2>Languages</h2>${p.languages.map((x) => `<div>${esc(x)}</div>`).join('')}</div>
<div class="main"><h1>${esc(p.name)}</h1><div>${esc(p.headline)}</div><h2>Profile</h2><p>${esc(p.summary)}</p><h2>Work Experience</h2>${s.roles}${s.projects}${s.certs}</div></div></body></html>`;
}

// ---------- Word ----------
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml"';
const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}<w:sz w:val="${(o.size || 10.5) * 2}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (t, o = {}) => `<w:p>${o.style ? `<w:pPr><w:pStyle w:val="${o.style}"/></w:pPr>` : ''}${Array.isArray(t) ? t.join('') : run(t, o)}</w:p>`;
const bullet = (t) => para('• ' + t);
const tc = (inner, w) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;

function docxFiles(p, variant) {
  const contactLine = `${p.location} | ${p.phone} | ${p.email} | ${p.linkedin}`;
  const body = [];
  let header = null;
  if (variant === 'header-table') header = para(p.name, { b: true, size: 18 }) + para(contactLine);
  else body.push(para(p.name, { b: true, size: 20, style: 'Title' }), para(p.headline));
  if (variant === 'textbox') {
    const box = [para('Contact', { b: true }), para(p.phone), para(p.email), para(p.location), para('Skills', { b: true }), ...p.skills.map((x) => para(x))].join('');
    body.push(`<w:p><w:r><w:pict><v:shape style="position:absolute;width:150pt;height:400pt"><v:textbox><w:txbxContent>${box}</w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>`);
  } else if (variant !== 'header-table') body.push(para(contactLine));
  body.push(para('PROFESSIONAL SUMMARY', { b: true, style: 'Heading1' }), para(p.summary));
  body.push(para('WORK EXPERIENCE', { b: true, style: 'Heading1' }));
  if (variant === 'header-table') {
    const rows = p.roles.map((r) => `<w:tr>${tc(para(r.start + dash + r.end), 2200)}${tc(para(r.title + ', ' + r.company + ', ' + r.location, { b: true }) + r.bullets.map(bullet).join(''), 7000)}</w:tr>`).join('');
    body.push(`<w:tbl><w:tblPr><w:tblW w:w="9200" w:type="dxa"/></w:tblPr>${rows}</w:tbl>`);
  } else {
    for (const r of p.roles) {
      body.push(para([run(r.title, { b: true }), run(' | ' + r.company + ' | ' + r.location), `<w:r><w:tab/></w:r>`, run(r.start + dash + r.end)]));
      for (const b of r.bullets) body.push(bullet(b));
    }
  }
  body.push(para('EDUCATION', { b: true, style: 'Heading1' }));
  for (const e of p.education) body.push(para(e.degree + ', ' + e.school + ', ' + e.year + (e.grade ? ' | ' + e.grade : '')));
  if (variant !== 'textbox') body.push(para('SKILLS', { b: true, style: 'Heading1' }), para(p.skills.join(', ')));
  if (p.projects) {
    body.push(para('PROJECTS', { b: true, style: 'Heading1' }));
    for (const x of p.projects) body.push(bullet(x));
  }
  body.push(para('LANGUAGES', { b: true, style: 'Heading1' }), para(p.languages.join(', ')));
  const sect = header ? '<w:sectPr><w:headerReference w:type="default" r:id="rIdH1"/></w:sectPr>' : '<w:sectPr/>';
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${header ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${header ? '<Relationship Id="rIdH1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}<Relationship Id="rIdL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://www.${p.linkedin}" TargetMode="External"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body.join('')}${sect}</w:body></w:document>`,
    'docProps/app.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Pages>${p.roles.length > 2 ? 2 : 1}</Pages></Properties>`,
  };
  if (header) files['word/header1.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${W}>${header}</w:hdr>`;
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]));
}

function txt(p) {
  const lines = [p.name, p.headline, `${p.location} | ${p.phone} | ${p.email}`, '', 'SUMMARY', p.summary, '', 'EXPERIENCE'];
  for (const r of p.roles) lines.push(`${r.title}, ${r.company}, ${r.location} (${r.start} - ${r.end})`, ...r.bullets.map((b) => '- ' + b), '');
  lines.push('EDUCATION', ...p.education.map((e) => `${e.degree}, ${e.school}, ${e.year}`), '', 'SKILLS', p.skills.join(', '), '', 'LANGUAGES', p.languages.join(', '));
  return lines.join('\n');
}

const PLAN = [
  ['priya', 'classic'], ['priya', 'sidebar'], ['priya', 'docx-simple'], ['priya', 'txt'],
  ['rahul', 'modern'], ['rahul', 'docx-header-table'],
  ['emily', 'datesleft'], ['emily', 'docx-textbox'], ['emily', 'classic'],
  ['aisha', 'sidebar'], ['aisha', 'modern'],
  ['arjun', 'classic'], ['arjun', 'docx-simple'],
  ['daniel', 'modern'], ['daniel', 'image-only'],
];

const browser = await chromium.launch();
const page = await browser.newPage();
const manifest = [];
for (const [id, layout] of PLAN) {
  const p = people.find((x) => x.id === id);
  let file;
  if (layout === 'txt') {
    file = `${id}-${layout}.txt`;
    fs.writeFileSync(path.join(dir, file), txt(p));
  } else if (layout.startsWith('docx')) {
    file = `${id}-${layout}.docx`;
    fs.writeFileSync(path.join(dir, file), zipSync(docxFiles(p, layout.replace('docx-', '')), { level: 6 }));
  } else if (layout === 'image-only') {
    file = `${id}-${layout}.pdf`;
    await page.setViewportSize({ width: 820, height: 1100 });
    await page.setContent(htmlClassic(p, 'modern'));
    const png = await page.screenshot({ fullPage: true });
    await page.setContent(`<html><body style="margin:0"><img style="width:100%" src="data:image/png;base64,${png.toString('base64')}"></body></html>`);
    await page.pdf({ path: path.join(dir, file), format: 'A4', printBackground: true });
  } else {
    file = `${id}-${layout}.pdf`;
    const html = layout === 'sidebar' ? htmlSidebar(p) : htmlClassic(p, layout === 'classic' ? 'classic' : layout);
    await page.setContent(html);
    await page.pdf({ path: path.join(dir, file), format: 'A4', printBackground: true });
  }
  manifest.push({ file, person: id, layout });
}
await browser.close();
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log('Wrote ' + manifest.length + ' test CVs to test/cvs');
