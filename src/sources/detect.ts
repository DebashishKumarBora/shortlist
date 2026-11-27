// Recognizes which job board a careers link belongs to, so anyone can add "any company" with one paste.
import type { Board } from './types.ts';

export function detectBoard(input: string, name = ''): Board | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : 'https://' + input.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);
  const q = u.searchParams;
  const nm = (t: string) => name || prettify(t);

  if (/(^|\.)greenhouse\.io$/.test(host)) {
    const tok = q.get('for') || (host.startsWith('boards-api') ? parts[2] : parts[0]);
    if (tok && tok !== 'embed') return { src: 'greenhouse', token: tok.toLowerCase(), name: nm(tok) };
    return null;
  }
  if (/(^|\.)lever\.co$/.test(host)) {
    const tok = host.startsWith('api.') ? parts[2] : parts[0];
    if (tok) return { src: 'lever', token: tok, name: nm(tok), region: host.includes('.eu.') ? 'eu' : undefined };
    return null;
  }
  if (host === 'jobs.ashbyhq.com' || host === 'api.ashbyhq.com') {
    const tok = host === 'api.ashbyhq.com' ? parts[2] : parts[0];
    if (tok) return { src: 'ashby', token: decodeURIComponent(tok), name: nm(decodeURIComponent(tok)) };
    return null;
  }
  if (/smartrecruiters\.com$/.test(host)) {
    const tok = host.startsWith('api.') ? parts[2] : parts[0];
    if (tok) return { src: 'smartrecruiters', token: tok, name: nm(tok) };
    return null;
  }
  if (host === 'apply.workable.com' || host === 'www.workable.com') {
    const tok = parts[0] === 'api' ? parts[parts.indexOf('accounts') + 1] : parts[0];
    if (tok && tok !== 'j') return { src: 'workable', token: tok, name: nm(tok) };
    return null;
  }
  if (host.endsWith('.recruitee.com')) {
    const tok = host.split('.')[0];
    return { src: 'recruitee', token: tok, name: nm(tok) };
  }
  const w = host.match(/^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/);
  if (w) {
    let site = parts[0];
    if (site && /^[a-z]{2}-[A-Z]{2}$/.test(site)) site = parts[1];
    if (site === 'wday' && parts[1] === 'cxs') site = parts[3];
    if (site) return { src: 'workday', token: w[1] + '|' + w[2] + '|' + site, name: nm(w[1]) };
    return null;
  }
  return { src: 'site', token: u.origin + u.pathname.replace(/\/+$/, '') + (u.search || ''), name: name || prettify(host.replace(/^(www|careers|jobs)\./, '').split('.')[0]) };
}

function prettify(t: string): string {
  return t.replace(/[-_]+/g, ' ').replace(/\d+$/, '').replace(/\b\w/g, (c) => c.toUpperCase()).trim() || t;
}
