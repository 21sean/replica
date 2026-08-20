/* The project list and the published-apps view, plus the cached roster both
   read from. */

import { $, el, ic } from './dom.js';
import { esc, timeAgo } from './format.js';
import { openProject } from './ide.js';
import { showView } from './main.js';
import { renderSecurity } from './security.js';
import { confirmDialog, isPublished, openMenu, promptDialog, setPublished, toast } from './ui.js';

export let projects = [];            // cached list from /api/projects

// ─────────────────────────────────────────────── projects
export async function refreshProjects() {
  try {
    const j = await (await fetch('/api/projects')).json();
    projects = j.projects || [];
  } catch { projects = []; }
  renderProjects();
  renderPublished();
  renderSecurity();
}

let projQuery = '';
export function wireProjectsView() {
  $('#projSearch').addEventListener('input', (e) => { projQuery = e.target.value.toLowerCase(); renderProjects(); });
  $('#projNew').onclick = () => { showView('home'); $('#homePrompt').focus(); };
  $('#promoAbout').onclick = () => $('#docsModal').classList.remove('hidden');
}

function projectMenuItems(p) {
  return [
    { label: 'Open in workspace', icon: 'code', onClick: () => openProjectById(p.id) },
    { label: 'Open preview in new tab', icon: 'ext', onClick: () => window.open(`/preview/${p.id}/`, '_blank') },
    { label: 'Duplicate project', icon: 'copy', onClick: () => duplicateProject(p) },
    { label: 'Download ZIP', icon: 'import', onClick: () => downloadProject(p) },
    { type: 'sep' },
    isPublished(p.id)
      ? { label: 'Unpublish', icon: 'globe', onClick: async () => { if (await setPublished(p.id, false)) { toast('Unpublished', `${p.name} no longer has a public URL.`); renderProjects(); renderPublished(); renderSecurity(); } } }
      : { label: 'Publish', icon: 'globe', onClick: async () => { if (await setPublished(p.id, true)) { toast('Published', `${p.name} is now served at /apps/${p.id}/`, 'ok'); renderProjects(); renderPublished(); renderSecurity(); } } },
    { label: 'Rename', icon: 'pen', onClick: () => renameProject(p) },
    { type: 'sep' },
    { label: 'Delete project', icon: 'trash', danger: true, onClick: () => deleteProject(p) },
  ];
}

function renderProjects() {
  const grid = $('#projGrid');
  grid.innerHTML = '';
  const list = projects.filter((p) =>
    !projQuery || (p.name + ' ' + (p.description || '')).toLowerCase().includes(projQuery));
  $('#projEmpty').classList.toggle('hidden', projects.length > 0);
  for (const p of list) {
    const card = el(`<div class="proj-card" role="button" tabindex="0">
      <button class="icon-btn pc-menu" title="Project options">${ic('dots')}</button>
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.description || 'No description')}</p>
      <div class="pc-foot">
        <span class="when">Updated ${timeAgo(p.updatedAt)}</span>
        ${isPublished(p.id) ? '<span class="badge badge-blue">Published</span>' : ''}
      </div></div>`);
    card.addEventListener('click', (e) => { if (!e.target.closest('.pc-menu')) openProjectById(p.id); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openProjectById(p.id); });
    $('.pc-menu', card).addEventListener('click', (e) => {
      e.stopPropagation();
      openMenu(e.currentTarget, projectMenuItems(p), { align: 'end' });
    });
    grid.appendChild(card);
  }
  if (projects.length && !list.length) {
    grid.appendChild(el(`<div class="empty" style="grid-column:1/-1">
      <div class="empty-ic">${ic('search')}</div><h3>No matches</h3>
      <p>No project matches that search.</p></div>`));
  }
}

function downloadProject(p) {
  const link = document.createElement('a');
  link.href = `/api/projects/${p.id}/archive.zip`;
  link.download = `${p.id}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast('ZIP export started', `${p.name} is being packaged for download.`, 'ok');
}

async function duplicateProject(p) {
  try {
    const r = await fetch(`/api/projects/${p.id}/duplicate`, { method: 'POST' });
    const copy = await r.json();
    if (!r.ok || copy.error) return toast('Duplicate failed', copy.error || `HTTP ${r.status}`, 'warn');
    toast('Project duplicated', `${copy.name} is ready to edit.`, 'ok');
    await refreshProjects();
  } catch (e) {
    toast('Duplicate failed', e.message, 'warn');
  }
}

async function renameProject(p) {
  const name = await promptDialog({ title: 'Rename project', label: 'Project name', value: p.name, confirmText: 'Rename' });
  if (!name || name === p.name) return;
  await fetch('/api/projects/' + p.id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  toast('Project renamed', `Now called ${name}.`, 'ok');
  refreshProjects();
}

async function deleteProject(p) {
  const ok = await confirmDialog({
    title: `Delete ${p.name}?`,
    desc: 'This permanently deletes the project folder and all of its files from your disk. This cannot be undone.',
    confirmText: 'Delete project',
    danger: true,
  });
  if (!ok) return;
  await fetch('/api/projects/' + p.id, { method: 'DELETE' });
  toast('Project deleted', `${p.name} was removed.`);
  refreshProjects();
}

export async function openProjectById(id) {
  const p = projects.find((x) => x.id === id);
  if (p) return openProject(p);
  await refreshProjects();
  const q = projects.find((x) => x.id === id);
  if (q) openProject(q);
}

// ─────────────────────────────────────────────── published view
function renderPublished() {
  const list = $('#pubList');
  list.innerHTML = '';
  const pubs = projects.filter((p) => isPublished(p.id));
  $('#pubEmpty').classList.toggle('hidden', pubs.length > 0);
  for (const p of pubs) {
    const row = el(`<div class="pub-row">
      <div class="pub-ic">${ic('globe')}</div>
      <div class="pub-info">
        <div class="pub-name">${esc(p.name)}</div>
        <div class="pub-sub">Served at <code>/apps/${esc(p.id)}/</code>, updated ${timeAgo(p.updatedAt)}</div>
      </div>
      <button class="btn btn-secondary btn-sm" data-act="view">${ic('ext')} View app</button>
      <button class="icon-btn" data-act="menu" title="Options">${ic('dots')}</button>
    </div>`);
    $('[data-act="view"]', row).onclick = () => window.open(`/apps/${p.id}/`, '_blank');
    $('[data-act="menu"]', row).onclick = (e) => openMenu(e.currentTarget, [
      { label: 'Open in workspace', icon: 'code', onClick: () => openProjectById(p.id) },
      { label: 'Copy app link', icon: 'ext', onClick: () => { navigator.clipboard?.writeText(`${location.origin}/apps/${p.id}/`); toast('Link copied', `${location.origin}/apps/${p.id}/`, 'ok'); } },
      { label: 'Unpublish', icon: 'globe', onClick: async () => { if (await setPublished(p.id, false)) { renderPublished(); renderProjects(); toast('Unpublished', `${p.name} no longer has a public URL.`); } } },
    ], { align: 'end' });
    list.appendChild(row);
  }
}
