/* The code tab: the file tree, the editor and its highlight overlay, the
   readonly view of a file the agent is still writing, and file operations. */

import { $, $$, el, ic } from './dom.js';
import { esc } from './format.js';
import { highlight } from './highlight.js';
import { current } from './ide.js';
import { schedulePreview } from './preview.js';
import { confirmDialog, promptDialog } from './ui.js';

export let openFile = null;
export let editorDirty = false;

// ─────────────────────────────────────────────── code tab
const FILE_ICONS = { html: 'web', css: 'brush', js: 'code', mjs: 'code', json: 'code', md: 'book', py: 'code', svg: 'pen', txt: 'file' };
function fileIcon(p) {
  return FILE_ICONS[p.split('.').pop().toLowerCase()] || 'file';
}

export async function loadTree() {
  if (!current) return;
  const j = await (await fetch(`/api/projects/${current.id}/files`)).json();
  const tree = $('#fileTree');
  tree.innerHTML = '';
  if (!j.files.length) {
    tree.appendChild(el('<div class="ft-dir" style="padding:12px 8px">no files yet</div>'));
    return;
  }
  let lastDir = null;
  for (const f of j.files) {
    const parts = f.path.split('/');
    const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
    if (dir !== lastDir && dir) {
      tree.appendChild(el(`<div class="ft-dir">${ic('folder')} ${esc(dir)}/</div>`));
    }
    lastDir = dir;
    const b = el(`<button class="ft-file${f.path === openFile ? ' active' : ''}" title="${esc(f.path)}">
      ${ic(fileIcon(f.path))}<span>${esc(parts[parts.length - 1])}</span></button>`);
    b.onclick = () => loadFile(f.path);
    tree.appendChild(b);
  }
}

export async function loadFile(path, { force = false } = {}) {
  if (path === openFile && !editorDirty && !force) return;
  if (editorDirty && !force) {
    const ok = await confirmDialog({
      title: 'Discard unsaved changes?',
      desc: `${openFile} has edits that are not saved yet.`,
      confirmText: 'Discard changes',
      danger: true,
    });
    if (!ok) return;
  }
  const j = await (await fetch(`/api/projects/${current.id}/file?path=${encodeURIComponent(path)}`)).json();
  if (j.error) {
    if (path === openFile) closeEditor();  // open file was deleted (e.g. by the agent)
    return;
  }
  openFile = path;
  livePath = null;
  $('#editor').classList.remove('streaming');
  $('#editor').value = j.content;
  $('#editor').disabled = false;
  $('#btnSaveFile').disabled = false;
  $('#btnDeleteFile').disabled = false;
  $('#editorPath').textContent = path;
  markDirty(false);
  renderLineNums();
  renderHighlight();
  $$('.ft-file').forEach((b) => b.classList.toggle('active', b.title === path));
}

export function closeEditor() {
  openFile = null;
  livePath = null;
  $('#editor').classList.remove('streaming');
  $('#editor').value = '';
  $('#editor').disabled = true;
  $('#btnSaveFile').disabled = true;
  $('#btnDeleteFile').disabled = true;
  $('#editorPath').textContent = 'select a file';
  markDirty(false);
  renderLineNums();
  renderHighlight();
  $$('.ft-file').forEach((b) => b.classList.remove('active'));
}

export function renderLineNums() {
  const n = $('#editor').value.split('\n').length;
  $('#lineNums').textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
}

// ─────────────────────────────────────────────── syntax highlighting
function editorLang() {
  const name = livePath || openFile || '';
  return name.split('.').pop().toLowerCase();
}
let hlQueued = false;
export function renderHighlight() {
  if (hlQueued) return;
  hlQueued = true;
  requestAnimationFrame(() => {
    hlQueued = false;
    // trailing newline so the final line keeps its height in the layer
    $('#hlCode').innerHTML = highlight($('#editor').value + '\n', editorLang());
    syncHlScroll();
  });
}
export function syncHlScroll() {
  const ed = $('#editor');
  const hl = $('#hlLayer');
  hl.scrollTop = ed.scrollTop;
  hl.scrollLeft = ed.scrollLeft;
}

// ─────────────────────────────────────────────── live code streaming
// While the agent writes a file, its bytes accumulate here and the Code tab
// can watch the file assemble in the (readonly) editor.
export const streamBufs = new Map();
export let livePath = null;

export function beginLiveView(path) {
  if (editorDirty) return;  // never clobber unsaved manual edits
  livePath = path;
  openFile = null;
  const ed = $('#editor');
  ed.value = streamBufs.get(path) || '';
  ed.disabled = true;
  ed.classList.add('streaming');
  $('#editorPath').textContent = `${path} (writing)`;
  $('#btnSaveFile').disabled = true;
  $('#btnDeleteFile').disabled = true;
  markDirty(false);
  renderLineNums();
  renderHighlight();
  $$('.ft-file').forEach((b) => b.classList.toggle('active', b.title === path));
}

export function updateLiveView(path) {
  if (livePath !== path) return;
  const ed = $('#editor');
  ed.value = streamBufs.get(path) || '';
  renderLineNums();
  renderHighlight();
  ed.scrollTop = ed.scrollHeight;
}

export function endLiveView(path) {
  if (livePath !== path) return;
  livePath = null;
  $('#editor').classList.remove('streaming');
  loadFile(path, { force: true });
}

export function markDirty(v) {
  editorDirty = v;
  $('#editorDirty').classList.toggle('hidden', !v);
}

export async function saveFile() {
  if (!openFile || !current) return;
  await fetch(`/api/projects/${current.id}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: openFile, content: $('#editor').value }),
  });
  markDirty(false);
  schedulePreview();
}

export async function newFile() {
  if (!current) return;
  const path = await promptDialog({
    title: 'New file',
    label: 'File path',
    placeholder: 'notes.md or js/util.js',
    confirmText: 'Create',
  });
  if (!path) return;
  await fetch(`/api/projects/${current.id}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content: '' }),
  });
  await loadTree();
  loadFile(path.replace(/\\/g, '/').replace(/^\/+/, ''));
}

export async function deleteFile() {
  if (!openFile || !current) return;
  const ok = await confirmDialog({
    title: `Delete ${openFile}?`,
    desc: 'The file is removed from the project folder on disk.',
    confirmText: 'Delete file',
    danger: true,
  });
  if (!ok) return;
  await fetch(`/api/projects/${current.id}/file?path=${encodeURIComponent(openFile)}`, { method: 'DELETE' });
  closeEditor();
  loadTree();
  schedulePreview();
}
