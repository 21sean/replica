/* Workspace state. The profile, prefs, chosen model, and workspace name live
   on the server rather than in this tab, so every browser pointed at this
   Replica sees the same thing. */

import { syncModelSelects } from './main.js';

// Workspace state (profile, prefs, model, workspace name) is server-backed:
// loaded once at boot, saved fire-and-forget on change, shared by every
// browser that opens this Replica instance.
const EMPTY = () => ({ user: null, wsname: '', model: '', prefs: {} });

export let ws = EMPTY();
let wsSaveTimer = null;

/** Wipe local state back to a fresh workspace. The caller persists it. */
export function clearWorkspace() {
  ws = EMPTY();
  return ws;
}

export function saveWorkspace() {
  clearTimeout(wsSaveTimer);
  wsSaveTimer = setTimeout(() => {
    fetch('/api/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ws),
    }).catch(() => {});
  }, 150);
}

export const store = {
  get user() { return ws.user; },
  set user(v) { ws.user = v; saveWorkspace(); },
  get model() { return ws.model || ''; },
  set model(v) { ws.model = v; saveWorkspace(); syncModelSelects(); },
  get wsname() { return ws.wsname || ''; },
  set wsname(v) { ws.wsname = v; saveWorkspace(); },
  get prefs() { return { showThinking: true, rotateIdeas: true, ...(ws.prefs || {}) }; },
  set prefs(v) { ws.prefs = v; saveWorkspace(); },
};

export async function loadWorkspace() {
  try {
    const j = await (await fetch('/api/workspace')).json();
    ws = { user: j.user || null, wsname: j.wsname || '', model: j.model || '', prefs: j.prefs || {} };
  } catch { /* server unreachable; stay in-memory */ }
  if (!ws.user) migrateLocalState();
}

// one-time migration of state from before it moved server-side
function migrateLocalState() {
  try {
    const user = JSON.parse(localStorage.getItem('replica.user') || 'null');
    if (!user) return;
    ws.user = user;
    ws.wsname = localStorage.getItem('replica.wsname') || '';
    ws.model = localStorage.getItem('replica.model') || '';
    try { ws.prefs = JSON.parse(localStorage.getItem('replica.prefs') || '{}'); } catch { ws.prefs = {}; }
    saveWorkspace();
    let published = [];
    try { published = JSON.parse(localStorage.getItem('replica.published') || '[]'); } catch { /* nothing to migrate */ }
    for (const id of published) {
      fetch('/api/projects/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ published: true }),
      }).catch(() => {});
    }
    ['replica.user', 'replica.model', 'replica.wsname', 'replica.published', 'replica.prefs']
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* corrupted local state, start fresh */ }
}

export const CON_HINT = '<span class="con-hint">Run scripts inside this project, e.g.  node script.js  or  python main.py\nPress Run in the toolbar to start a server; its logs stream here.</span>';

export const ROLES = ['Developer', 'Product Manager', 'Startup Founder', 'Business Owner',
  'Data Scientist / Analyst', 'Designer', 'Marketing and Sales', 'Business Operations',
  'Student', 'Educator / Teacher', 'Other'];
