/* Boot. Loads workspace state, wires every view, and hands off to whichever
   one should be showing. This is the entry module. */

import { $, $$, autosize } from './dom.js';
import { importFiles, wireHome } from './home.js';
import { wireWorkspace } from './ide.js';
import { wireIntegrations } from './integrations.js';
import { openCmdk, wireCommandPalette } from './palette.js';
import { refreshProjects, wireProjectsView } from './projects.js';
import { wireSecurityView } from './security.js';
import { openSettings, wireSettings } from './settings.js';
import { clearWorkspace, loadWorkspace, saveWorkspace, store, ws } from './state.js';
import { confirmDialog, openMenu, toast, wireStaticDialogs } from './ui.js';

export let models = [];

export let health = { ollama: false, ollamaHost: '' };

// NOTE: init() is invoked at the very end of this file — it must run after
// every top-level const below it is initialized (TDZ), since the wire*()
// functions touch them synchronously.
async function init() {
  await loadWorkspace();
  wireStaticDialogs();
  wireOnboarding();
  wireSidebar();
  wireHome();
  wireProjectsView();
  wireSecurityView();
  wireIntegrations();
  wireWorkspace();
  wireSettings();
  wireCommandPalette();

  await loadModels();
  checkHealth();
  setInterval(checkHealth, 15_000);

  if (!store.user) {
    $('#onboarding').classList.remove('hidden');
    $('#obUsername').focus();
  } else {
    applyUser();
  }

  const qp = new URLSearchParams(location.search).get('prompt');
  if (qp) {
    $('#homePrompt').value = qp;
    autosize($('#homePrompt'));
    history.replaceState({}, '', '/agent');
    $('#homePrompt').focus();
    $('#homeSend').disabled = false;
  }
}

export function applyUser() {
  const u = store.user || {};
  const display = u.fullName || u.username || 'there';
  $('#greeting').textContent = `Hi ${display}, what do you want to make?`;
  $('#wsName').textContent = store.wsname || `${u.username || 'my'}'s Workspace`;
  $('#wsAvatar').textContent = (u.username || 'R')[0].toUpperCase();
}

function wireOnboarding() {
  const next = () => {
    const username = $('#obUsername').value.trim().replace(/\s+/g, '').toLowerCase();
    if (!username) return $('#obUsername').focus();
    if (!$('#obFullname').value.trim()) $('#obFullname').value = username[0].toUpperCase() + username.slice(1);
    $('#obStep1').classList.add('hidden');
    $('#obStep2').classList.remove('hidden');
  };
  $('#obNext1').onclick = next;
  $('#obUsername').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#obFullname').focus(); });
  $('#obFullname').addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
  $('#obBack').onclick = () => {
    $('#obStep2').classList.add('hidden');
    $('#obStep1').classList.remove('hidden');
  };
  let role = '';
  $('#roleGrid').addEventListener('click', (e) => {
    const b = e.target.closest('.role');
    if (!b) return;
    $$('#roleGrid .role').forEach((r) => r.classList.remove('sel'));
    b.classList.add('sel');
    role = b.textContent;
  });
  $('#obFinish').onclick = () => {
    store.user = {
      username: $('#obUsername').value.trim().replace(/\s+/g, '').toLowerCase() || 'builder',
      fullName: $('#obFullname').value.trim(),
      role,
      createdAt: Date.now(),
    };
    $('#onboarding').classList.add('hidden');
    applyUser();
    $('#homePrompt').focus();
  };
}

function wireSidebar() {
  $$('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $('#btnNew').onclick = () => { showView('home'); $('#homePrompt').focus(); };
  $('#navSettings').onclick = () => openSettings();
  $('#navDocs').onclick = () => $('#docsModal').classList.remove('hidden');
  $('#navLearn').onclick = () => window.open('/products/agent', '_blank');
  $('#btnSearch').onclick = openCmdk;
  $('#btnImport').onclick = () => $('#importInput').click();
  $('#importInput').addEventListener('change', importFiles);
  $('#btnUpgrade').onclick = () =>
    toast('Nothing to upgrade', 'Replica is free and local. Every feature is already unlocked.', 'ok');

  $('#wsSwitch').onclick = () => {
    const u = store.user || {};
    openMenu($('#wsSwitch'), [
      { type: 'label', label: `@${u.username || 'builder'} on the Local Plan` },
      { label: 'Profile', icon: 'user', onClick: () => openSettings('profile') },
      { label: 'Settings', icon: 'gear', onClick: () => openSettings() },
      { label: 'Documentation', icon: 'book', onClick: () => $('#docsModal').classList.remove('hidden') },
      { label: 'About Replica', icon: 'spark', onClick: () => { location.href = '/'; } },
      { type: 'sep' },
      { label: 'Reset workspace', icon: 'trash', danger: true, onClick: resetWorkspace },
    ], { matchWidth: true });
  };
}

export async function resetWorkspace() {
  const ok = await confirmDialog({
    title: 'Reset workspace?',
    desc: 'This clears your profile, preferences, and workspace name for every browser on this machine. Projects and their published status stay untouched on disk.',
    confirmText: 'Reset workspace',
    danger: true,
  });
  if (!ok) return;
  const fresh = clearWorkspace();
  try {
    await fetch('/api/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fresh),
    });
  } catch { /* reload will show onboarding either way */ }
  location.reload();
}

export function showView(name) {
  $$('.view').forEach((v) => v.classList.add('hidden'));
  $('#view-' + name).classList.remove('hidden');
  $$('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'projects') refreshProjects();
  if (name === 'published') refreshProjects();
  if (name === 'security') refreshProjects();
}

export async function checkHealth() {
  const foot = $('#ollamaStatus');
  try {
    health = await (await fetch('/api/health')).json();
    const up = [];
    if (health.ollama) up.push('Ollama');
    if (health.claude) up.push('Claude');
    if (health.gemini) up.push('Gemini');
    if (health.copilot) up.push('Copilot');
    foot.className = 'sb-foot ' + (up.length ? 'ok' : 'bad');
    $('.st-text', foot).textContent = up.length ? up.join(', ') + ' connected' : 'No model provider';
  } catch {
    foot.className = 'sb-foot bad';
    $('.st-text', foot).textContent = 'Server offline';
  }
}

async function loadModels() {
  try {
    const j = await (await fetch('/api/models')).json();
    models = j.models || [];
  } catch { models = []; }
  if (!store.model || !models.some((m) => m.id === store.model)) {
    const pref = models.find((m) => /qwen3/i.test(m.id)) || models[0];
    if (pref) { ws.model = pref.id; saveWorkspace(); }
  }
  syncModelSelects();
}

export const modelOptions = () => models.map((m) => ({ value: m.id, label: m.label || m.name, sub: m.sub || m.params || '' }));
/** Friendly display name for the currently selected model id. */
export const modelLabel = (id = store.model) => (models.find((m) => m.id === id) || {}).label || id;
export function syncModelSelects() {
  $$('.select[data-model-select]').forEach((b) => b._render?.());
}

init();
