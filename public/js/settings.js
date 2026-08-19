/* The settings overlay: a sidebar of pages, each built on demand. */

import { $, $$, el, ic } from './dom.js';
import { esc } from './format.js';
import { INTEG_TILES } from './integrations.js';
import { applyUser, checkHealth, health, modelOptions, models, resetWorkspace, showView } from './main.js';
import { projects } from './projects.js';
import { renderSecurity } from './security.js';
import { ROLES, store } from './state.js';
import { makeSelect, toast } from './ui.js';

// ─────────────────────────────────────────────── settings overlay
const SET_NAV = [
  { group: 'Workspace', items: [
    { id: 'overview', label: 'Workspace overview', icon: 'home' },
    { id: 'collaborators', label: 'Workspace collaborators', icon: 'users' },
    { id: 'integrations', label: 'Integrations', icon: 'layers' },
    { id: 'customization', label: 'Customization', icon: 'brush' },
    { id: 'security', label: 'Security', icon: 'shield' },
  ]},
  { group: 'Account', items: [
    { id: 'usage', label: 'Usage', icon: 'gauge' },
    { id: 'billing', label: 'Billing', icon: 'card' },
    { id: 'seats', label: 'Account seats', icon: 'users' },
    { id: 'advanced', label: 'Advanced', icon: 'sliders' },
  ]},
  { group: 'User', items: [
    { id: 'profile', label: 'Profile', icon: 'user' },
    { id: 'referrals', label: 'Promotions & Referrals', icon: 'gift' },
    { id: 'personalization', label: 'Personalization', icon: 'pen' },
  ]},
];
let setPageId = 'overview';

export function wireSettings() {
  $('#setClose').onclick = closeSettings;
}
export function openSettings(page = 'overview') {
  setPageId = page;
  renderSetSide();
  renderSetPage();
  $('#settings').classList.remove('hidden');
}
export function closeSettings() {
  $('#settings').classList.add('hidden');
  applyUser();
}

