/* The workspace shell: tabs, opening a project, and replaying its history
   with the checkpoint rows that can roll a turn back. */

import { sendChat, streamAbort, streaming, syncChatSend } from './chat.js';
import { runCommand } from './console.js';
import { $, $$, autosize, el, ic } from './dom.js';
import { closeEditor, deleteFile, loadFile, loadTree, markDirty, newFile, renderHighlight, renderLineNums, saveFile, syncHlScroll } from './editor.js';
import { esc, mdToHtml } from './format.js';
import { modelOptions, showView } from './main.js';
import { refreshPreview, wirePreviewErrors } from './preview.js';
import { adoptRunState, resetRunState, runPollTimer, schedRunPoll, setRunUI, startRun, stopRun } from './run.js';
import { CON_HINT, store } from './state.js';
import { confirmDialog, makeCopyAction, makeSelect, toast } from './ui.js';

export let current = null;           // open project meta

export function activateTab(name) {
  $$('.ptab').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
  $$('.ptab-view').forEach((v) => v.classList.add('hidden'));
  $('#tab-' + name).classList.remove('hidden');
  if (name === 'code') loadTree();
  if (name === 'console') $('#consoleCmd').focus();
}
export function isCodeTabActive() {
  return !$('#tab-code').classList.contains('hidden');
}

export function wireWorkspace() {
  $('#wsBack').onclick = () => { current = null; clearTimeout(runPollTimer); showView('projects'); };
  $('#btnOpenTab').onclick = () => { if (current) window.open(`/preview/${current.id}/`, '_blank'); };
  $('#btnRefresh').onclick = refreshPreview;
  $('#btnRun').onclick = startRun;
  $('#btnStop').onclick = stopRun;
  wirePreviewErrors();

  const wsModelBtn = $('#wsModel');
  wsModelBtn.dataset.modelSelect = '1';
  wsModelBtn.style.maxWidth = '240px';
  makeSelect(wsModelBtn, {
    options: modelOptions,
    get: () => store.model,
    set: (v) => { store.model = v; },
    placeholder: 'No models',
    matchWidth: false,
    align: 'end',
  });

  $$('.ptab').forEach((t) => t.addEventListener('click', () => activateTab(t.dataset.tab)));

  const ct = $('#chatText');
  ct.addEventListener('input', () => { autosize(ct); syncChatSend(); });
  ct.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
  });
  $('#chatSend').onclick = () => sendChat();
  $('#chatStop').onclick = () => { if (streamAbort) streamAbort.abort(); };
  syncChatSend();

  const ed = $('#editor');
  ed.addEventListener('input', () => { markDirty(true); renderLineNums(); renderHighlight(); });
  ed.addEventListener('scroll', () => { $('#lineNums').scrollTop = ed.scrollTop; syncHlScroll(); });
  ed.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ed.selectionStart;
      ed.setRangeText('  ', s, ed.selectionEnd, 'end');
      markDirty(true);
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveFile(); }
  });
  $('#btnSaveFile').onclick = saveFile;
  $('#btnNewFile').onclick = newFile;
  $('#btnDeleteFile').onclick = deleteFile;
  $('#consoleCmd').addEventListener('keydown', (e) => { if (e.key === 'Enter') runCommand(); });
}

export async function openProject(meta) {
  if (streamAbort) streamAbort.abort();  // switching projects cancels a running turn
  current = meta;
  $('#wsTitle').textContent = meta.name;
  closeEditor();
  $('#chatScroll').innerHTML = '';
  showView('workspace');
  refreshPreview();

  // pick up this project's process state (it keeps running across navigation)
  resetRunState();
  $('#consoleOut').innerHTML = CON_HINT;
  setRunUI();
  fetch(`/api/projects/${meta.id}/run`).then((r) => r.json()).then((s) => {
    if (!current || current.id !== meta.id) return;
    adoptRunState(s);
    setRunUI();
    if (s.running) schedRunPoll();
  }).catch(() => {});

  const j = await (await fetch(`/api/projects/${meta.id}/files`)).json();
  current = j.meta || meta;
  const chat = j.chat || [];
  if (!chat.length) {
    $('#chatScroll').appendChild(el(`<div class="chat-welcome">${ic('spark')}Tell the Agent what to build.<br>It writes real files into this project as it answers.</div>`));
  }
  for (const m of chat) {
    if (m.role === 'user') addUserMsg(m.content);
    else renderHistoryTurn(m.content, m.turn);
  }
  scrollChat(true);
  loadTree();
}

