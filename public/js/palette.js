/* The command palette (ctrl-k). */

import { $, $$, el, ic } from './dom.js';
import { esc, timeAgo } from './format.js';
import { showView } from './main.js';
import { openProjectById, projects, refreshProjects } from './projects.js';
import { closeSettings, openSettings } from './settings.js';
import { menuState } from './ui.js';

// ─────────────────────────────────────────────── command palette
export function wireCommandPalette() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdk(); }
    if (e.key === 'Escape' && !menuState) {
      if (!$('#cmdkModal').classList.contains('hidden')) return $('#cmdkModal').classList.add('hidden');
      if (!$('#docsModal').classList.contains('hidden')) return $('#docsModal').classList.add('hidden');
      if (!$('#settings').classList.contains('hidden')) return closeSettings();
    }
  });
  $('#cmdkInput').addEventListener('input', renderCmdk);
  $('#cmdkInput').addEventListener('keydown', (e) => {
    const items = $$('#cmdkList .menu-item');
    let idx = items.findIndex((x) => x.classList.contains('focused'));
    if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(idx + 1, items.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(idx - 1, 0); }
    else if (e.key === 'Enter') { e.preventDefault(); items[Math.max(idx, 0)]?.click(); return; }
    else return;
    items.forEach((x, j) => x.classList.toggle('focused', j === idx));
    items[idx]?.scrollIntoView({ block: 'nearest' });
  });
}
export function openCmdk() {
  $('#cmdkModal').classList.remove('hidden');
  $('#cmdkInput').value = '';
  renderCmdk();
  refreshProjects().then(renderCmdk);
  setTimeout(() => $('#cmdkInput').focus(), 0);
}
function closeCmdk() { $('#cmdkModal').classList.add('hidden'); }

function cmdkActions() {
  return [
    { label: 'Create something new', icon: 'plus', run: () => { showView('home'); $('#homePrompt').focus(); } },
    { label: 'Import code or design', icon: 'import', run: () => $('#importInput').click() },
    { label: 'Go to Projects', icon: 'grid', run: () => showView('projects') },
    { label: 'Go to Published Projects', icon: 'globe', run: () => showView('published') },
    { label: 'Go to Integrations', icon: 'layers', run: () => showView('integrations') },
    { label: 'Go to Security', icon: 'shield', run: () => showView('security') },
    { label: 'Open Settings', icon: 'gear', run: () => openSettings() },
    { label: 'Documentation', icon: 'book', run: () => $('#docsModal').classList.remove('hidden') },
  ];
}
function renderCmdk() {
  const q = $('#cmdkInput').value.trim().toLowerCase();
  const list = $('#cmdkList');
  list.innerHTML = '';
  const acts = cmdkActions().filter((a) => !q || a.label.toLowerCase().includes(q));
  const projs = projects.filter((p) => !q || p.name.toLowerCase().includes(q));
  if (projs.length) {
    list.appendChild(el('<div class="menu-label">Projects</div>'));
    for (const p of projs.slice(0, 6)) {
      const b = el(`<button class="menu-item">${ic('folder')}<span>${esc(p.name)}</span><span class="mi-sub">${esc(timeAgo(p.updatedAt))}</span></button>`);
      b.onclick = () => { closeCmdk(); openProjectById(p.id); };
      list.appendChild(b);
    }
  }
  if (acts.length) {
    list.appendChild(el('<div class="menu-label">Actions</div>'));
    for (const a of acts) {
      const b = el(`<button class="menu-item">${ic(a.icon)}<span>${esc(a.label)}</span></button>`);
      b.onclick = () => { closeCmdk(); a.run(); };
      list.appendChild(b);
    }
  }
  if (!projs.length && !acts.length) list.appendChild(el('<div class="cmdk-empty">No results found.</div>'));
  const first = $('.menu-item', list);
  first?.classList.add('focused');
}
