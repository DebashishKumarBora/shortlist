// Shortlist helper, the proof page: each confirmed application with the site's own words, the time, the page
// address and the screenshot taken when the site confirmed it. Everything here stays on this computer.
'use strict';

function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
}

async function render() {
  const { proofs } = await chrome.runtime.sendMessage({ type: 'proofs' });
  const main = document.getElementById('main');
  const out = [h('h1', null, proofs.length + (proofs.length === 1 ? ' confirmed application' : ' confirmed applications'))];
  if (!proofs.length) out.push(h('p', { class: 'mu' }, 'When a site confirms an application the helper filled, its confirmation and a screenshot are saved here.'));
  for (const p of proofs) {
    let host = '';
    try {
      host = new URL(p.url).hostname;
    } catch {
      host = '';
    }
    out.push(h('section', { class: 'proof' },
      h('div', { class: 'meta' },
        h('b', null, p.title + (p.company ? ' at ' + p.company : '')),
        h('span', { class: 'mu' }, new Date(p.at).toLocaleString()),
      ),
      p.text ? h('p', { class: 'q' }, 'The site said: "' + p.text + '"') : null,
      /^https?:\/\//i.test(p.url || '') ? h('p', { class: 'mu' }, 'Page: ', h('a', { href: p.url, target: '_blank', rel: 'noopener' }, host || p.url)) : null,
      p.shot ? h('img', { src: p.shot, alt: 'Screenshot of the confirmation page for ' + p.title }) : h('p', { class: 'mu' }, 'No screenshot: the tab was not in front when the site confirmed.'),
      h('div', { class: 'row' }, h('button', { onclick: async () => { await chrome.runtime.sendMessage({ type: 'delete-proof', id: p.id }); render(); } }, 'Delete this proof')),
    ));
  }
  main.replaceChildren(...out);
}

render();
