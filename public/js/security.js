/* The security view: a filterable list of what the workspace can reach. */

import { $, el, ic } from './dom.js';
import { esc } from './format.js';
import { projects } from './projects.js';
import { store } from './state.js';
import { isPublished, makeSelect } from './ui.js';

// ─────────────────────────────────────────────── security view
const secFilter = { q: '', severity: '', pub: '' };
export function wireSecurityView() {
  $('#secSearch').addEventListener('input', (e) => { secFilter.q = e.target.value.toLowerCase(); renderSecurity(); });
  makeSelect($('#secSeverity'), {
    options: () => [
      { value: '', label: 'Severity level' },
      { value: 'critical', label: 'Critical' }, { value: 'high', label: 'High' },
      { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' },
    ],
    get: () => secFilter.severity,
    set: (v) => { secFilter.severity = v; renderSecurity(); },
  });
  makeSelect($('#secPubStatus'), {
    options: () => [
      { value: '', label: 'Publishing status' },
      { value: 'published', label: 'Published' },
      { value: 'unpublished', label: 'Not published' },
    ],
    get: () => secFilter.pub,
    set: (v) => { secFilter.pub = v; renderSecurity(); },
  });
}

export function renderSecurity() {
  const tbody = $('#secRows');
  if (!tbody) return;
  tbody.innerHTML = '';
  const u = store.user || {};
  let rows = projects.filter((p) => !secFilter.q || p.name.toLowerCase().includes(secFilter.q));
  if (secFilter.severity) rows = [];  // no vulnerabilities exist at any severity
  if (secFilter.pub === 'published') rows = rows.filter((p) => isPublished(p.id));
  if (secFilter.pub === 'unpublished') rows = rows.filter((p) => !isPublished(p.id));
  $('#secCount').textContent = `Showing ${rows.length} project${rows.length === 1 ? '' : 's'}`;
  $('#secEmpty').classList.toggle('hidden', rows.length > 0);
  for (const p of rows) {
    tbody.appendChild(el(`<tr>
      <td style="font-weight:600">${esc(p.name)}</td>
      <td style="color:var(--muted)">0 vulnerabilities</td>
      <td style="color:var(--muted)">@${esc(u.username || 'builder')}</td>
      <td style="color:var(--muted)">${isPublished(p.id) ? 'Yes' : 'No'}</td>
      <td><span class="badge badge-green">${ic('check')} Clean</span></td>
    </tr>`));
  }
}
