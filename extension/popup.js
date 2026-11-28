// Shortlist helper, the toolbar popup: whether the helper has your details, what it is doing in this tab, the
// "Fill this page" button for any application, and your latest confirmed applications.
'use strict';

const $ = (id) => document.getElementById(id);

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

function ago(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 90) return 'just now';
  const m = Math.round(s / 60);
  if (m < 90) return m + ' minutes ago';
  const hr = Math.round(m / 60);
  if (hr < 36) return hr + (hr === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(hr / 24);
  return d + (d === 1 ? ' day ago' : ' days ago');
}

async function render() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const st = await chrome.runtime.sendMessage({ type: 'popup-state', tabId: tab && tab.id });
  $('ver').textContent = 'Version ' + st.version;
  $('open').href = st.home;
  const main = $('main');
  const out = [];
  out.push(st.me
    ? h('div', { class: 'ok' }, h('span', { class: 'dot' }), h('span', null, 'Connected to Shortlist' + (st.me.name ? ' as ' + st.me.name : '') + '. Details updated ' + ago(st.me.at) + '.'))
    : h('div', { class: 'ok' }, h('span', { class: 'dot off' }), h('span', null, 'Open Shortlist and sign in once, so the helper has your details.')));
  const err = h('p', { class: 'err', role: 'alert' });
  if (st.tab) {
    out.push(h('div', { class: 'card' },
      h('b', null, st.tab.done ? 'Application sent in this tab' : st.tab.manual ? 'Filling this page with your details' : 'Filling: ' + st.tab.title + (st.tab.company ? ' at ' + st.tab.company : '')),
      st.tab.done ? h('p', { class: 'mu' }, st.tab.done.text ? '"' + st.tab.done.text + '"' : 'The site confirmed it.') : h('p', { class: 'mu' }, 'Check every answer on the page, then press Submit yourself.'),
      st.tab.done ? null : h('div', { class: 'row' },
        h('button', { class: 'pr', onclick: async () => { await chrome.runtime.sendMessage({ type: 'show-panel', tabId: tab.id }); window.close(); } }, 'Show the panel'),
        h('button', { onclick: async () => { await chrome.runtime.sendMessage({ type: 'stop', tabId: tab.id }); render(); } }, 'Stop in this tab'),
      ),
    ));
  } else {
    out.push(h('div', { class: 'card' },
      h('b', null, 'Fill this page'),
      h('p', { class: 'mu' }, 'On any job application, the helper fills your name, contact details and saved answers. To attach a tailored CV and cover letter, send the job from Shortlist instead.'),
      h('div', { class: 'row' }, h('button', { class: 'pr', disabled: !st.me, onclick: async () => {
        err.textContent = '';
        const r = await chrome.runtime.sendMessage({ type: 'fill-here', tabId: tab.id });
        if (r && r.ok) window.close();
        else err.textContent = (r && r.error) || 'The helper could not fill this page.';
      } }, 'Fill this page')),
      err,
    ));
  }
  if (st.proofs.length) {
    out.push(h('h2', null, 'Confirmed applications'), h('ul', null, st.proofs.map((p) => h('li', null,
      h('b', null, p.title + (p.company ? ' at ' + p.company : '')),
      h('small', null, 'Confirmed ' + ago(p.at) + (p.shot ? '. Screenshot saved.' : '.')),
    ))));
  }
  main.replaceChildren(...out);
}

render().catch(() => {
  $('main').replaceChildren(h('p', { class: 'err' }, 'The helper could not load. Close this and try again.'));
});
