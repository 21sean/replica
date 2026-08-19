/* Running the project's own dev server: start, stop, poll, and stream logs. */

import { $ } from './dom.js';
import { esc } from './format.js';
import { current } from './ide.js';
import { refreshPreview } from './preview.js';
import { promptDialog, toast } from './ui.js';

let runState = { running: false, up: false };
export let runPollTimer = null;
let logCursor = 0;

/**
 * Forget everything about the previous project's process. The process itself
 * keeps running on the server across navigation, so the caller re-reads its
 * real state right after.
 */
export function resetRunState() {
  clearTimeout(runPollTimer);
  runPollTimer = null;
  logCursor = 0;
  runState = { running: false, up: false };
}

/** Adopt the run state the server reports for the open project. */
export function adoptRunState(s) {
  runState = s;
}

// ─────────────────────────────────────────────── run (long-lived process)
function guessRunCommand(files) {
  const names = files.map((f) => f.path);
  if (names.includes('server.js')) return 'node server.js';
  if (names.includes('server.py')) return 'python server.py';
  if (names.includes('app.py')) return 'python app.py';
  if (names.includes('main.py')) return 'python main.py';
  if (names.includes('app.js') && !names.includes('index.html')) return 'node app.js';
  return '';
}

export function setRunUI() {
  const running = !!runState.running;
  $('#btnRun').classList.toggle('hidden', running);
  $('#btnStop').classList.toggle('hidden', !running);
  const st = $('#runStatus');
  st.classList.toggle('hidden', !running);
  if (running) {
    st.textContent = runState.up ? `live on :${runState.port}` : 'starting';
    st.classList.toggle('up', !!runState.up);
  }
}

export async function startRun() {
  if (!current) return;
  let guess = current.runCommand || '';
  if (!guess) {
    try {
      const j = await (await fetch(`/api/projects/${current.id}/files`)).json();
      guess = (j.meta && j.meta.runCommand) || guessRunCommand(j.files || []);
    } catch { /* fall through to the default */ }
  }
  const command = await promptDialog({
    title: 'Run project',
    desc: 'Runs in the project folder with a PORT environment variable. As soon as the process listens on that port, the preview switches to it.',
    label: 'Command',
    value: guess || 'node server.js',
    confirmText: 'Run',
  });
  if (!command) return;
  try {
    const r = await fetch(`/api/projects/${current.id}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    const s = await r.json();
    if (!r.ok || s.error) return toast('Could not run', s.error || `HTTP ${r.status}`, 'warn');
    current.runCommand = command;
    logCursor = 0;
    runState = s;
    setRunUI();
    schedRunPoll();
    toast('Process started', command, 'ok');
  } catch (e) {
    toast('Could not run', e.message, 'warn');
  }
}

export async function stopRun() {
  if (!current) return;
  try {
    await fetch(`/api/projects/${current.id}/stop`, { method: 'POST' });
  } catch { /* server gone */ }
  await pollRunOnce();  // collect the exit line
  runState = { running: false, up: false };
  setRunUI();
  refreshPreview();
}

async function pollRunOnce() {
  if (!current) return;
  try {
    const j = await (await fetch(`/api/projects/${current.id}/logs?after=${logCursor}`)).json();
    const wasUp = !!runState.up;
    runState = j;
    logCursor = j.last ?? logCursor;
    appendRunLogs(j.lines || []);
    setRunUI();
    if (wasUp !== !!j.up) refreshPreview();
  } catch {
    runState = { running: false, up: false };
    setRunUI();
  }
}

export function schedRunPoll() {
  clearTimeout(runPollTimer);
  runPollTimer = setTimeout(async () => {
    await pollRunOnce();
    if (runState.running && current) schedRunPoll();
  }, 1000);
}

function appendRunLogs(lines) {
  if (!lines.length) return;
  const out = $('#consoleOut');
  out.querySelector('.con-hint')?.remove();
  for (const l of lines) {
    const text = esc(l.text.replace(/\x1b\[[0-9;]*m/g, ''));
    if (l.s === 'sys') out.innerHTML += `<span class="con-cmd">${text}</span>\n`;
    else if (l.s === 'err') out.innerHTML += `<span class="con-err">${text}</span>\n`;
    else out.innerHTML += text + '\n';
  }
  out.scrollTop = out.scrollHeight;
}
