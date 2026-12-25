export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
export const fill = (el, ...kids) => { el.replaceChildren(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false)); return el; };

let holder;
export function toast(text, { action, run, ms = 6000, level = 'info' } = {}) {
  holder ??= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast.' + level, {}, h('span', {}, text), action && h('button.link', { onclick: () => { t.remove(); run(); } }, action), h('button.x', { 'aria-label': 'Close', onclick: () => t.remove() }, '×'));
  holder.append(t);
  if (ms) setTimeout(() => t.remove(), ms);
  return t;
}
export function dialog(title, body, { wide = false, onclose } = {}) {
  const d = h('dialog' + (wide ? '.wide' : ''), {}, h('header', {}, h('h2', {}, title), h('button.x', { 'aria-label': 'Close', onclick: () => d.close() }, '×')), h('div.body', {}, body));
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  d.addEventListener('pointerdown', (e) => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
export function menu(button, items) {
  const pop = h('div.menu', { role: 'menu' });
  const close = () => { pop.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); };
  const away = (e) => { if (!pop.contains(e.target)) { close(); if (button.contains(e.target)) { e.preventDefault(); button.dataset.shut = '1'; setTimeout(() => delete button.dataset.shut, 300); } } };
  const key = (e) => {
    const all = [...pop.querySelectorAll('button')], i = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { close(); button.focus(); } else if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus(); else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length].focus(); else return;
    e.preventDefault(); e.stopPropagation();
  };
  if (button.dataset.shut) return;
  for (const it of items.filter(Boolean)) pop.append(it === '-' ? h('hr') : h('button', { role: 'menuitem', onclick: () => { close(); it.run(); } }, h('b', {}, it.label), it.note && h('small', {}, it.note)));
  document.body.append(pop);
  const r = button.getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`; pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
  document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', key, true);
  pop.querySelector('button')?.focus();
}
