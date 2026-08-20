/* The agent turn: post the message, read the NDJSON event stream, and drive
   everything it reports (thinking, narration, files, run results). */

import { $, autosize, el, ic } from './dom.js';
import { beginLiveView, editorDirty, endLiveView, livePath, loadFile, loadTree, openFile, streamBufs, updateLiveView } from './editor.js';
import { esc, fmtBytes, mdToHtml } from './format.js';
import { activateTab, addUserMsg, current, isCodeTabActive, makeRestoreRow, scrollChat } from './ide.js';
import { modelLabel, models } from './main.js';
import { refreshPreview, schedulePreview } from './preview.js';
import { store } from './state.js';
import { makeCopyAction } from './ui.js';

export let streaming = false;
export let streamAbort = null;

// ─────────────────────────────────────────────── chat streaming
export function syncChatSend() {
  $('#chatSend').disabled = !$('#chatText').value.trim();
}

export async function sendChat(presetText) {
  if (streaming || !current) return;
  const text = (typeof presetText === 'string' ? presetText : $('#chatText').value).trim();
  if (!text) return;
  $('#chatText').value = '';
  autosize($('#chatText'));
  syncChatSend();
  $('#chatScroll').querySelector('.chat-welcome')?.remove();
  addUserMsg(text);

  streaming = true;
  $('#chatSend').classList.add('hidden');
  $('#chatStop').classList.remove('hidden');

  const turn = el('<div class="turn"></div>');
  const status = el(`<div class="status-line"><span class="spinner"></span><span>Waking ${esc(modelLabel())}</span></div>`);
  turn.appendChild(status);
  $('#chatScroll').appendChild(turn);
  scrollChat(true);

  let thinkEl = null, thinkBody = null, thinkStart = 0;
  let narrEl = null, narrRaw = '';
  let responseText = '';
  const opEls = new Map();
  let filesTouched = false;
  const showThinking = store.prefs.showThinking;

  const ensureThink = () => {
    if (thinkEl) return;
    thinkStart = Date.now();
    thinkEl = el(`<div class="think open">
      <div class="think-head"><span class="chev">${ic('chev-r')}</span><span class="spinner"></span><span class="th-label">Thinking</span></div>
      <div class="think-body"></div></div>`);
    thinkBody = $('.think-body', thinkEl);
    $('.think-head', thinkEl).onclick = () => thinkEl.classList.toggle('open');
    turn.appendChild(thinkEl);
  };
  const closeThink = () => {
    if (!thinkEl || !thinkEl.classList.contains('open')) return;
    thinkEl.classList.remove('open');
    const secs = Math.max(1, Math.round((Date.now() - thinkStart) / 1000));
    $('.spinner', thinkEl)?.remove();
    $('.th-label', thinkEl).textContent = `Thought for ${secs}s`;
  };
  const ensureNarr = () => {
    closeThink();
    if (!narrEl || turn.lastElementChild !== narrEl) {
      narrEl = el('<div class="turn-narration"></div>');
      narrRaw = '';
      turn.appendChild(narrEl);
    }
    return narrEl;
  };
  const dropEmptyNarr = () => {
    if (narrEl && !narrEl.textContent.trim()) narrEl.remove();
    narrEl = null;
  };
  const opsWrap = () => {
    closeThink();
    dropEmptyNarr();
    let wrap = turn.lastElementChild?.classList.contains('fileops') ? turn.lastElementChild : null;
    if (!wrap) { wrap = el('<div class="fileops"></div>'); turn.appendChild(wrap); }
    return wrap;
  };
  const opEl = (path) => {
    let node = opEls.get(path);
    if (node) return node;
    node = el(`<div class="fileop" title="Open in the Code tab"><span class="st"><span class="spinner"></span></span><span class="fpath">${esc(path)}</span><span class="fsize"></span></div>`);
    node.onclick = () => {
      activateTab('code');
      if (streamBufs.has(path)) beginLiveView(path);
      else loadFile(path);
    };
    opsWrap().appendChild(node);
    opEls.set(path, node);
    return node;
  };
  const runEls = [];
  const addRunEl = (command) => {
    const node = el(`<div class="runop">
      <div class="runop-head"><span class="st"><span class="spinner"></span></span><span class="rcmd">$ ${esc(command)}</span></div>
      <pre class="run-out hidden"></pre></div>`);
    $('.runop-head', node).onclick = () => {
      const out = $('.run-out', node);
      if (out.textContent) out.classList.toggle('hidden');
    };
    opsWrap().appendChild(node);
    runEls.push({ command, node, done: false });
    return node;
  };
  const finishRunEl = (ev2) => {
    const entry = runEls.find((r) => r.command === ev2.command && !r.done) || runEls.find((r) => !r.done);
    const node = entry ? entry.node : addRunEl(ev2.command);
    if (entry) entry.done = true;
    node.classList.add('done');
    if (!ev2.ok) node.classList.add('fail');
    $('.st', node).innerHTML = ic(ev2.ok ? 'check' : 'x');
    const out = $('.run-out', node);
    if (ev2.output) {
      out.textContent = ev2.output.replace(/\x1b\[[0-9;]*m/g, '');
      if (!ev2.ok) out.classList.remove('hidden');
    }
  };

  streamAbort = new AbortController();
  let gotFirst = false;
  try {
    const sel = models.find((m) => m.id === store.model) || {};
    const resp = await fetch(`/api/projects/${current.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, model: sel.model || store.model, provider: sel.provider || 'ollama' }),
      signal: streamAbort.signal,
    });
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        if (!gotFirst) { gotFirst = true; status.remove(); }
        handleEvent(ev);
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      turn.appendChild(el(`<div class="err-line">Connection error: ${esc(e.message)}</div>`));
    }
  }

  function handleEvent(ev) {
    switch (ev.type) {
      case 'thinking':
        if (!showThinking) break;
        ensureThink();
        thinkBody.textContent += ev.text;
        thinkBody.scrollTop = thinkBody.scrollHeight;
        break;
      case 'token':
        ensureNarr();
        narrRaw += ev.text;
        responseText += ev.text;
        narrEl.innerHTML = mdToHtml(narrRaw);
        break;
      case 'fileStart':
        opEl(ev.path);
        streamBufs.set(ev.path, '');
        if (isCodeTabActive() && !editorDirty) beginLiveView(ev.path);
        break;
      case 'fileChunk': {
        const node = opEl(ev.path);
        $('.fsize', node).textContent = fmtBytes(ev.bytes);
        if (typeof ev.text === 'string') {
          const prev = streamBufs.get(ev.path) ?? '';
          // the marker's trailing newline arrives with the first chunk
          streamBufs.set(ev.path, prev ? prev + ev.text : ev.text.replace(/^\r?\n/, ''));
          updateLiveView(ev.path);
        }
        break;
      }
      case 'fileDone': {
        filesTouched = true;
        const node = opEl(ev.path);
        node.classList.add('done');
        if (ev.truncated) node.classList.add('warn');
        $('.st', node).innerHTML = ic(ev.truncated ? 'warn' : 'check');
        $('.fsize', node).textContent = fmtBytes(ev.bytes);
        streamBufs.delete(ev.path);
        endLiveView(ev.path);
        if (isCodeTabActive()) loadTree();
        schedulePreview();
        break;
      }
      case 'deleted': {
        filesTouched = true;
        const node = opEl(ev.path);
        node.classList.add('done', 'del');
        $('.st', node).innerHTML = ic('x');
        break;
      }
      case 'run':
        addRunEl(ev.command);
        break;
      case 'runResult':
        finishRunEl(ev);
        break;
      case 'error':
        turn.appendChild(el(`<div class="err-line">${esc(ev.message)}</div>`));
        break;
      case 'done':
        closeThink();
        if (responseText.trim()) turn.appendChild(makeCopyAction(responseText.trim()));
        if (ev.turn) turn.appendChild(makeRestoreRow(ev.turn));
        break;
    }
    if (narrEl && !narrEl.textContent.trim() && ev.type !== 'token') { narrEl.remove(); narrEl = null; }
    scrollChat();
  }

  closeThink();
  dropEmptyNarr();
  status.remove();
  streaming = false;
  streamAbort = null;
  // an aborted turn can leave a live view mid-file; settle it from disk
  streamBufs.clear();
  if (livePath) endLiveView(livePath);
  $('#chatSend').classList.remove('hidden');
  $('#chatStop').classList.add('hidden');
  syncChatSend();
  if (filesTouched) {
    refreshPreview();
    loadTree();
    // the agent may have rewritten the file that is open in the editor —
    // reload it so a later Ctrl+S can't clobber the new version
    if (openFile && !editorDirty) loadFile(openFile, { force: true });
  }
  scrollChat();
  $('#chatText').focus();
}
