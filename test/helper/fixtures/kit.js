// Test stand-ins for how application sites behave. A control's value reaches STATE only through the events a
// framework such as React listens to, so a helper that changes the DOM without telling the page fails the tests.
// Dropdowns, listboxes and yes or no buttons work like the real widgets: type, wait for options, click one.
window.STATE = {};

function bindValue(el, key) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  let tracked = desc.get.call(el);
  // Like React's value tracker: a value set through the element itself is remembered, so it does not count as a change.
  Object.defineProperty(el, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { tracked = String(v); desc.set.call(this, v); } });
  const on = () => {
    const now = desc.get.call(el);
    if (now !== tracked) {
      tracked = now;
      STATE[key] = el instanceof HTMLSelectElement ? el.options[el.selectedIndex].text : now;
    }
  };
  el.addEventListener('input', on);
  el.addEventListener('change', on);
}

function bindCheck(el, key) {
  el.addEventListener('change', () => { STATE[key] = el.checked; });
}

function bindRadios(name, key) {
  for (const r of document.querySelectorAll('input[type="radio"][name="' + name + '"]')) r.addEventListener('change', () => { if (r.checked) STATE[key] = r.value; });
}

function bindFile(el, key) {
  el.addEventListener('change', () => {
    const f = el.files && el.files[0];
    STATE[key] = f ? { name: f.name, size: f.size, type: f.type } : null;
  });
}

let uid = 0;

/** A searchable dropdown in the style of react-select: an input with role combobox and a list that appears as you type. */
function combo(box, key, options, opts) {
  opts = opts || {};
  const input = box.querySelector('input');
  const shown = box.querySelector('.single-value');
  const list = document.createElement('div');
  list.id = 'list-' + ++uid;
  list.setAttribute('role', 'listbox');
  list.className = 'menu';
  list.hidden = true;
  box.appendChild(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  let tracked = '';
  Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { tracked = String(v); desc.set.call(this, v); } });
  const render = (q) => {
    const want = String(q || '').toLowerCase();
    const hits = options.filter((o) => !want || o.toLowerCase().includes(want));
    list.replaceChildren(...hits.map((o, i) => {
      const d = document.createElement('div');
      d.setAttribute('role', 'option');
      d.id = list.id + '-option-' + i;
      d.className = 'select__option';
      d.textContent = o;
      d.addEventListener('mousedown', (e) => e.preventDefault());
      d.addEventListener('click', () => {
        STATE[key] = o;
        shown.textContent = o;
        desc.set.call(input, '');
        tracked = '';
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
      });
      return d;
    }));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const slow = opts.delay || 0;
  input.addEventListener('input', () => {
    const now = desc.get.call(input);
    if (now === tracked) return;
    tracked = now;
    if (opts.free) STATE[key + '_typed'] = now;
    if (slow) setTimeout(() => render(now), slow);
    else render(now);
  });
  input.addEventListener('mousedown', () => render(desc.get.call(input)));
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 200));
}

/** A Workday style listbox: a button that opens a popup of options at the end of the page. */
function listbox(btn, key, options) {
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.type = 'button';
  btn.textContent = 'Select One';
  btn.addEventListener('click', () => {
    document.querySelectorAll('.popup').forEach((p) => p.remove());
    const pop = document.createElement('div');
    pop.className = 'popup';
    pop.setAttribute('role', 'listbox');
    for (const o of options) {
      const d = document.createElement('div');
      d.setAttribute('role', 'option');
      d.innerHTML = '<div>' + o + '</div>';
      d.addEventListener('click', () => {
        STATE[key] = o;
        btn.textContent = o;
        pop.remove();
      });
      pop.appendChild(d);
    }
    document.body.appendChild(pop);
  });
}

/** Yes or no buttons in the style of Ashby. */
function yesNo(box, key) {
  for (const b of box.querySelectorAll('button')) {
    b.type = 'button';
    b.addEventListener('click', () => {
      for (const x of box.querySelectorAll('button')) x.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-pressed', 'true');
      STATE[key] = b.textContent.trim();
    });
  }
}

/** Checks that required answers reached the page, then runs done(). Returns the names still missing. */
function submitWhen(form, required, done) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const missing = required.filter((k) => STATE[k] === undefined || STATE[k] === '' || STATE[k] === null || STATE[k] === false);
    window.MISSING = missing;
    const err = document.getElementById('errors');
    if (missing.length) {
      if (err) err.textContent = 'Please complete: ' + missing.join(', ');
      return;
    }
    done();
  });
}
