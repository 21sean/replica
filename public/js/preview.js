/* The live preview iframe and the runtime errors the injected bridge reports
   back from the generated app. */

import { sendChat, streaming } from './chat.js';
import { $ } from './dom.js';
import { current } from './ide.js';

let previewTimer = null;

// ─────────────────────────────────────────────── preview
export function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(refreshPreview, 900);
}
export function refreshPreview() {
  if (!current) return;
  clearPreviewErrors();
  $('#previewFrame').src = `/preview/${current.id}/?t=${Date.now()}`;
}

// runtime errors reported by the bridge script injected into preview HTML
let previewErrors = [];
export function wirePreviewErrors() {
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.replica !== 'preview-error' || !current) return;
    const msg = `${d.message}${d.source ? ` (${d.source}${d.line ? ':' + d.line : ''})` : ''}`;
    if (!previewErrors.includes(msg) && previewErrors.length < 8) {
      previewErrors.push(msg);
      renderPreviewErrBar();
    }
  });
  $('#previewErrFix').onclick = () => {
    if (!previewErrors.length || streaming || !current) return;
    const msg = `The preview threw runtime error${previewErrors.length === 1 ? '' : 's'}:\n`
      + previewErrors.map((m) => '- ' + m).join('\n')
      + '\nFind the cause and fix it.';
    clearPreviewErrors();
    sendChat(msg);
  };
  $('#previewErrDismiss').onclick = clearPreviewErrors;
}
function renderPreviewErrBar() {
  const n = previewErrors.length;
  $('#previewErrBar').classList.toggle('hidden', n === 0);
  if (n) $('#previewErrText').textContent = n === 1 ? previewErrors[0] : `${n} runtime errors in the preview`;
}
function clearPreviewErrors() {
  previewErrors = [];
  renderPreviewErrBar();
}