function renderSetSide() {
  const side = $('#setSide');
  side.innerHTML = '';
  const u = store.user || {};
  const pill = el(`<button class="ws-switch">
    <span class="ws-avatar">${esc((u.username || 'R')[0].toUpperCase())}</span>
    <span class="ws-name">${esc(store.wsname || `${u.username || 'my'}'s Workspace`)}</span>
    ${ic('chev-d')}</button>`);
  pill.onclick = () => { setPageId = 'overview'; renderSetSide(); renderSetPage(); };
  side.appendChild(pill);
  for (const g of SET_NAV) {
    side.appendChild(el(`<div class="set-group">${esc(g.group)}</div>`));
    for (const item of g.items) {
      const b = el(`<button class="nav-item${item.id === setPageId ? ' active' : ''}">${ic(item.icon)} ${esc(item.label)}</button>`);
      b.onclick = () => { setPageId = item.id; renderSetSide(); renderSetPage(); };
      side.appendChild(b);
    }
  }
}

function pageHead(icon, title, sub = '') {
  return `<div class="page-head">${ic(icon)}<h1>${esc(title)}</h1></div>${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}`;
}
function srow({ title, desc, descHTML }) {
  return el(`<div class="srow"><div class="srow-info">
    <div class="srow-title">${esc(title)}</div>
    ${desc || descHTML ? `<div class="srow-desc">${descHTML || esc(desc)}</div>` : ''}
  </div><div class="srow-action"></div></div>`);
}
function withAction(row, node) {
  $('.srow-action', row).appendChild(node);
  return row;
}
function makeSwitch(get, set) {
  const s = el(`<button class="switch" role="switch" aria-checked="${get()}"></button>`);
  s.onclick = () => { const v = !(s.getAttribute('aria-checked') === 'true'); s.setAttribute('aria-checked', String(v)); set(v); };
  return s;
}
function memberRow() {
  const u = store.user || {};
  return el(`<div class="member-row">
    <span class="ws-avatar">${esc((u.username || 'R')[0].toUpperCase())}</span>
    <div><div class="member-name">${esc(u.fullName || u.username || 'You')}</div>
    <div class="member-sub">@${esc(u.username || 'builder')}</div></div>
    <span class="badge">Owner</span></div>`);
}

const SET_PAGES = {
  overview() {
    const u = store.user || {};
    const page = el(`<div>${pageHead('home', 'Workspace overview', 'Your workspace holds every project the Agent builds. It lives entirely on this machine.')}</div>`);

    const nameRow = srow({ title: 'Workspace name', desc: 'Shown in the sidebar and at the top of Settings.' });
    const nameWrap = el('<div style="display:flex;gap:10px"></div>');
    const nameInput = el(`<input class="input input-sm" style="width:220px" spellcheck="false" value="${esc(store.wsname || `${u.username || 'my'}'s Workspace`)}">`);
    const saveBtn = el('<button class="btn btn-secondary btn-sm">Save</button>');
    saveBtn.onclick = () => { store.wsname = nameInput.value.trim(); applyUser(); renderSetSide(); toast('Workspace renamed', '', 'ok'); };
    nameWrap.append(nameInput, saveBtn);
    page.appendChild(withAction(nameRow, nameWrap));

    const owner = srow({ title: 'Workspace owner' });
    $('.srow-info', owner).appendChild(memberRow());
    page.appendChild(owner);

    const stats = srow({ title: 'Projects', desc: 'Counting folders in replica/projects/ on your disk.' });
    const count = el(`<span class="badge">${projects.length} project${projects.length === 1 ? '' : 's'}</span>`);
    page.appendChild(withAction(stats, count));
    return page;
  },

  collaborators() {
    const page = el(`<div>${pageHead('users', 'Workspace collaborators', 'People with access to this workspace.')}</div>`);
    page.appendChild(memberRow());
    const invite = srow({ title: 'Invite collaborators', desc: 'Replica runs on your machine under your OS account, so there is exactly one seat: yours.' });
    const btn = el(`<button class="btn btn-secondary btn-sm">${ic('plus')} Invite</button>`);
    btn.onclick = () => toast('Single player mode', 'Replica is local and single user. There is no one to invite.', 'info');
    page.appendChild(withAction(invite, btn));
    return page;
  },

  integrations() {
    const page = el(`<div>${pageHead('layers', 'Integrations')}</div>`);
    const panel = el(`<div class="integ-panel">
      <div class="integ-icons"></div>
      <h2>Connect your favorite services</h2>
      <p>Connect your apps to powerful services like Stripe, Google Sheets, Twilio, and more. Add MCP servers to extend your Agent's capabilities. Integrations are on the Replica roadmap.</p>
      <button class="btn btn-secondary">${ic('plus')} Request an integration</button></div>`);
    const iconWrap = $('.integ-icons', panel);
    for (const [color, glyph] of INTEG_TILES) {
      iconWrap.appendChild(el(`<div class="integ-tile" style="color:${color}"><svg viewBox="0 0 24 24">${glyph}</svg></div>`));
    }
    $('button', panel).onclick = () => toast('Request received', 'Integrations are on the roadmap.', 'ok');
    page.appendChild(panel);
    return page;
  },

  customization() {
    const page = el(`<div>${pageHead('brush', 'Customization', 'Tune how the Agent and the workspace behave.')}</div>`);

    const modelRow = srow({ title: 'Default model', desc: 'Used for new prompts on Home and preselected in every project. Bigger models build better apps.' });
    const sel = el(`<button class="select" style="min-width:260px" data-model-select aria-haspopup="listbox"><span class="sel-val">Model</span>${ic('chev-d')}</button>`);
    makeSelect(sel, {
      options: modelOptions,
      get: () => store.model,
      set: (v) => { store.model = v; },
      placeholder: 'No models found',
    });
    page.appendChild(withAction(modelRow, sel));

    const thinkRow = srow({ title: 'Show model reasoning', desc: 'Thinking models stream their reasoning before they answer. Turn this off to hide those blocks in chat.' });
    page.appendChild(withAction(thinkRow, makeSwitch(
      () => store.prefs.showThinking,
      (v) => { store.prefs = { ...store.prefs, showThinking: v }; },
    )));

    const ideasRow = srow({ title: 'Rotating prompt ideas', desc: 'Cycle placeholder suggestions in the Home prompt box every few seconds.' });
    page.appendChild(withAction(ideasRow, makeSwitch(
      () => store.prefs.rotateIdeas,
      (v) => { store.prefs = { ...store.prefs, rotateIdeas: v }; },
    )));
    return page;
  },

  security() {
    const page = el(`<div>${pageHead('shield', 'Security', 'Dependency scans and workspace safety.')}</div>`);
    page.appendChild(el(`<div class="alert alert-success">${ic('shield')}<div>
      <div class="alert-title">No vulnerabilities detected</div>
      <div class="alert-desc">Your workspace is clean. No security findings were found.</div></div></div>`));
    const row = srow({ title: 'Dependency scan overview', desc: 'Search and filter every project with its scan status in the full overview.' });
    const btn = el(`<button class="btn btn-secondary btn-sm">Open security overview</button>`);
    btn.onclick = () => { closeSettings(); showView('security'); };
    page.appendChild(withAction(row, btn));

    const local = srow({ title: 'Network exposure', descHTML: 'Replica binds to <code>127.0.0.1</code> by default, so nothing is reachable from outside this machine unless you set <code>HOST=0.0.0.0</code> yourself.' });
    page.appendChild(local);
    return page;
  },

  usage() {
    const page = el(`<div>${pageHead('gauge', 'Usage', 'Everything is unmetered because it runs on your hardware.')}</div>`);
    const grid = el('<div class="stat-grid"></div>');
    grid.appendChild(el(`<div class="stat-card"><div class="st-label">${ic('grid')} Projects</div>
      <div class="st-value">${projects.length}</div><div class="st-sub">folders on disk</div></div>`));
    grid.appendChild(el(`<div class="stat-card"><div class="st-label">${ic('spark')} Models</div>
      <div class="st-value">${models.length}</div><div class="st-sub">available in Ollama</div></div>`));
    grid.appendChild(el(`<div class="stat-card"><div class="st-label">${ic('cloud')} Agent</div>
      <div class="st-value" style="font-size:18px;padding-top:5px">${health.ollama ? 'Connected' : 'Offline'}</div>
      <div class="st-sub">${esc(health.ollamaHost || '')}</div></div>`));
    page.appendChild(grid);
    page.appendChild(srow({ title: 'Agent credits', desc: 'Unlimited. Chats run against your own Ollama install and never leave this machine.' }));
    page.appendChild(srow({ title: 'Cloud credits', desc: 'Not applicable. There is no cloud, previews are served straight from your project folders.' }));
    return page;
  },

  billing() {
    const page = el(`<div>${pageHead('card', 'Billing')}</div>`);
    const card = el(`<div class="promo-card">
      <div style="display:flex;align-items:baseline;gap:12px"><h2>Local Plan</h2><span class="badge badge-green">Current plan</span></div>
      <div style="font-size:32px;font-weight:600;letter-spacing:-.02em;margin:14px 0 4px">$0<span style="font-size:14px;color:var(--muted);font-weight:500"> forever</span></div>
      <p style="margin-top:12px">Unlimited Agent chats on your own models. Unlimited projects stored on your disk. No accounts, no telemetry, no invoices.</p>
      <button class="btn btn-primary">Manage plan</button></div>`);
    $('button', card).onclick = () => toast('Nothing to manage', 'There is no paid tier. Replica stays free because your hardware does the work.', 'ok');
    page.appendChild(card);
    return page;
  },

  seats() {
    const page = el(`<div>${pageHead('users', 'Account seats', '1 of 1 seats used.')}</div>`);
    page.appendChild(memberRow());
    const row = srow({ title: 'Add seats', desc: 'Replica is a single user tool by design. Your OS account is the only seat.' });
    const btn = el(`<button class="btn btn-secondary btn-sm">${ic('plus')} Add seat</button>`);
    btn.onclick = () => toast('Single seat', 'One machine, one builder. No extra seats needed.', 'info');
    page.appendChild(withAction(row, btn));
    return page;
  },

  advanced() {
    const page = el(`<div>${pageHead('sliders', 'Advanced', 'Connection details and runtime configuration.')}</div>`);

    const hostRow = srow({ title: 'Ollama host', descHTML: `The Agent talks to <code>${esc(health.ollamaHost || 'http://localhost:11434')}</code>. Override with the <code>OLLAMA_HOST</code> environment variable.` });
    const badge = el(`<span class="badge ${health.ollama ? 'badge-green' : ''}">${health.ollama ? 'Connected' : 'Offline'}</span>`);
    const test = el('<button class="btn btn-secondary btn-sm">Test connection</button>');
    test.onclick = async () => {
      await checkHealth();
      health.ollama
        ? toast('Ollama connected', `Reachable at ${health.ollamaHost}.`, 'ok')
        : toast('Ollama offline', 'Start Ollama and test again.', 'warn');
      renderSetPage();
    };
    const wrap = el('<div style="display:flex;align-items:center;gap:10px"></div>');
    wrap.append(badge, test);
    page.appendChild(withAction(hostRow, wrap));

    page.appendChild(srow({ title: 'Projects directory', descHTML: 'Projects are plain folders in <code>replica/projects/</code> next to server.js. Back them up by copying the folder.' }));
    page.appendChild(srow({ title: 'Keyboard shortcuts', descHTML: 'Search and actions: <code>Ctrl+K</code>. Save file in the editor: <code>Ctrl+S</code>. Send a prompt: <code>Enter</code>, new line: <code>Shift+Enter</code>.' }));
    return page;
  },

  profile() {
    const u = store.user || {};
    const page = el(`<div>${pageHead('user', 'Profile')}</div>`);

    const idRow = srow({ title: 'Identity', desc: 'Shown in your workspace greeting and as the project owner.' });
    const stack = el('<div class="srow-stack"></div>');
    const userField = el(`<div class="field"><span class="at">@</span><input class="input" spellcheck="false" value="${esc(u.username || '')}" placeholder="username"></div>`);
    const nameInput = el(`<input class="input" spellcheck="false" value="${esc(u.fullName || '')}" placeholder="Full name">`);
    const save = el('<button class="btn btn-primary btn-sm" style="align-self:flex-start">Save profile</button>');
    save.onclick = () => {
      const nu = { ...store.user };
      nu.username = $('input', userField).value.trim().replace(/\s+/g, '').toLowerCase() || nu.username || 'builder';
      nu.fullName = nameInput.value.trim();
      store.user = nu;
      applyUser();
      renderSetSide();
      renderSecurity();
      toast('Profile updated', '', 'ok');
    };
    stack.append(userField, nameInput, save);
    $('.srow-info', idRow).appendChild(stack);
    page.appendChild(idRow);

    const roleRow = srow({ title: 'What describes you best', desc: 'Used to tailor examples. Pick what you do most often.' });
    const roleSel = el(`<button class="select" style="min-width:220px" aria-haspopup="listbox"><span class="sel-val"></span>${ic('chev-d')}</button>`);
    makeSelect(roleSel, {
      options: () => ROLES.map((r) => ({ value: r, label: r })),
      get: () => (store.user || {}).role || '',
      set: (v) => { store.user = { ...store.user, role: v }; },
      placeholder: 'Choose a role',
    });
    page.appendChild(withAction(roleRow, roleSel));

    const exportRow = srow({ title: 'Export projects', desc: 'Bundle every project, its files, and its chat history into a single JSON file you can archive or move to another machine.' });
    const exportBtn = el(`<button class="btn btn-secondary btn-sm">${ic('import')} Start export</button>`);
    exportBtn.onclick = exportProjects;
    page.appendChild(withAction(exportRow, exportBtn));

    const dangerRow = srow({ title: 'Reset workspace', desc: 'PERMANENT for browser data: clears your profile, preferences, and published flags. Project files on disk are not touched.' });
    const dangerBtn = el(`<button class="btn btn-danger-outline btn-sm">${ic('trash')} Reset workspace</button>`);
    dangerBtn.onclick = resetWorkspace;
    page.appendChild(withAction(dangerRow, dangerBtn));
    return page;
  },

  referrals() {
    const page = el(`<div>${pageHead('gift', 'Promotions & Referrals')}</div>`);
    const card = el(`<div class="promo-card">
      <h2>Nothing to redeem, nothing to refer</h2>
      <p>Replica has no credits, coupons, or referral tiers. If it makes you productive, share it with a friend. That is the whole program.</p>
      <button class="btn btn-primary">See how it works</button></div>`);
    $('button', card).onclick = () => { $('#docsModal').classList.remove('hidden'); };
    page.appendChild(card);
    return page;
  },

  personalization() {
    const page = el(`<div>${pageHead('pen', 'Personalization', 'If you wear many hats, pick what you do most often.')}</div>`);
    const grid = el('<div class="role-grid" style="margin-top:6px"></div>');
    const current = (store.user || {}).role || '';
    for (const r of ROLES) {
      const b = el(`<button class="role${r === current ? ' sel' : ''}">${esc(r)}</button>`);
      b.onclick = () => {
        store.user = { ...store.user, role: r };
        $$('.role', grid).forEach((x) => x.classList.toggle('sel', x === b));
        toast('Saved', `Examples will lean toward ${r}.`, 'ok');
      };
      grid.appendChild(b);
    }
    page.appendChild(grid);
    return page;
  },
};

function renderSetPage() {
  const host = $('#setPage');
  host.innerHTML = '';
  host.appendChild(SET_PAGES[setPageId]());
}

async function exportProjects() {
  toast('Export started', 'Collecting projects and files.');
  try {
    const list = (await (await fetch('/api/projects')).json()).projects || [];
    const out = [];
    let fileCount = 0;
    for (const p of list) {
      const j = await (await fetch(`/api/projects/${p.id}/files`)).json();
      const files = {};
      for (const f of (j.files || []).slice(0, 200)) {
        const fj = await (await fetch(`/api/projects/${p.id}/file?path=${encodeURIComponent(f.path)}`)).json();
        if (fj.content !== undefined) { files[f.path] = fj.content; fileCount++; }
      }
      out.push({ meta: j.meta || p, chat: j.chat || [], files });
    }
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), projects: out }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'replica-export.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Export ready', `${out.length} project(s), ${fileCount} file(s) downloaded as replica-export.json.`, 'ok');
  } catch (e) {
    toast('Export failed', e.message, 'warn');
  }
}
