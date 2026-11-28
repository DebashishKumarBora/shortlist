// Shortlist helper, on the Shortlist page only: passes messages between Shortlist and the helper. Shortlist asks
// the helper to open and fill a job, shares your details for "Fill this page", and collects confirmed applications.
(() => {
  'use strict';
  const PAGE = 'shortlist-app';
  const EXT = 'shortlist-helper';
  const TYPES = new Set(['ping', 'profile', 'apply', 'results', 'ack']);
  let version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch {
    return;
  }
  const post = (data) => window.postMessage(Object.assign({ from: EXT }, data), location.origin);

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.from !== PAGE || typeof d.id !== 'number' || !d.msg || !TYPES.has(d.msg.type)) return;
    if (d.msg.type === 'ping') {
      post({ id: d.id, reply: { version } });
      return;
    }
    const failed = () => post({ id: d.id, reply: { ok: false, error: 'The helper was just updated. Refresh this page and try again.' } });
    try {
      chrome.runtime.sendMessage(d.msg).then((reply) => post({ id: d.id, reply }), failed);
    } catch {
      failed();
    }
  });

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'applied' && msg.result) post({ push: { type: 'applied', result: msg.result } });
    });
  } catch {
    /* the helper was reloaded; this page needs a refresh */
  }

  post({ hello: { version } });
})();
