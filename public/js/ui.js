/* Toasts, the floating menu engine, the select built on top of it, and
   dialogs. Presentation only: nothing here knows what a project is. */

import { $, $$, el, ic } from './dom.js';
import { esc } from './format.js';
import { projects } from './projects.js';

export function isPublished(id) {
  const p = projects.find((x) => x.id === id);
  return !!(p && p.published);
}
export async function setPublished(id, on) {
  try {
    await fetch('/api/projects/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ published: on }),
    });
  } catch (e) {
    toast('Could not update', e.message, 'warn');
    return false;
  }
  const p = projects.find((x) => x.id === id);
  if (p) p.published = on;
  return true;
}

export function toast(title, desc = '', kind = 'info') {
  const icons = { info: 'info', ok: 'check', warn: 'warn' };
  const t = el(`<div class="toast ${kind}">${ic(icons[kind] || 'info')}<div>
    <div class="toast-title">${esc(title)}</div>${desc ? `<div class="toast-desc">${esc(desc)}</div>` : ''}</div></div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 220); }, 4000);
}

export function makeCopyAction(text) {
  const row = el(`<div class="turn-actions">
    <button class="turn-copy" title="Copy response">${ic('copy')}<span>Copy response</span></button>
  </div>`);
  const button = $('button', row);
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.innerHTML = `${ic('check')}<span>Copied</span>`;
      setTimeout(() => { button.innerHTML = `${ic('copy')}<span>Copy response</span>`; }, 1400);
    } catch (e) {
      toast('Copy failed', e.message, 'warn');
    }
  };
  return row;
}

export let menuState = null;
function closeMenu() {
  if (!menuState) return;
  menuState.el.remove();
  menuState.anchor?.setAttribute('aria-expanded', 'false');
  document.removeEventListener('mousedown', menuState.onDown, true);
  document.removeEventListener('keydown', menuState.onKey, true);
  window.removeEventListener('resize', menuState.close);
  menuState = null;
}
export function openMenu(anchor, items, opts = {}) {
  if (menuState && menuState.anchor === anchor) { closeMenu(); return; }
  closeMenu();
  const menu = el('<div class="menu" role="menu"></div>');
  for (const item of items) {
    if (item.type === 'sep') { menu.appendChild(el('<div class="menu-sep"></div>')); continue; }
    if (item.type === 'label') { menu.appendChild(el(`<div class="menu-label">${esc(item.label)}</div>`)); continue; }
    const b = el(`<button class="menu-item${item.danger ? ' danger' : ''}" role="menuitem">
      ${item.icon ? ic(item.icon) : ''}<span>${esc(item.label)}</span>
      ${item.checked ? `<span class="mi-check">${ic('check')}</span>` : item.sub ? `<span class="mi-sub">${esc(item.sub)}</span>` : ''}
    </button>`);
    b.addEventListener('click', () => { closeMenu(); item.onClick?.(); });
    menu.appendChild(b);
  }
  document.body.appendChild(menu);

  const r = anchor.getBoundingClientRect();
  if (opts.matchWidth) menu.style.minWidth = r.width + 'px';
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = opts.align === 'end' ? r.right - mw : r.left;
  left = Math.max(8, Math.min(left, innerWidth - mw - 8));
  let top = r.bottom + 6;
  if (top + mh > innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  anchor.setAttribute('aria-expanded', 'true');

  const focusables = $$('.menu-item', menu);
  let fi = -1;
  const setFocus = (i) => {
    fi = (i + focusables.length) % focusables.length;
    focusables.forEach((f, j) => f.classList.toggle('focused', j === fi));
    focusables[fi]?.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); anchor.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setFocus(fi + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFocus(fi - 1); }
  };
  const onDown = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  document.addEventListener('mousedown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  const close = () => closeMenu();
  window.addEventListener('resize', close);
  menuState = { el: menu, anchor, onDown, onKey, close };
}

// custom select built on the menu engine
export function makeSelect(btn, cfg) {
  const render = () => {
    const v = cfg.get();
    const opt = cfg.options().find((o) => o.value === v);
    $('.sel-val', btn).textContent = opt ? opt.label : (cfg.placeholder || 'Select');
  };
  btn.addEventListener('click', () => {
    const opts = cfg.options();
    if (!opts.length) { toast('No models found', 'Is Ollama running? Start it and try again.', 'warn'); return; }
    openMenu(btn, opts.map((o) => ({
      label: o.label, sub: o.sub, checked: o.value === cfg.get(),
      onClick: () => { cfg.set(o.value); render(); },
    })), { matchWidth: cfg.matchWidth !== false, align: cfg.align });
  });
  btn._render = render;
  render();
  return { render };
}

export function wireStaticDialogs() {
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => $('#' + b.dataset.close).classList.add('hidden')));
  $$('.dlg-backdrop').forEach((m) => m.addEventListener('mousedown', (e) => {
    if (e.target === m && m.id !== 'onboarding') m.classList.add('hidden');
  }));
}
function dynamicDialog(build) {
  return new Promise((resolve) => {
    const backdrop = el('<div class="dlg-backdrop"></div>');
    const done = (v) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); done(null); }
    };
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) done(null); });
    document.addEventListener('keydown', onKey, true);
    backdrop.appendChild(build(done));
    $('#dlgHost').appendChild(backdrop);
  });
}
export function confirmDialog({ title, desc, confirmText = 'Confirm', danger = false }) {
  return dynamicDialog((done) => {
    const d = el(`<div class="dlg">
      <div class="dlg-head"><h2>${esc(title)}</h2></div>
      <p class="dlg-desc">${esc(desc)}</p>
      <div class="dlg-foot">
        <button class="btn btn-secondary" data-act="cancel">Cancel</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmText)}</button>
      </div></div>`);
    $('[data-act="cancel"]', d).onclick = () => done(false);
    $('[data-act="ok"]', d).onclick = () => done(true);
    setTimeout(() => $('[data-act="cancel"]', d).focus(), 0);
    return d;
  }).then((v) => !!v);
}
export function promptDialog({ title, desc = '', label = '', value = '', placeholder = '', confirmText = 'Save' }) {
  return dynamicDialog((done) => {
    const d = el(`<div class="dlg">
      <div class="dlg-head"><h2>${esc(title)}</h2></div>
      ${desc ? `<p class="dlg-desc">${esc(desc)}</p>` : ''}
      ${label ? `<label class="label">${esc(label)}</label>` : '<div style="height:10px"></div>'}
      <input class="input" spellcheck="false" autocomplete="off">
      <div class="dlg-foot">
        <button class="btn btn-secondary" data-act="cancel">Cancel</button>
        <button class="btn btn-primary" data-act="ok">${esc(confirmText)}</button>
      </div></div>`);
    const input = $('input', d);
    input.value = value;
    input.placeholder = placeholder;
    const submit = () => done(input.value.trim() || null);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    $('[data-act="cancel"]', d).onclick = () => done(null);
    $('[data-act="ok"]', d).onclick = submit;
    setTimeout(() => { input.focus(); input.select(); }, 0);
    return d;
  });
}