function renderHistoryTurn(content, turnId) {
  const turn = el('<div class="turn"></div>');
  const narr = [];
  const ops = [];
  for (const line of content.split('\n')) {
    const w = line.match(/^\(wrote (.+?), \d+ chars(, TRUNCATED.*)?\)$/) || line.match(/^\(wrote (.+?)\)$/);
    const d = line.match(/^\(deleted (.+?)\)$/);
    const r = line.match(/^\(ran (.+?) -> exit (\d+)\)$/);
    if (w) ops.push({ path: w[1], del: false });
    else if (d) ops.push({ path: d[1], del: true });
    else if (r) ops.push({ path: r[1], run: true, code: parseInt(r[2], 10) });
    else if (line !== '(interrupted)') narr.push(line);
  }
  const narration = narr.join('\n').trim();
  if (narration) {
    const n = el('<div class="turn-narration"></div>');
    n.innerHTML = mdToHtml(narration);
    turn.appendChild(n);
  }
  if (ops.length) {
    const wrap = el('<div class="fileops"></div>');
    for (const o of ops) {
      if (o.run) {
        wrap.appendChild(el(`<div class="runop done${o.code === 0 ? '' : ' fail'}">
          <div class="runop-head"><span class="st">${ic(o.code === 0 ? 'check' : 'x')}</span><span class="rcmd">$ ${esc(o.path)}</span></div></div>`));
      } else {
        const row = el(`<div class="fileop done${o.del ? ' del' : ''}"${o.del ? '' : ' title="Open in the Code tab"'}>
          <span class="st">${ic(o.del ? 'x' : 'check')}</span><span class="fpath">${esc(o.path)}</span></div>`);
        if (!o.del) row.onclick = () => { activateTab('code'); loadFile(o.path); };
        wrap.appendChild(row);
      }
    }
    turn.appendChild(wrap);
  }
  if (narration) turn.appendChild(makeCopyAction(narration));
  if (turnId) turn.appendChild(makeRestoreRow(turnId));
  $('#chatScroll').appendChild(turn);
}

export function makeRestoreRow(turnId) {
  const row = el(`<div class="turn-restore">
    <button class="restore-btn" title="Undo this change and everything after it">${ic('undo')}<span>Restore checkpoint</span></button>
  </div>`);
  $('button', row).onclick = () => restoreCheckpoint(turnId);
  return row;
}

async function restoreCheckpoint(turnId) {
  if (!current) return;
  if (streaming) {
    toast('Agent is working', 'Wait for the current turn to finish before restoring.', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: 'Restore checkpoint?',
    desc: 'Project files return to the state they were in before this change. Later changes are undone too. Chat history is kept, with a note about the rollback.',
    confirmText: 'Restore',
    danger: true,
  });
  if (!ok) return;
  try {
    const r = await fetch(`/api/projects/${current.id}/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turn: turnId }),
    });
    const j = await r.json();
    if (!r.ok || j.error) return toast('Restore failed', j.error || `HTTP ${r.status}`, 'warn');
    toast('Checkpoint restored', `${j.undone} change${j.undone === 1 ? '' : 's'} undone.`, 'ok');
    openProject(current);
  } catch (e) {
    toast('Restore failed', e.message, 'warn');
  }
}

export function addUserMsg(text) {
  const m = el('<div class="msg-user"></div>');
  m.textContent = text;
  $('#chatScroll').appendChild(m);
}

export function scrollChat(force) {
  const sc = $('#chatScroll');
  const nearBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160;
  if (force || nearBottom) sc.scrollTop = sc.scrollHeight;
}
