// Shortlist helper, the form filler. It runs only in a tab the helper opened for an approved kit, or after you
// click "Fill this page". It fills what it knows from your kit, marks what to check, leaves questions about you
// (gender, race, disability, veteran status) and consent boxes alone, and never presses Submit. When the site
// confirms your application, it tells the helper, which saves proof and moves the job to Applied in Shortlist.
(() => {
  'use strict';
  if (window.__shortlistHelper) {
    window.__shortlistHelper.wake();
    return;
  }
  const TOP = window.top === window;
  Object.defineProperty(window, '__shortlistHelper', { value: { wake: () => start() }, configurable: true });

  const S = {
    packet: null,
    files: {},
    frameId: 0,
    inherited: false,
    filledOnce: false,
    submittedAt: 0,
    done: null,
    stopped: false,
    items: new Map(),
    fids: new WeakMap(),
    seq: 0,
    busy: false,
    again: false,
    timer: 0,
    doneTimer: 0,
    frameTimer: 0,
    reportTimer: 0,
    observer: null,
    seen: 0,
    signin: false,
    frames: new Map(),
    panel: null,
    hidden: false,
    collapsed: false,
  };

  // ---------- text ----------

  const clean = (s) => String(s == null ? '' : s).replace(/[ \s]+/g, ' ').trim();
  const norm = (s) => clean(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9+'&/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  /** The same normalizing Shortlist uses for saved answers. */
  const normQ = (s) => String(s || '').toLowerCase().replace(/[*:?()]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-[\].]+/g, ' ');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, ms = 1800, step = 60) {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v || Date.now() > end) return v || null;
      await sleep(step);
    }
  }

  function textOf(node) {
    if (!node) return '';
    return clean(node.innerText !== undefined && node.isConnected ? node.innerText : node.textContent);
  }

  const send = (msg) => {
    try {
      return chrome.runtime.sendMessage(msg).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  };

  // ---------- rules ----------

  // Questions about who you are stay yours to answer, or skip.
  const PRIVATE_RX = /\b(gender|sex|race|racial|ethnic|ethnicity|hispanic|latin[oax]|veteran|military status|disabilit|disabled|pronoun|sexual orientation|transgender|lgbt|religio|caste|date of birth|birth ?date|dob|marital|citizenship|nationality|national origin|criminal|convict|felony|arrest|over 18|at least 18|18 years|how old|ssn|social security|social insurance|passport|aadhaar|aadhar|pan (card|number|no)|national (id|identity|insurance)|tax (id|file|identification)|driver'?s licen[cs]e|licen[cs]e number|bank account|account number|iban|routing|credit card|card number)/;
  const CONSENT_RX = /\b(agree|consent|privacy|terms|acknowledg|certif|i confirm|confirm that|accept|policy|gdpr|data (processing|retention|protection)|i understand|subscribe|marketing|newsletter|text messages?|sms|whatsapp updates|talent (community|network|pool)|keep me (informed|updated)|future (opportunities|roles))/;
  const NOT_ME_RX = /\b(referr|reference|manager'?s|recruiter|emergency|hiring manager|friend|employee who|someone)\b/;
  const HONEYPOT_RX = /honey|hp_|_hp\b|\btrap\b|leave (this )?(field )?(blank|empty)|do not (fill|complete)|bot ?check/;
  const SEARCH_RX = /\b(search|keyword|keywords|find jobs?|job search)\b/;
  const SUBMIT_RX = /\b(submit|send( my)? application|apply( now)?|finish|complete application)\b/;
  const NOT_SUBMIT_RX = /\b(save( as)? draft|cancel|back|previous|upload|attach|linkedin|indeed|autofill|apply with|sign in|log ?in|create account)\b/;
  const DONE_RX = /\b(thank(s| you)( so much| very much)?( again)?,? for (applying|your application|submitting|having applied|your submission)|application (has been |was |is )?(successfully )?(submitted|received|sent|complete)|we('ve| have) (successfully )?received your (application|submission)|your application (is|has been) (in|submitted|received|on its way|complete)|successfully (applied|submitted)|you('ve| have) (successfully )?applied)\b/i;
  const DONE_URL_RX = /\/(thanks|thank-you|thankyou|confirmation|confirmed|application-submitted|submitted|success)(\/|\?|#|$)|[?&](submitted|success|applied)=(1|true)/i;
  const PLACEHOLDER_RX = /^(select|choose|please (select|choose)|--|- -|none selected|pick|start typing|type to search)\b|^-+$|^$/;

  const RULES = [
    { key: 'email', short: true, l: /\be ?mail\b/, a: /\bemail\b/, not: /confirm(ation)? code|subscribe|newsletter/ },
    { key: 'first', short: true, l: /\b(first|given|fore) ?name\b|^first$|preferred (first )?name|^name first$/, a: /\b(first ?name|given ?name|fname)\b/ },
    { key: 'last', short: true, l: /\b(last|family|sur) ?name\b|^last$|^surname$/, a: /\b(last ?name|family ?name|surname|lname)\b/ },
    { key: 'ignore', short: true, l: /\bmiddle (name|initial)\b/, a: /\bmiddle ?name\b/ },
    { key: 'full', short: true, l: /^(your |full |legal |candidate |applicant )*name$|^full (legal )?name\b|^name\b(?!.*\b(company|employer|school|university|college|reference|referr|manager|recruiter|emergency|hiring|project|account|business|institution|organi[sz]ation|file|document)\b)/, a: /^(name|full name|candidate name|applicant name|your name|systemfield name)$/ },
    { key: 'phoneCode', short: true, l: /\b(country|phone|dial(l?ing)?|calling|area) code\b|^code$/, a: /\b(country ?code|phone ?code|dial ?code|calling ?code|country phone code)\b/ },
    { key: 'ignore', short: true, l: /\b(phone|device) type\b|\bextension\b|^ext$/, a: /\b(phone|device) type\b|\bextension\b/ },
    { key: 'phone', short: true, l: /\bphone\b|\bmobile\b|\btelephone\b|\bcell\b|contact number|whats ?app/, a: /\b(phone|mobile|tel|telephone|cell)\b/ },
    { key: 'linkedin', short: true, l: /linked ?in/, a: /linked ?in/ },
    { key: 'github', short: true, l: /git ?hub/, a: /git ?hub/ },
    { key: 'portfolio', short: true, l: /portfolio|personal (web ?site|site|url|page)|^web ?site( url)?$|^your web ?site|\bblog\b|^url$|home ?page/, a: /\b(portfolio|website|web ?site|homepage|blog)\b/, not: /company|employer|linked ?in|git ?hub|twitter|facebook|instagram/ },
    { key: 'country', short: true, l: /^country\b(?!.*\b(code|citizen))|\bcountry of residence\b|\bcurrent country\b|\bresidence country\b|\bwhich country\b|\bcountry ?\/ ?region\b|\bcountry or region\b/, a: /\bcountry\b/, not: /code|citizen|countries/ },
    { key: 'ignore', short: true, l: /\b(state|province|region|county|postal|post ?code|zip|street|address line|address 1|address 2|apartment|suite)\b/, a: /\b(state|province|postal|zip|street|address line|address1|address2)\b/ },
    { key: 'city', short: true, l: /\bcity\b|\btown\b/, a: /\bcity\b/ },
    { key: 'location', short: true, l: /^location\b|current location|where are you (currently )?(located|based)|\bbased in\b|home location|^address$|current address|^your location/, a: /\blocation\b/, not: /willing|open to|preferred|relocat|job location|office/ },
    // General experience only: years with one tool or skill are a different question.
    { key: 'years', short: false, l: /^(total |overall )?(years of (professional |work |total |relevant |industry )?experience|experience in years|total experience( in years)?|how many years of (professional |work |total |relevant |overall )?(work )?experience( do you have)?)$/, a: /^(years of experience|experience years|total experience|years experience)$/ },
    { key: 'title', short: true, l: /current (job )?(title|role|position|designation)|^(job )?title$|^headline$|^(present|most recent) (job )?(title|role|position)|^(current )?designation$/, a: /\b(job ?title|current ?title|headline|designation)\b/ },
    { key: 'company', short: true, l: /current (employer|company|organi[sz]ation)|^(company|employer|organi[sz]ation)( name)?$|^(present|most recent) (employer|company)/, a: /\b(org|company|employer|current ?company)\b/ },
    { key: 'school', short: true, l: /\b(school|university|college|institution|alma mater)\b/, a: /\b(school|university|college|institution)\b/, not: /high school (diploma|graduate)|\byear\b/ },
    { key: 'degree', short: true, l: /^degree\b|highest (degree|qualification|level of education|education)|\bqualification\b|education level|level of education/, a: /\bdegree\b/ },
    { key: 'letter', short: false, l: /cover(ing)? letter|motivation(al)? letter|letter of motivation|message to (the )?hiring (manager|team)/, a: /cover ?letter/ },
    { key: 'workAuth', short: false, l: /(legally )?(authori[sz]ed|eligible|entitled|permitted|allowed) to work|right to work|work (authori[sz]ation|permit|eligibility)|employment (authori[sz]ation|eligibility)|eligible for employment|valid work (visa|permit)/ },
    { key: 'sponsorship', short: false, l: /sponsor/ },
    { key: 'relocate', short: false, l: /relocat/ },
    { key: 'notice', short: false, l: /notice period|how soon (can|could|would) you (start|join)|when (can|could) you (start|join)|availability to (start|join)|joining (time|period)|days to join|serving notice/ },
    { key: 'start', short: false, l: /\bstart date\b|available (start )?date|date (you are|you're) available|earliest (possible )?(start|date)|availability date|when are you available/ },
    { key: 'curSalary', short: false, l: /current (salary|ctc|compensation|pay|package|base|annual (salary|compensation))|present (salary|ctc)|current fixed/ },
    { key: 'expSalary', short: false, l: /expected (salary|ctc|compensation|pay|package|annual)|salary expectation|desired (salary|pay|compensation|base)|compensation expectation|salary requirement|expectations? (on|for|regarding) (salary|compensation|pay)|what are your (salary|compensation)/ },
    { key: 'heard', short: false, l: /how did you (hear|find|learn|come across|discover)|where did you (hear|find|see|learn)|source of (application|candidature|referral)|how (were you|did you get) referred|^source$|referral source|how you heard/ },
  ];
  const YESNO = new Set(['workAuth', 'sponsorship', 'relocate']);
  const CHECK_KEYS = new Set(['workAuth', 'sponsorship', 'curSalary', 'expSalary']);
  const PROFILE_KEYS = new Set(['first', 'last', 'full', 'email', 'phone', 'linkedin', 'github', 'portfolio', 'country', 'city', 'location', 'title', 'company', 'school', 'degree', 'years']);

  const COUNTRIES = {
    'united states': ['united states of america', 'usa', 'u s a', 'u s', 'us', 'america'],
    'united kingdom': ['uk', 'u k', 'great britain', 'britain', 'england', 'scotland', 'wales'],
    'india': ['bharat'],
    'united arab emirates': ['uae', 'dubai', 'abu dhabi'],
    'netherlands': ['the netherlands', 'holland'],
    'south korea': ['korea republic of', 'republic of korea', 'korea'],
    'czech republic': ['czechia'],
    'russia': ['russian federation'],
    'vietnam': ['viet nam'],
    'canada': [], 'australia': [], 'germany': [], 'france': [], 'spain': [], 'italy': [], 'ireland': [], 'singapore': [], 'japan': [], 'china': [], 'brazil': [], 'mexico': [], 'poland': [], 'portugal': [], 'sweden': [], 'switzerland': [], 'israel': [], 'new zealand': [], 'philippines': [], 'indonesia': [], 'malaysia': [], 'pakistan': [], 'bangladesh': [], 'sri lanka': [], 'nepal': [], 'egypt': [], 'nigeria': [], 'kenya': [], 'south africa': [], 'argentina': [], 'colombia': [], 'chile': [], 'turkey': ['turkiye'], 'saudi arabia': ['ksa'], 'qatar': [], 'belgium': [], 'austria': [], 'denmark': [], 'norway': [], 'finland': [], 'romania': [], 'ukraine': [], 'hong kong': [], 'taiwan': [], 'thailand': [],
  };
  function countryKey(name) {
    const n = norm(name);
    if (!n) return '';
    for (const [k, al] of Object.entries(COUNTRIES)) if (n === k || al.includes(n)) return k;
    return n;
  }
  function countriesIn(text) {
    const t = ' ' + norm(text) + ' ';
    const out = new Set();
    for (const [k, al] of Object.entries(COUNTRIES)) for (const n of [k, ...al]) if (n.length > 2 || n === 'us' || n === 'uk') if (t.includes(' ' + n + ' ')) out.add(k);
    return out;
  }

  // ---------- finding the form ----------

  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.checkVisibility) return el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true });
    return el.getClientRects().length > 0;
  }

  function looksHoneypot(el, combo) {
    const hint = norm(words([el.name, el.id, el.className && String(el.className)].join(' ')));
    if (HONEYPOT_RX.test(hint)) return true;
    if (el.closest('[aria-hidden="true"]')) return true;
    const r = (combo && el.parentElement ? el.parentElement : el).getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return true;
    if (r.right + window.scrollX < 0 || r.bottom + window.scrollY < 0) return true;
    return false;
  }

  function controls(root, out) {
    out = out || [];
    for (const el of root.querySelectorAll('input, textarea, select, button, [role="combobox"]')) out.push(el);
    for (const host of root.querySelectorAll('*')) if (host.shadowRoot && host !== (S.panel && S.panel.host)) controls(host.shadowRoot, out);
    return out;
  }

  function inSearch(el) {
    if (el.closest('[role="search"], header, nav')) return true;
    const f = el.closest('form');
    if (f && /search/i.test((f.getAttribute('action') || '') + ' ' + (f.id || '') + ' ' + (f.className || ''))) return true;
    return false;
  }

  function groupKey(el) {
    const form = el.closest('form');
    const scope = form ? 'f' + Array.prototype.indexOf.call(document.forms, form) : 'd';
    if (el.name) return scope + ':' + el.name;
    const box = el.closest('fieldset, [role="radiogroup"], [role="group"]');
    if (box) {
      if (!box.dataset.shortlistGroup) box.dataset.shortlistGroup = String(++S.seq);
      return scope + ':g' + box.dataset.shortlistGroup;
    }
    return scope + ':e' + fidOf(el);
  }

  function fidOf(el) {
    let id = S.fids.get(el);
    if (!id) {
      id = 'f' + ++S.seq;
      S.fids.set(el, id);
    }
    return id;
  }

  function scan() {
    const fields = [];
    const radios = new Map();
    const checks = new Map();
    const yesno = new Map();
    let files = 0;
    S.signin = false;
    for (const el of controls(document)) {
      const tag = el.tagName;
      if (tag === 'BUTTON') {
        if (el.getAttribute('aria-haspopup') === 'listbox' && visible(el) && !inSearch(el)) fields.push({ el, kind: 'listbox' });
        else {
          const t = norm(textOf(el));
          if ((t === 'yes' || t === 'no') && visible(el)) {
            const p = el.parentElement;
            if (!yesno.has(p)) yesno.set(p, []);
            yesno.get(p).push(el);
          }
        }
        continue;
      }
      if (tag === 'INPUT') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'password') {
          if (visible(el)) S.signin = true;
          continue;
        }
        if (['hidden', 'submit', 'button', 'image', 'reset', 'search', 'range', 'color'].includes(type)) continue;
        if (type === 'file') {
          if (!el.disabled) fields.push({ el, kind: 'file', fileIndex: files++ });
          continue;
        }
        if (type === 'radio' || type === 'checkbox') {
          if (el.disabled || el.closest('[aria-hidden="true"]')) continue;
          const map = type === 'radio' ? radios : checks;
          const k = groupKey(el);
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(el);
          continue;
        }
        const combo = el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' || el.getAttribute('aria-haspopup') === 'listbox' || !!el.closest('[class*="select__control"], [class*="Select-control"]');
        if (!visible(el) || el.disabled || el.readOnly || inSearch(el) || looksHoneypot(el, combo)) continue;
        fields.push({ el, kind: combo ? 'combo' : type === 'date' ? 'date' : type === 'number' ? 'number' : 'text' });
        continue;
      }
      if (tag === 'TEXTAREA') {
        if (visible(el) && !el.disabled && !el.readOnly && !inSearch(el) && !looksHoneypot(el)) fields.push({ el, kind: 'textarea' });
        continue;
      }
      if (tag === 'SELECT') {
        if (!el.disabled && (visible(el) || visible(el.parentElement)) && !inSearch(el)) fields.push({ el, kind: 'select' });
        continue;
      }
      if (el.getAttribute('role') === 'combobox' && visible(el) && !inSearch(el)) fields.push({ el, kind: 'listbox' });
    }
    const shown = (list) => list.some((r) => visible(r) || (r.labels && Array.from(r.labels).some(visible)) || visible(r.parentElement));
    for (const list of radios.values()) if (shown(list)) fields.push({ el: list[0], group: list, kind: 'radio' });
    for (const list of checks.values()) if (shown(list)) fields.push({ el: list[0], group: list, kind: list.length > 1 ? 'checks' : 'check' });
    for (const list of yesno.values()) if (list.length === 2) fields.push({ el: list[0], group: list, kind: 'buttons' });
    return fields;
  }

  // ---------- labels ----------

  function ownText(node, skip) {
    const parts = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(t) {
        const p = t.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('script, style, option, select, button, [role="option"], [role="listbox"]')) return NodeFilter.FILTER_REJECT;
        for (const s of skip) if (s.contains(t)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n;
    let len = 0;
    while ((n = walker.nextNode()) && len < 600) {
      const t = clean(n.nodeValue);
      if (t) {
        parts.push(t);
        len += t.length;
      }
    }
    return clean(parts.join(' '));
  }

  function countFields(node) {
    let n = node.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), select, textarea, button[aria-haspopup="listbox"]').length;
    const radioNames = new Set();
    for (const r of node.querySelectorAll('input[type="radio"], input[type="checkbox"]')) radioNames.add(r.name || r);
    n += radioNames.size;
    return n;
  }

  function byId(el, id) {
    const root = el.getRootNode();
    return (root.getElementById && root.getElementById(id)) || document.getElementById(id);
  }

  function labelOf(el) {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = clean(lb.split(/\s+/).map((id) => textOf(byId(el, id))).join(' '));
      if (t) return t;
    }
    const al = el.getAttribute('aria-label');
    if (al && clean(al)) return clean(al);
    if (el.labels && el.labels.length) {
      const t = clean(Array.from(el.labels).map((l) => ownText(l, [el])).join(' '));
      if (t) return t;
    }
    const wrap = el.closest('label');
    if (wrap) {
      const t = ownText(wrap, [el]);
      if (t) return t;
    }
    return contextLabel(el, [el], 1) || precedingText(el) || clean(el.getAttribute('placeholder') || el.getAttribute('title') || '');
  }

  /** For forms that put the question in a paragraph just before the box, with no label. */
  function precedingText(el) {
    let node = el;
    for (let up = 0; node && up < 3; up++) {
      let sib = node.previousElementSibling;
      for (let hops = 0; sib && hops < 3; hops++, sib = sib.previousElementSibling) {
        if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(sib.tagName) || sib.querySelector('input:not([type="hidden"]), select, textarea')) return '';
        if (/^(SCRIPT|STYLE|BR|HR)$/.test(sib.tagName)) continue;
        const t = textOf(sib);
        if (t && t.length <= 200) return t;
        if (t) return '';
      }
      const parent = node.parentElement;
      if (!parent || countFields(parent) > 1) return '';
      node = parent;
    }
    return '';
  }

  function contextLabel(el, group, own) {
    let node = el.parentElement;
    const skip = group.slice();
    for (const g of group) if (g.labels) skip.push(...Array.from(g.labels));
    for (let depth = 0; node && depth < 6 && node !== document.body; depth++, node = node.parentElement) {
      if (countFields(node) > own) break;
      const t = ownText(node, skip);
      if (t) return t;
    }
    return '';
  }

  function groupLabel(f) {
    const first = f.group[0];
    const fs = first.closest('fieldset');
    if (fs && f.group.every((g) => fs.contains(g))) {
      const lg = fs.querySelector('legend');
      if (lg && textOf(lg)) return textOf(lg);
    }
    const rg = first.closest('[role="radiogroup"], [role="group"]');
    if (rg && f.group.every((g) => rg.contains(g))) {
      const lb = rg.getAttribute('aria-labelledby');
      if (lb) {
        const t = clean(lb.split(/\s+/).map((id) => textOf(byId(rg, id))).join(' '));
        if (t) return t;
      }
      if (rg.getAttribute('aria-label')) return clean(rg.getAttribute('aria-label'));
    }
    if (f.kind === 'check') return labelOf(first);
    let common = first.parentElement;
    while (common && !f.group.every((g) => common.contains(g))) common = common.parentElement;
    if (!common) return '';
    const own = f.kind === 'buttons' ? 0 : 1;
    let node = common;
    const skip = f.group.slice();
    for (const g of f.group) if (g.labels) skip.push(...Array.from(g.labels));
    for (let depth = 0; node && depth < 6 && node !== document.body; depth++, node = node.parentElement) {
      if (depth > 0 && countFields(node) > own) break;
      const t = ownText(node, skip);
      if (t) return t;
    }
    return '';
  }

  function optionLabel(el) {
    if (el.tagName === 'BUTTON') return textOf(el);
    if (el.labels && el.labels.length) return clean(Array.from(el.labels).map(textOf).join(' '));
    const wrap = el.closest('label');
    if (wrap) return textOf(wrap);
    const al = el.getAttribute('aria-label');
    if (al) return clean(al);
    const next = el.nextElementSibling;
    if (next && !/^(INPUT|SELECT|TEXTAREA)$/.test(next.tagName)) return textOf(next);
    return clean(el.value);
  }

  function cleanLabel(raw) {
    let t = clean(raw)
      .replace(/\b(this field is required|required field|is required|please (enter|select|fill)[^.]*|\(required\)|\(optional\)|optional)\b\.?/gi, ' ')
      .replace(/[*✱]+/g, ' ');
    t = clean(t);
    return t.length > 260 ? t.slice(0, 257).replace(/\s+\S*$/, '') + '...' : t;
  }

  function attrHints(el) {
    return norm(words([el.name, el.id, el.getAttribute('autocomplete'), el.getAttribute('placeholder'), el.getAttribute('data-automation-id'), el.getAttribute('data-qa'), el.getAttribute('data-ui'), el.getAttribute('data-testid')].filter(Boolean).join(' ')));
  }

  function isRequired(f, raw) {
    const els = f.group || [f.el];
    if (els.some((e) => e.required || e.getAttribute('aria-required') === 'true')) return true;
    return /\*|\brequired\b/i.test(raw || '');
  }

  // ---------- what each field is ----------

  function classify(f) {
    const L = f.L;
    const A = f.A;
    const el = f.el;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (PRIVATE_RX.test(L) || (!L && PRIVATE_RX.test(A))) return 'skip';
    if (f.kind === 'file') {
      const both = L + ' ' + A;
      if (/cover|motivation/.test(both)) return 'coverFile';
      if (/resume|\bcv\b|curriculum|r sum/.test(both) || f.fileIndex === 0) return 'resume';
      return null;
    }
    if ((f.kind === 'check' || f.kind === 'checks') && CONSENT_RX.test(L)) return 'consent';
    if (NOT_ME_RX.test(L)) return null;
    if (ac === 'given-name') return 'first';
    if (ac === 'family-name') return 'last';
    if (ac === 'name') return 'full';
    if (ac === 'email' || type === 'email') return 'email';
    if (ac === 'tel' || ac === 'tel-national' || type === 'tel') return 'phone';
    if (ac === 'address-level2') return 'city';
    if (ac === 'country-name' || ac === 'country') return 'country';
    if (ac === 'organization') return 'company';
    if (ac === 'organization-title') return 'title';
    if (ac === 'url' && !L) return 'portfolio';
    const short = L.length <= 60;
    for (const r of RULES) if ((!r.short || short) && L && r.l.test(L) && !(r.not && r.not.test(L))) return r.key;
    if (!L || L.length <= 3) for (const r of RULES) if (r.a && r.a.test(A) && !(r.not && r.not.test(A))) return r.key;
    return null;
  }

  function customAnswer(label) {
    const q = normQ(label);
    if (!q) return '';
    const list = (S.packet.answers && S.packet.answers.custom) || [];
    const exact = list.find((c) => c.q === q);
    if (exact) return exact.a;
    const mine = new Set(q.split(' ').filter((w) => w.length > 2));
    if (mine.size < 4) return '';
    let best = null;
    let score = 0;
    for (const c of list) {
      const theirs = new Set(c.q.split(' ').filter((w) => w.length > 2));
      let both = 0;
      for (const w of mine) if (theirs.has(w)) both++;
      const s = both / (mine.size + theirs.size - both);
      if (s > score) {
        score = s;
        best = c;
      }
    }
    return best && score >= 0.85 ? best.a : '';
  }

  function phoneCode() {
    const m = /^\s*\+\s?(\d{1,3})/.exec((S.packet.profile && S.packet.profile.phone) || '');
    return m ? m[1] : '';
  }

  function valueFor(key, f) {
    const p = S.packet.profile || {};
    const a = S.packet.answers || {};
    switch (key) {
      case 'first': return p.firstName;
      case 'last': return p.lastName;
      case 'full': return p.fullName || clean((p.firstName || '') + ' ' + (p.lastName || ''));
      case 'email': return p.email;
      case 'phone': return S.hasPhoneCode && phoneCode() ? clean(p.phone.replace(/^\s*\+\s?\d{1,3}[\s-]*/, '')) : p.phone;
      case 'phoneCode': return phoneCode();
      case 'linkedin': return p.linkedin;
      case 'github': return p.github;
      case 'portfolio': return p.portfolio;
      case 'country': return p.country;
      case 'city': return p.city;
      case 'location': return f.kind === 'combo' ? p.city : [p.city, p.country].filter(Boolean).join(', ');
      case 'years': return p.years;
      case 'title': return p.currentTitle;
      case 'company': return p.currentCompany;
      case 'school': return p.school;
      case 'degree': return p.degree;
      case 'letter': return S.packet.letter;
      case 'workAuth': return a.workAuth;
      case 'sponsorship': return a.sponsorship;
      case 'relocate': return a.relocate;
      case 'notice': return a.noticePeriod;
      case 'start': return a.startDate || a.noticePeriod;
      case 'curSalary': return a.currentSalary;
      case 'expSalary': return a.expectedSalary;
      case 'heard': return a.heardFrom;
    }
    return '';
  }

  const MISSING = {
    phone: 'Add your phone number in Shortlist, under Apply, Your details for forms.',
    notice: 'Add your notice period in Shortlist, under Apply, Your details for forms.',
    expSalary: 'Add your expected pay in Shortlist to fill this next time.',
    curSalary: 'Add your current pay in Shortlist to fill this next time.',
    workAuth: 'Answer the work rights question in Shortlist to fill this next time.',
    sponsorship: 'Answer the sponsorship question in Shortlist to fill this next time.',
    relocate: 'Answer the relocation question in Shortlist to fill this next time.',
    start: 'Add your earliest start date in Shortlist to fill this next time.',
  };

  /** Work rights depend on the country. Only answer for the countries you answered for in Shortlist. */
  function rightsCountryOk(label) {
    const mine = new Set((S.packet.where || []).map(countryKey).filter(Boolean));
    const asked = countriesIn(label);
    if (asked.size) return Array.from(asked).every((c) => mine.has(c)) ? 'yes' : 'no';
    const job = countriesIn(S.packet.job.location || '');
    if (job.size && mine.size && !Array.from(job).some((c) => mine.has(c))) return 'no';
    return 'unsure';
  }

  // ---------- choosing among options ----------

  function textOptionPick(options, want) {
    const w = norm(want);
    if (!w) return null;
    let best = null;
    let bestScore = 0;
    for (const o of options) {
      const t = norm(o.text);
      if (!t || PLACEHOLDER_RX.test(t)) continue;
      let s = 0;
      if (t === w) s = 100;
      else if (t.startsWith(w + ' ') || w.startsWith(t + ' ')) s = 80;
      else if (w.length > 3 && (t.includes(w) || (t.length > 3 && w.includes(t)))) s = 60;
      else {
        const a = new Set(w.split(' '));
        const b = t.split(' ');
        const both = b.filter((x) => a.has(x)).length;
        s = both ? Math.round((40 * both) / Math.max(a.size, b.length)) : 0;
      }
      if (s > bestScore) {
        bestScore = s;
        best = o;
      }
    }
    return bestScore >= 50 ? best : null;
  }

  function yesNoPick(options, yes) {
    const rx = yes ? /^(yes|y|true|i am|i do|i can|i will)\b/ : /^(no|n|false|i am not|i do not|i don't|i cannot|i can't|i will not|i won't)\b/;
    return options.find((o) => rx.test(norm(o.text))) || null;
  }

  function countryPick(options, want) {
    const k = countryKey(want);
    if (!k) return null;
    const names = new Set([k, ...(COUNTRIES[k] || [])]);
    for (const o of options) {
      const t = norm(String(o.text).replace(/\(\s*\+?\d+\s*\)|\+\d+/g, ' '));
      if (names.has(t)) return o;
    }
    for (const o of options) {
      const t = norm(o.text);
      if (t.startsWith(k + ' ') || countryKey(t) === k) return o;
    }
    return null;
  }

  function rangePick(options, years) {
    if (!isFinite(years)) return null;
    for (const o of options) {
      const t = norm(o.text);
      const n = (t.match(/\d+(\.\d+)?/g) || []).map(Number);
      if (!n.length) continue;
      let lo = n[0];
      let hi = n.length > 1 ? n[1] : n[0];
      if (/\+|more|over|above|or more|plus/.test(o.text.toLowerCase()) && n.length === 1) hi = Infinity;
      if (/less|under|below|fewer/.test(t) && n.length === 1) {
        lo = 0;
        hi = n[0] - 0.01;
      }
      if (years >= lo && years <= hi) return o;
    }
    return null;
  }

  function degreeLevel(s) {
    const t = norm(s);
    if (/\bph ?d\b|doctor/.test(t)) return 4;
    if (/master|\bm ?tech\b|\bm ?sc\b|\bms\b|\bma\b|\bmba\b|\bm ?e\b|\bm ?com\b|post ?grad|\bpgdm\b|\bmca\b/.test(t)) return 3;
    if (/bachelor|\bb ?tech\b|\bb ?e\b|\bb ?sc\b|\bbs\b|\bba\b|\bb ?com\b|\bbca\b|\bbba\b|under ?grad|\bgraduate\b|graduation/.test(t)) return 2;
    if (/associate|diploma/.test(t)) return 1;
    if (/high school|secondary|12th|10th|a levels?/.test(t)) return 0;
    return -1;
  }

  function degreePick(options, want) {
    const lv = degreeLevel(want);
    if (lv < 0) return textOptionPick(options, want);
    return options.find((o) => degreeLevel(o.text) === lv) || null;
  }

  function heardPick(options, want) {
    const direct = textOptionPick(options, want);
    if (direct) return direct;
    const w = norm(want);
    const tries = /linked ?in/.test(w) ? /linked ?in/ : /website|career|company site/.test(w) ? /website|career|company (site|page)/ : /referr|friend|employee/.test(w) ? /referr|employee|friend/ : /board|indeed|naukri|online/.test(w) ? /job board|indeed|naukri|online|internet/ : null;
    return tries ? options.find((o) => tries.test(norm(o.text))) || null : null;
  }

  function codePick(options, code) {
    if (!code) return null;
    const rx = new RegExp('(^|[^\\d])\\+?' + code + '([^\\d]|$)');
    const country = S.packet.profile && S.packet.profile.country;
    const hit = options.filter((o) => rx.test(o.text));
    if (hit.length > 1 && country) return countryPick(hit, country) || hit[0];
    return hit[0] || (country ? countryPick(options, country) : null);
  }

  function pick(options, key, value) {
    if (YESNO.has(key)) return yesNoPick(options, value === 'yes');
    if (key === 'country') return countryPick(options, value);
    if (key === 'years') return rangePick(options, Number(value)) || textOptionPick(options, value);
    if (key === 'degree') return degreePick(options, value);
    if (key === 'heard') return heardPick(options, value);
    if (key === 'phoneCode') return codePick(options, value);
    if (/^(yes|no)$/i.test(value)) return yesNoPick(options, /^yes$/i.test(value));
    return textOptionPick(options, value);
  }

  // ---------- putting values in ----------

  function fire(el, type) {
    el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  }

  function setValue(el, value, keepFocus) {
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* not focusable */
    }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
    fire(el, 'change');
    if (!keepFocus) el.blur();
  }

  function press(el) {
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', o));
    el.dispatchEvent(new MouseEvent('mousedown', o));
    el.dispatchEvent(new PointerEvent('pointerup', o));
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.dispatchEvent(new MouseEvent('click', o));
  }

  function hasValue(f) {
    const el = f.el;
    switch (f.kind) {
      case 'file': return !!(el.files && el.files.length);
      case 'radio':
      case 'check':
      case 'checks': return f.group.some((r) => r.checked);
      case 'buttons': return f.group.some((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || /\b(selected|active|checked|is-selected|_active_)\b/i.test(String(b.className)));
      case 'select': {
        const o = el.options[el.selectedIndex];
        return !!(o && el.value !== '' && !PLACEHOLDER_RX.test(norm(o.text)));
      }
      case 'listbox': return !PLACEHOLDER_RX.test(norm(textOf(el))) && norm(textOf(el)).length > 0;
      case 'combo': {
        if (clean(el.value)) return true;
        const box = el.closest('[class*="select__control"], [class*="container"]');
        const single = box && box.querySelector('[class*="single-value"], [class*="singleValue"]');
        return !!(single && clean(single.textContent));
      }
      default: return clean(el.value) !== '';
    }
  }

  function readValue(f) {
    const el = f.el;
    switch (f.kind) {
      case 'radio': {
        const r = f.group.find((x) => x.checked);
        return r ? optionLabel(r) : '';
      }
      case 'check': return f.group[0].checked ? 'Yes' : '';
      case 'checks': return f.group.filter((x) => x.checked).map(optionLabel).join(', ');
      case 'buttons': {
        const b = f.group.find((x) => x.getAttribute('aria-pressed') === 'true' || /\b(selected|active|checked)\b/i.test(String(x.className)));
        return b ? textOf(b) : '';
      }
      case 'select': {
        const o = el.options[el.selectedIndex];
        return o ? clean(o.text) : '';
      }
      case 'listbox': return textOf(el);
      case 'file': return '';
      default: return clean(el.value);
    }
  }

  function visibleOptions(el) {
    const out = [];
    const ids = [el.getAttribute('aria-controls'), el.getAttribute('aria-owns')].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
    for (const id of ids) {
      const box = byId(el, id);
      if (box) for (const o of box.querySelectorAll('[role="option"]')) if (visible(o)) out.push(o);
    }
    if (!out.length) {
      const all = [];
      const collect = (root) => {
        for (const o of root.querySelectorAll('[role="option"], [class*="select__option"], [id*="-option-"]')) all.push(o);
        for (const host of root.querySelectorAll('*')) if (host.shadowRoot && host !== (S.panel && S.panel.host)) collect(host.shadowRoot);
      };
      collect(document);
      for (const o of all) if (visible(o) && !out.includes(o)) out.push(o);
    }
    return out.map((o) => ({ el: o, text: textOf(o) })).filter((o) => o.text);
  }

  async function comboPick(f, item, key, value) {
    const el = f.el;
    const typed = YESNO.has(key) ? (value === 'yes' ? 'Yes' : 'No') : key === 'phoneCode' ? '+' + value : value;
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* not focusable */
    }
    press(el);
    setValue(el, typed, true);
    const opt = await waitFor(() => {
      const opts = visibleOptions(el);
      return opts.length ? pick(opts, key, value) : null;
    }, 2200);
    if (opt) {
      opt.el.scrollIntoView({ block: 'nearest' });
      press(opt.el);
      await sleep(150);
      el.blur();
      return true;
    }
    if (key === 'location' || key === 'city') {
      el.blur();
      item.note = 'Pick your city from the list the site shows.';
      return 'check';
    }
    setValue(el, '', true);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    el.blur();
    return false;
  }

  async function listboxPick(f, key, value) {
    press(f.el);
    const opt = await waitFor(() => {
      const opts = visibleOptions(f.el);
      return opts.length ? pick(opts, key, value) : null;
    }, 2200);
    if (opt) {
      opt.el.scrollIntoView({ block: 'nearest' });
      press(opt.el);
      await sleep(200);
      return true;
    }
    f.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    return false;
  }

  function asDate(value) {
    const s = clean(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const t = Date.parse(s);
    if (!isFinite(t)) return '';
    const d = new Date(t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  async function getFile(which) {
    if (S.files[which] !== undefined) return S.files[which];
    const r = await send({ type: 'file', which });
    if (!r || !r.b64) return (S.files[which] = null);
    const bin = atob(r.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return (S.files[which] = new File([bytes], r.name, { type: r.type || 'application/pdf', lastModified: Date.now() }));
  }

  function acceptsPdf(el) {
    const acc = (el.getAttribute('accept') || '').toLowerCase();
    return !acc || /pdf|\*|application\//.test(acc);
  }

  async function putFile(f, item, key) {
    const which = key === 'coverFile' ? 'letter' : 'cv';
    if (!acceptsPdf(f.el)) {
      item.note = 'This site does not take PDF files here. Attach your CV yourself.';
      return false;
    }
    if (S.usedFile && S.usedFile[which] && S.usedFile[which] !== f.el && S.usedFile[which].isConnected) return false;
    const file = await getFile(which);
    if (!file) {
      item.note = S.packet.manual ? 'Attach your CV yourself. To attach a tailored CV, send the job from Shortlist.' : 'Attach the file yourself.';
      return false;
    }
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      f.el.files = dt.files;
      fire(f.el, 'input');
      fire(f.el, 'change');
      S.usedFile = S.usedFile || {};
      S.usedFile[which] = f.el;
      item.value = file.name;
      return true;
    } catch {
      return false;
    }
  }

  /** Fills one field. Returns 'filled', 'check' or 'left'. */
  async function put(f, item, key, value) {
    const el = f.el;
    switch (f.kind) {
      case 'text':
      case 'textarea': {
        let v = String(value);
        if (el.maxLength > 0 && v.length > el.maxLength) {
          v = v.slice(0, el.maxLength);
          const cut = Math.max(v.lastIndexOf('. '), v.lastIndexOf('\n'));
          if (cut > el.maxLength * 0.6) v = v.slice(0, cut + 1);
          item.note = 'Shortened to fit this box.';
          setValue(el, v);
          return 'check';
        }
        setValue(el, v);
        return 'filled';
      }
      case 'number': {
        const s = clean(value).replace(/,/g, '');
        if (!/^\d+(\.\d+)?$/.test(s)) {
          item.note = 'This box takes a number only.';
          return 'left';
        }
        setValue(el, s);
        return 'filled';
      }
      case 'date': {
        const d = asDate(value);
        if (!d) return 'left';
        setValue(el, d);
        return 'filled';
      }
      case 'select': {
        const options = Array.from(el.options).filter((o) => !o.disabled).map((o) => ({ el: o, text: o.text || o.label || o.value }));
        const o = pick(options, key, value);
        if (!o) return 'left';
        try {
          el.focus({ preventScroll: true });
        } catch {
          /* fine */
        }
        const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
        desc.set.call(el, o.el.value);
        fire(el, 'input');
        fire(el, 'change');
        el.blur();
        return 'filled';
      }
      case 'radio':
      case 'buttons': {
        const options = f.group.map((r) => ({ el: r, text: optionLabel(r) }));
        const o = pick(options, key, value);
        if (!o) return 'left';
        if (f.kind === 'radio') o.el.click();
        else press(o.el);
        return 'filled';
      }
      case 'check': {
        if (YESNO.has(key) || /^(yes|no)$/i.test(value)) {
          const yes = /^yes$/i.test(value);
          if (yes !== f.el.checked) f.el.click();
          return 'filled';
        }
        return 'left';
      }
      case 'combo': {
        const r = await comboPick(f, item, key, value);
        return r === true ? 'filled' : r === 'check' ? 'check' : 'left';
      }
      case 'listbox':
        return (await listboxPick(f, key, value)) ? 'filled' : 'left';
    }
    return 'left';
  }

  // ---------- the fill pass ----------

  function describe(f) {
    const raw = f.group && f.kind !== 'check' ? groupLabel(f) : labelOf(f.el);
    f.raw = raw;
    f.label = cleanLabel(raw);
    f.L = norm(f.label);
    f.A = attrHints(f.el);
    f.required = isRequired(f, raw);
    f.key = classify(f);
    return f;
  }

  async function fillAll() {
    const fields = scan().map(describe);
    S.seen = fields.length;
    S.hasPhoneCode = fields.some((f) => f.key === 'phoneCode');
    // Fill only on an application form: a CV upload, or at least two of name, email and phone. Later steps of a
    // form the helper already filled in this tab count too.
    const strong = fields.filter((f) => ['email', 'first', 'last', 'full', 'phone', 'resume'].includes(f.key)).length;
    const anyKnown = fields.some((f) => f.key && !['skip', 'consent', 'ignore'].includes(f.key));
    const isForm = fields.some((f) => f.kind === 'file' && f.key === 'resume') || strong >= 2 || ((S.filledOnce || S.packet.manual) && anyKnown);
    if (S.signin || !isForm) return;
    let did = 0;
    for (const f of fields) {
      if (S.stopped || S.done) return;
      const fid = fidOf(f.el);
      const prev = S.items.get(fid);
      if (prev && prev.status !== 'left' && prev.status !== 'optional') continue;
      const item = prev || { fid, label: f.label || 'A question without a label', status: 'left', note: '', key: f.key, required: f.required };
      item.f = f;
      item.label = f.label || item.label;
      item.key = f.key;
      item.required = f.required;
      S.items.set(fid, item);
      if (f.key === 'skip' || f.key === 'consent') {
        item.status = f.key === 'skip' ? 'skipped' : 'consent';
        continue;
      }
      if (hasValue(f)) {
        if (!prev) item.status = 'had';
        else item.status = 'you';
        continue;
      }
      if (prev) continue; // tried once already: the rest is yours
      if (f.key === 'resume' || f.key === 'coverFile') {
        item.status = (await putFile(f, item, f.key)) ? 'filled' : f.required || f.key === 'resume' ? 'left' : 'optional';
        if (item.status === 'filled') did++;
        continue;
      }
      // What Shortlist knows by name, or an answer you gave to the same question on an earlier form.
      const named = f.key && f.key !== 'ignore';
      let value = named ? valueFor(f.key, f) : '';
      if (!named) {
        value = customAnswer(f.raw || f.label);
        if (value) item.key = 'custom';
      }
      if ((f.key === 'workAuth' || f.key === 'sponsorship') && value && rightsCountryOk(f.label) === 'no') {
        value = '';
        item.note = 'This asks about a country you did not answer for in Shortlist. Answer it yourself.';
      }
      if (!value) {
        // Required fields, and questions Shortlist could answer once you save the answer, are listed for you.
        const askable = named && f.key !== 'letter' && f.key !== 'phoneCode' && !PROFILE_KEYS.has(f.key);
        item.status = f.required || askable ? 'left' : 'optional';
        if (!item.note && named && MISSING[f.key]) item.note = MISSING[f.key];
        continue;
      }
      if (f.key === 'letter' && f.kind !== 'textarea') {
        item.status = 'optional';
        continue;
      }
      try {
        const r = await put(f, item, item.key, value);
        // Work rights that name a country you answered for are certain; anything else is worth a second look.
        const sure = (item.key === 'workAuth' || item.key === 'sponsorship') && rightsCountryOk(f.label) === 'yes';
        item.status = r === 'filled' && CHECK_KEYS.has(item.key) && !sure ? 'check' : r;
        if (item.status === 'check' && !item.note) item.note = item.key === 'expSalary' || item.key === 'curSalary' ? 'Check the currency and format this site expects.' : item.key === 'workAuth' || item.key === 'sponsorship' ? 'Check this answer is right for this job\u2019s country.' : '';
        if (item.status === 'left' && !item.note) item.note = 'None of the choices matched your saved answer.';
        if (r !== 'left') did++;
      } catch {
        item.status = 'left';
      }
      await sleep(40);
    }
    // A cover letter box under another name, such as Additional information, when the form has no letter field.
    if (S.packet.letter && !Array.from(S.items.values()).some((i) => i.key === 'letter' || i.key === 'coverFile')) {
      for (const f of fields) {
        if (f.kind !== 'textarea' || hasValue(f)) continue;
        if (/additional information|anything else|message|comments?|note to|tell us more|cover letter or/.test(f.L)) {
          const it = S.items.get(fidOf(f.el));
          if (it && it.status === 'optional') it.letterSpot = true;
          break;
        }
      }
    }
    if (did && !S.filledOnce) {
      S.filledOnce = true;
      send({ type: 'filled-once' });
    }
  }

  function schedule(ms) {
    clearTimeout(S.timer);
    S.timer = setTimeout(run, ms == null ? 600 : ms);
  }

  async function run() {
    if (S.busy) {
      S.again = true;
      return;
    }
    if (S.stopped || S.done || !S.packet) return;
    S.busy = true;
    try {
      await fillAll();
    } catch {
      /* one bad field never stops the rest */
    }
    S.busy = false;
    report();
    if (S.again) {
      S.again = false;
      schedule(300);
    }
  }

  // ---------- after you press Submit ----------

  function harvest() {
    const out = [];
    for (const it of S.items.values()) {
      if (!it.f || !it.f.el.isConnected) continue;
      if (!['left', 'optional', 'you'].includes(it.status)) continue;
      if (it.f.kind === 'file' || it.key === 'skip' || it.key === 'consent' || it.key === 'letter') continue;
      if (PROFILE_KEYS.has(it.key)) continue;
      if (PRIVATE_RX.test(it.f.L) || CONSENT_RX.test(it.f.L)) continue;
      if (!hasValue(it.f)) continue;
      const a = readValue(it.f);
      if (!a || a.length > 500 || !it.label || it.label.length > 200) continue;
      // Never keep anything that looks like an ID, account or card number.
      if ((a.match(/\d/g) || []).length >= 9) continue;
      out.push({ q: normQ(it.f.raw || it.label), label: it.label, a, key: it.key && it.key !== 'custom' && it.key !== 'ignore' ? it.key : '' });
    }
    return out.slice(0, 40);
  }

  /** Visible boxes you type or pick in, for telling a confirmation page from a form that thanks you in advance. */
  function boxCount() {
    let n = 0;
    for (const el of document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="search"]), textarea, select')) {
      if (visible(el) && !inSearch(el)) n++;
    }
    return n;
  }

  function markSubmitting() {
    if (S.done) return;
    S.submittedAt = Date.now();
    S.submitUrl = location.href;
    S.submitBoxes = boxCount();
    send({ type: 'submitting', learned: harvest() });
    clearTimeout(S.doneTimer);
    S.doneTimer = setTimeout(checkDone, 1500);
  }

  function onSubmit() {
    if (S.packet && !S.stopped) markSubmitting();
  }

  function onClick(e) {
    // A Submit click counts on a form, or on the last step of one the helper filled earlier in this tab.
    if (!S.packet || S.stopped || S.done || (S.seen < 2 && !S.filledOnce)) return;
    const path = e.composedPath ? e.composedPath() : [e.target];
    if (S.panel && path.includes(S.panel.host)) return;
    const btn = path.find((n) => n && n.nodeType === 1 && (n.tagName === 'BUTTON' || (n.tagName === 'INPUT' && /submit|button/i.test(n.type)) || n.getAttribute('role') === 'button'));
    if (!btn) return;
    const t = norm(btn.tagName === 'INPUT' ? btn.value : textOf(btn) || btn.getAttribute('aria-label'));
    if (t && t.length < 40 && SUBMIT_RX.test(t) && !NOT_SUBMIT_RX.test(t)) markSubmitting();
  }

  function confirmationText() {
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(t) {
        const p = t.parentElement;
        if (!p || p.closest('script, style, noscript, textarea, [aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n;
    let count = 0;
    while ((n = walker.nextNode()) && count++ < 6000) {
      const v = n.nodeValue;
      if (!v || v.length < 8) continue;
      if (!/thank|application|applied|received|submitted/i.test(v)) continue;
      if (!visible(n.parentElement)) continue;
      const box = n.parentElement.closest('h1, h2, h3, h4, p, div, section, li, span') || n.parentElement;
      const boxText = clean(box.innerText || box.textContent);
      for (const t of [clean(v), boxText.length <= 600 ? boxText : '']) {
        const m = t && DONE_RX.exec(t);
        if (!m) continue;
        const start = Math.max(0, t.lastIndexOf('.', m.index) + 1);
        const end = t.indexOf('.', m.index + m[0].length);
        return clean(t.slice(start, end > 0 ? Math.min(end + 1, start + 260) : start + 260));
      }
    }
    return '';
  }

  function checkDone() {
    if (S.done || S.stopped || !S.packet) return;
    const recent = S.submittedAt && Date.now() - S.submittedAt < 20 * 60 * 1000;
    if (!recent && !DONE_URL_RX.test(location.href)) return;
    const boxes = boxCount();
    const formGone = S.submitUrl ? location.href !== S.submitUrl || boxes <= Math.max(2, Math.floor((S.submitBoxes || 0) / 3)) : boxes <= 3;
    if (!formGone) return;
    const text = confirmationText();
    if (!text) return;
    S.done = { text, url: location.href, at: Date.now() };
    const meta = (n) => (document.querySelector('meta[property="' + n + '"]') || {}).content || '';
    clearMarks();
    send({ type: 'done', text, url: location.href, title: clean(document.title).slice(0, 160), company: meta('og:site_name') }).then(() => {
      if (TOP) renderPanel();
    });
  }

  function checkDoneSoon() {
    clearTimeout(S.doneTimer);
    S.doneTimer = setTimeout(checkDone, 500);
  }

  // ---------- watching the page ----------

  function watch() {
    if (S.observer) return;
    S.observer = new MutationObserver((muts) => {
      if (S.stopped || S.done) return;
      let frames = false;
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'IFRAME' || (n.querySelector && n.querySelector('iframe'))) frames = true;
        }
      }
      if (frames) {
        clearTimeout(S.frameTimer);
        S.frameTimer = setTimeout(() => send({ type: 'inject-frames' }), 1200);
      }
      schedule(700);
      if (S.submittedAt) checkDoneSoon();
    });
    S.observer.observe(document.documentElement, { childList: true, subtree: true });
    // A frame that loads or moves to a new page (an embedded form, its confirmation) gets the filler too.
    document.addEventListener('load', (e) => {
      if (e.target && e.target.tagName === 'IFRAME' && !S.stopped) {
        clearTimeout(S.frameTimer);
        S.frameTimer = setTimeout(() => send({ type: 'inject-frames' }), 400);
      }
    }, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('change', () => reportSoon(), true);
  }

  // ---------- marks on the page ----------

  const MARK_CSS = '[data-shortlist-mark="filled"]{outline:2px solid rgba(11,143,99,.65)!important;outline-offset:2px!important}' +
    '[data-shortlist-mark="check"]{outline:2px solid rgba(217,119,6,.85)!important;outline-offset:2px!important}' +
    '[data-shortlist-mark="left"]{outline:2px dashed rgba(195,48,74,.8)!important;outline-offset:2px!important}' +
    '[data-shortlist-flash]{outline:3px solid #0b8f63!important;outline-offset:3px!important;transition:outline-color .3s}';

  function markTarget(it) {
    const f = it.f;
    if (!f) return null;
    if (f.kind === 'file') return f.el.closest('label, [class*="upload"], [class*="drop"], [class*="file"], fieldset, div') || null;
    if (f.group && f.kind !== 'check') {
      let c = f.group[0].parentElement;
      while (c && !f.group.every((g) => c.contains(g))) c = c.parentElement;
      return c;
    }
    if (f.kind === 'combo') return f.el.closest('[class*="select__control"], [class*="control"]') || f.el;
    return f.el;
  }

  function paintMarks() {
    if (!document.getElementById('shortlist-mark-css')) {
      const st = document.createElement('style');
      st.id = 'shortlist-mark-css';
      st.textContent = MARK_CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    for (const it of S.items.values()) {
      const t = markTarget(it);
      if (!t) continue;
      const m = it.status === 'filled' ? 'filled' : it.status === 'check' ? 'check' : it.status === 'left' && it.required ? 'left' : '';
      if (m) t.setAttribute('data-shortlist-mark', m);
      else t.removeAttribute('data-shortlist-mark');
    }
  }

  function clearMarks() {
    for (const el of document.querySelectorAll('[data-shortlist-mark]')) el.removeAttribute('data-shortlist-mark');
    const st = document.getElementById('shortlist-mark-css');
    if (st) st.remove();
  }

  function goto(fid) {
    const it = S.items.get(fid);
    if (!it || !it.f) return;
    const t = markTarget(it) || it.f.el;
    t.scrollIntoView({ block: 'center', behavior: 'smooth' });
    try {
      (it.f.kind === 'file' ? t : it.f.el).focus({ preventScroll: true });
    } catch {
      /* fine */
    }
    t.setAttribute('data-shortlist-flash', '');
    setTimeout(() => t.removeAttribute('data-shortlist-flash'), 1600);
  }

  // ---------- reporting ----------

  function itemsOut() {
    const out = [];
    for (const [fid, it] of S.items) {
      if (it.f && !it.f.el.isConnected) {
        S.items.delete(fid);
        continue;
      }
      if (it.f && (it.status === 'left' || it.status === 'optional') && hasValue(it.f)) it.status = 'you';
      out.push({ fid, label: it.label, status: it.status, note: it.note || '', required: !!it.required, key: it.key || '', letterSpot: !!it.letterSpot, frameId: S.frameId });
    }
    return out;
  }

  function report() {
    if (S.stopped) return;
    const out = itemsOut();
    if (!S.done) paintMarks();
    if (TOP) renderPanel();
    else if (out.length || S.signin) send({ type: 'report', items: out, waiting: S.signin ? 'signin' : '' });
  }

  function reportSoon() {
    clearTimeout(S.reportTimer);
    S.reportTimer = setTimeout(report, 250);
  }

  // ---------- the panel ----------

  const PANEL_CSS = `
:host{all:initial}
.p{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:356px;max-width:calc(100vw - 32px);max-height:min(72vh,620px);display:flex;flex-direction:column;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0e1621;background:#fff;border:1px solid rgba(16,24,40,.12);border-radius:16px;box-shadow:0 24px 48px -20px rgba(16,24,40,.45);overflow:hidden}
.hd{display:flex;align-items:center;gap:10px;padding:12px 12px 10px 14px;border-bottom:1px solid rgba(16,24,40,.08)}
.mk{width:26px;height:26px;border-radius:8px;flex:none;background:linear-gradient(115deg,#0ea371,#14b8a6);display:grid;place-items:center}
.mk svg{width:16px;height:16px}
.tt{flex:1;min-width:0}
.tt b{display:block;font-size:13.5px}
.tt span{display:block;font-size:12px;color:#4d5968;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ib{all:unset;cursor:pointer;width:30px;height:30px;border-radius:9px;display:grid;place-items:center;color:#4d5968}
.ib:hover{background:rgba(16,24,40,.06)}
.ib:focus-visible,.bt:focus-visible,.go:focus-visible{outline:2px solid #0b8f63;outline-offset:2px}
.bd{padding:12px 14px 14px;overflow:auto;display:grid;gap:12px}
.sum{display:flex;gap:8px;flex-wrap:wrap}
.pill{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(11,143,99,.1);color:#0b7a55}
.pill.w{background:rgba(217,119,6,.12);color:#9a4f08}
.pill.r{background:rgba(195,48,74,.1);color:#b02a43}
.pill.n{background:rgba(16,24,40,.06);color:#4d5968}
h4{all:unset;display:block;font-size:12.5px;font-weight:750;color:#4d5968;margin:2px 0 -4px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
li{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:10px;background:rgba(16,24,40,.035)}
li .d{width:8px;height:8px;border-radius:50%;margin-top:6px;flex:none;background:#d97706}
li.r .d{background:#c3304a}
li .x{flex:1;min-width:0}
li .x b{display:block;font-weight:600;font-size:13px;overflow-wrap:anywhere}
li .x small{display:block;color:#4d5968;font-size:12px}
.go{all:unset;cursor:pointer;font-size:12px;font-weight:700;color:#0b7a55;padding:2px 6px;border-radius:6px;flex:none}
.go:hover{background:rgba(11,143,99,.1)}
p{margin:0}
.mu{color:#4d5968;font-size:12.5px}
.row{display:flex;gap:8px;flex-wrap:wrap}
.bt{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-weight:650;font-size:13px;padding:8px 12px;border-radius:10px;background:rgba(16,24,40,.06);color:#0e1621}
.bt:hover{background:rgba(16,24,40,.1)}
.bt.pr{background:#0b8f63;color:#fff}
.bt.pr:hover{background:#0a7d57}
.note{padding:10px 12px;border-radius:12px;background:rgba(11,143,99,.08);color:#0e1621;font-size:12.5px}
.ok{display:flex;gap:10px;align-items:flex-start}
.ok i{width:28px;height:28px;border-radius:50%;background:#0b8f63;flex:none;display:grid;place-items:center}
.ok i svg{width:16px;height:16px}
.q{font-style:italic;color:#0e1621}
.p.min .bd{display:none}
.p.min{width:auto}
.p.min .hd{border-bottom:0}
@media (max-width:520px){.p{right:8px;left:8px;bottom:8px;width:auto;max-width:none}}
@media (prefers-color-scheme:dark){
.p{background:#131a21;color:#e8edf2;border-color:rgba(255,255,255,.1)}
.hd{border-color:rgba(255,255,255,.08)}
.tt span,.mu,li .x small,h4{color:#9ca8b6}
.ib{color:#9ca8b6}.ib:hover{background:rgba(255,255,255,.08)}
li{background:rgba(255,255,255,.05)}
.bt{background:rgba(255,255,255,.08);color:#e8edf2}.bt:hover{background:rgba(255,255,255,.12)}
.bt.pr{background:#12a777;color:#04130d}
.pill{background:rgba(18,167,119,.16);color:#5fd5a8}
.pill.w{background:rgba(217,119,6,.18);color:#f0b45e}
.pill.r{background:rgba(195,48,74,.2);color:#f08ba0}
.pill.n{background:rgba(255,255,255,.08);color:#9ca8b6}
.note{background:rgba(18,167,119,.12);color:#e8edf2}
.q{color:#e8edf2}
.go{color:#5fd5a8}.go:hover{background:rgba(18,167,119,.14)}
}`;

  const MARK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  }

  function ensurePanel() {
    if (S.panel && S.panel.host.isConnected) return S.panel;
    const host = document.createElement('shortlist-helper');
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = PANEL_CSS;
    const box = el('div', { class: 'p', role: 'region', 'aria-label': 'Shortlist helper' });
    root.append(style, box);
    document.documentElement.appendChild(host);
    S.panel = { host, root, box };
    return S.panel;
  }

  function allItems() {
    const list = itemsOut();
    for (const items of S.frames.values()) list.push(...items);
    return list;
  }

  function renderPanel() {
    if (!TOP || S.stopped) return;
    const items = allItems();
    const waiting = S.signin || Array.from(S.frames.values()).some((x) => x.waiting === 'signin');
    if (S.inherited && !items.length && !S.done) {
      if (S.panel) S.panel.host.remove();
      return;
    }
    if (S.hidden) {
      if (S.panel) S.panel.host.style.display = 'none';
      return;
    }
    const { host, box } = ensurePanel();
    host.style.display = '';
    box.className = 'p' + (S.collapsed ? ' min' : '');
    const job = S.packet.job || {};
    const filled = items.filter((i) => i.status === 'filled').length;
    const check = items.filter((i) => i.status === 'check');
    const left = items.filter((i) => i.status === 'left' && (i.required || i.key));
    const mine = items.filter((i) => i.status === 'skipped').length;
    const consent = items.filter((i) => i.status === 'consent').length;
    const spot = items.find((i) => i.letterSpot && i.status === 'optional');
    const head = el('div', { class: 'hd' },
      el('span', { class: 'mk', html: MARK_SVG }),
      el('div', { class: 'tt' },
        el('b', null, S.done ? 'Application sent' : 'Shortlist helper'),
        el('span', null, S.packet.manual ? 'Filling with your Shortlist details' : (job.title || 'Your kit') + (job.company ? ' at ' + job.company : '')),
      ),
      el('button', { class: 'ib', type: 'button', 'aria-label': S.collapsed ? 'Expand' : 'Collapse', title: S.collapsed ? 'Expand' : 'Collapse', onclick: () => { S.collapsed = !S.collapsed; renderPanel(); }, html: S.collapsed ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg>' : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>' }),
      el('button', { class: 'ib', type: 'button', 'aria-label': 'Hide the helper', title: 'Hide (open it again from the Shortlist button in the toolbar)', onclick: () => { S.hidden = true; renderPanel(); }, html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' }),
    );
    const body = el('div', { class: 'bd' });
    if (S.done) {
      body.append(
        el('div', { class: 'ok' }, el('i', { html: MARK_SVG }), el('div', null,
          el('p', null, S.packet.manual ? 'The site confirmed your application. The helper saved proof.' : 'The site confirmed your application. It is on your Shortlist tracker as Applied, with this proof.'),
          S.done.text ? el('p', { class: 'mu q' }, '"' + S.done.text + '"') : null,
        )),
        el('p', { class: 'mu' }, 'Saved ' + new Date(S.done.at || Date.now()).toLocaleString() + '. A screenshot is kept in the helper.'),
      );
    } else if (waiting) {
      body.append(el('p', null, 'Sign in or create your account on this site. Passwords are yours: the helper never fills them. It fills the application on the next step.'));
    } else if (!items.length) {
      body.append(
        el('p', null, 'Open the application form. If the page shows an Apply button, click it, and the helper fills the form as soon as it appears.'),
        el('div', { class: 'row' }, el('button', { class: 'bt', type: 'button', onclick: () => send({ type: 'refill' }) }, 'Look again')),
      );
    } else {
      body.append(el('div', { class: 'sum' },
        el('span', { class: 'pill' }, filled + ' filled'),
        check.length ? el('span', { class: 'pill w' }, check.length + ' to check') : null,
        left.length ? el('span', { class: 'pill r' }, left.length + ' for you') : null,
      ));
      const row = (i, cls) => el('li', { class: cls }, el('span', { class: 'd' }), el('div', { class: 'x' }, el('b', null, i.label), i.note ? el('small', null, i.note) : null), el('button', { class: 'go', type: 'button', onclick: () => gotoAny(i) }, 'Go to'));
      if (check.length) body.append(el('h4', null, 'Check these'), el('ul', null, check.map((i) => row(i, 'w'))));
      if (left.length) body.append(el('h4', null, 'Answer these yourself'), el('ul', null, left.map((i) => row(i, 'r'))));
      if (mine || consent) {
        const bits = [];
        if (mine) bits.push(mine + (mine === 1 ? ' question about you' : ' questions about you') + ' (such as gender, race, disability or veteran status) are yours to answer or skip.');
        if (consent) bits.push(consent === 1 ? 'A consent box is left for you to read and tick.' : consent + ' consent boxes are left for you to read and tick.');
        body.append(el('p', { class: 'mu' }, bits.join(' ')));
      }
      const actions = el('div', { class: 'row' }, el('button', { class: 'bt', type: 'button', onclick: () => send({ type: 'refill' }) }, 'Fill again'));
      if (S.packet.letter) actions.append(el('button', { class: 'bt', type: 'button', onclick: copyLetter }, 'Copy cover letter'));
      if (spot) actions.append(el('button', { class: 'bt', type: 'button', onclick: () => putLetter(spot) }, 'Add letter to ' + (spot.label.length > 26 ? 'the message box' : spot.label)));
      body.append(actions, el('p', { class: 'note' }, 'Check every answer, then press Submit on the page yourself. The helper never submits for you. When the site confirms, it saves proof and marks the job Applied.'));
    }
    box.replaceChildren(head, body);
  }

  function gotoAny(i) {
    if (i.frameId && i.frameId !== S.frameId) send({ type: 'goto', fid: i.fid, frameId: i.frameId });
    else goto(i.fid);
  }

  async function copyLetter() {
    try {
      await navigator.clipboard.writeText(S.packet.letter);
      flashNote('Cover letter copied. Paste it where the site asks for one.');
    } catch {
      flashNote('Copy did not work here. Open the kit in Shortlist to copy the letter.');
    }
  }

  function putLetter(spot) {
    const it = S.items.get(spot.fid);
    if (it && it.f && !hasValue(it.f)) {
      setValue(it.f.el, S.packet.letter);
      it.status = 'check';
      it.note = 'Your cover letter. Read it once here.';
      it.letterSpot = false;
      report();
    }
  }

  function flashNote(text) {
    if (!S.panel) return;
    const n = el('p', { class: 'note', role: 'status' }, text);
    const bd = S.panel.box.querySelector('.bd');
    if (bd) bd.prepend(n);
  }

  // ---------- messages from the helper ----------

  try {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (!msg) return;
      if (msg.type === 'hide-for-shot') {
        if (!TOP) return;
        if (S.panel) S.panel.host.style.display = 'none';
        clearMarks();
        requestAnimationFrame(() => requestAnimationFrame(() => reply({ ok: true })));
        return true;
      }
      if (msg.type === 'frame-report' && TOP) {
        S.frames.set(msg.frameId, Object.assign(msg.items.map((i) => Object.assign(i, { frameId: msg.frameId })), { waiting: msg.waiting }));
        renderPanel();
      } else if (msg.type === 'success' && TOP) {
        S.done = S.done || { text: msg.text, at: Date.now() };
        clearMarks();
        renderPanel();
      } else if (msg.type === 'refill') {
        // Retry what is still empty, including anything the site cleared. What has a value stays as it is.
        for (const [fid, it] of S.items) if (!it.f || !it.f.el.isConnected || !hasValue(it.f)) S.items.delete(fid);
        schedule(0);
      } else if (msg.type === 'goto') {
        goto(msg.fid);
      } else if (msg.type === 'show') {
        S.hidden = false;
        S.collapsed = false;
        renderPanel();
      } else if (msg.type === 'stop') {
        stop();
      } else if (msg.type === 'wake') {
        start();
      }
    });
  } catch {
    return;
  }

  function stop() {
    S.stopped = true;
    S.packet = null;
    clearTimeout(S.timer);
    if (S.observer) S.observer.disconnect();
    S.observer = null;
    clearMarks();
    if (S.panel) S.panel.host.remove();
    S.panel = null;
  }

  async function start() {
    const r = await send({ type: 'hello' });
    if (!r || !r.packet) {
      if (S.packet) stop();
      return;
    }
    const changed = !S.packet || S.packet.id !== r.packet.id;
    S.packet = r.packet;
    S.frameId = r.frameId || 0;
    S.inherited = !!r.inherited;
    S.filledOnce = !!r.filledOnce;
    S.submittedAt = r.submittedAt || 0;
    S.done = r.done || null;
    S.stopped = false;
    if (changed) {
      S.items.clear();
      S.files = {};
      S.fids = new WeakMap();
      S.usedFile = null;
      S.hidden = false;
    }
    if (TOP) renderPanel();
    if (S.done) return;
    watch();
    if (S.submittedAt || DONE_URL_RX.test(location.href)) checkDone();
    if (!S.done) schedule(document.readyState === 'complete' ? 150 : 600);
  }

  start();
})();
