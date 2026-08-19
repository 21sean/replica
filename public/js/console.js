/* The console tab, which runs allowlisted commands in the project folder. */

import { $ } from './dom.js';
import { esc } from './format.js';
import { current } from './ide.js';

// ─────────────────────────────────────────────── console
export async function runCommand() {
  const inp = $('#consoleCmd');
  const cmd = inp.value.trim();
  if (!cmd || !current) return;
  inp.value = '';
  const out = $('#consoleOut');
  out.querySelector('.con-hint')?.remove();
  out.innerHTML += `<span class="con-cmd">$ ${esc(cmd)}</span>\n`;
  out.scrollTop = out.scrollHeight;
  try {
    const j = await (await fetch(`/api/projects/${current.id}/exec`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmd }),
    })).json();
    if (j.error) out.innerHTML += `<span class="con-err">${esc(j.error)}</span>\n`;
    else {
      if (j.output) out.innerHTML += esc(j.output.replace(/\x1b\[[0-9;]*m/g, '')) + '\n';
      out.innerHTML += j.ok
        ? `<span class="con-ok">exit 0</span>\n\n`
        : `<span class="con-err">exit ${j.code}${j.timedOut ? ' (timed out)' : ''}</span>\n\n`;
    }
  } catch (e) {
    out.innerHTML += `<span class="con-err">${esc(e.message)}</span>\n`;
  }
  out.scrollTop = out.scrollHeight;
}
