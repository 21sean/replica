/* The home view: the prompt box, its rotating example ideas, and the two
   ways to start a project (describe one, or import a folder). */

import { sendChat, streaming } from './chat.js';
import { $, $$, autosize, el } from './dom.js';
import { esc } from './format.js';
import { openProject } from './ide.js';
import { modelOptions } from './main.js';
import { store } from './state.js';
import { makeSelect, openMenu, promptDialog, toast } from './ui.js';

const EXAMPLES = [
  { t: 'Freelance client portal', p: 'Build a freelance client portal with a project list, invoices table, and a status board' },
  { t: 'Startup analytics dashboard', p: 'Build a startup analytics dashboard with KPI cards, a revenue chart drawn on canvas, and a signups table' },
  { t: 'Retail sales dashboard', p: 'Build a retail sales dashboard with daily sales chart, top products list, and a filterable orders table' },
  { t: 'Personal finance tracker', p: 'Build a personal finance tracker with monthly budgets, category breakdowns, and a spending chart' },
  { t: 'Recipe box app', p: 'Build a recipe box app with searchable cards, a cooking mode with step timers, and a shopping list' },
  { t: 'Habit tracker', p: 'Build a habit tracker with a streak calendar, daily check-ins, and weekly progress rings' },
  { t: 'Pomodoro timer', p: 'Build a pomodoro timer with a circular progress ring, work and break modes, and a session history' },
  { t: 'Team standup board', p: 'Build a team standup board with columns for yesterday, today, and blockers, plus a member filter' },
  { t: 'Markdown notes app', p: 'Build a markdown notes app with a folder sidebar, live preview, and local search' },
  { t: 'Workout planner', p: 'Build a workout planner with exercise cards, weekly schedule grid, and progress charts' },
  { t: 'Event countdown page', p: 'Build an event countdown page with an animated timer, RSVP form, and a schedule section' },
  { t: 'Kanban task board', p: 'Build a kanban task board with drag and drop cards, labels, and a done column with confetti' },
];
let exOffset = 0;

function renderExamples(animated) {
  const row = $('#exRow');
  row.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const e = EXAMPLES[(exOffset + i) % EXAMPLES.length];
    const b = el(`<button class="ex${animated ? ' swap' : ''}">${esc(e.t)}</button>`);
    if (animated) b.style.animationDelay = (i * 45) + 'ms';
    b.onclick = () => {
      const hp = $('#homePrompt');
      hp.value = e.p;
      hp.focus();
      autosize(hp);
      $('#homeSend').disabled = false;
    };
    row.appendChild(b);
  }
}

export function wireHome() {
  const hp = $('#homePrompt');
  hp.addEventListener('input', () => { autosize(hp); $('#homeSend').disabled = !hp.value.trim(); });
  hp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); startFromHome(); }
  });
  $('#homeSend').onclick = startFromHome;

  // model picker
  const homeModelBtn = $('#homeModel');
  homeModelBtn.dataset.modelSelect = '1';
  homeModelBtn.style.maxWidth = '240px';
  makeSelect(homeModelBtn, {
    options: modelOptions,
    get: () => store.model,
    set: (v) => { store.model = v; },
    placeholder: 'No models',
    matchWidth: false,
    align: 'end',
  });

  // plan toggle
  $('#planPill').onclick = () => $('#planPill').classList.toggle('on');

  // attach menu
  $('#btnAttach').onclick = () => openMenu($('#btnAttach'), [
    { type: 'label', label: 'Start from existing work' },
    { label: 'Import files as a project', icon: 'import', onClick: () => $('#importInput').click() },
    { label: 'Browse example prompts', icon: 'refresh', onClick: () => shuffleExamples() },
  ]);

  // dictation
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $('#btnMic').classList.add('hidden');
  } else {
    let rec = null;
    $('#btnMic').onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = false;
      $('#btnMic').style.color = 'var(--red-soft)';
      rec.onresult = (e) => {
        const text = [...e.results].map((r) => r[0].transcript).join(' ').trim();
        if (text) { hp.value = (hp.value ? hp.value + ' ' : '') + text; autosize(hp); $('#homeSend').disabled = false; }
      };
      rec.onend = () => { $('#btnMic').style.color = ''; rec = null; };
      rec.onerror = () => toast('Dictation unavailable', 'Speech recognition did not start in this browser.', 'warn');
      try { rec.start(); } catch { rec = null; $('#btnMic').style.color = ''; }
    };
  }

  // categories
  $$('#catRow .cat').forEach((c) => {
    c.onclick = () => {
      hp.value = c.dataset.p;
      hp.focus();
      autosize(hp);
      $('#homeSend').disabled = false;
    };
  });
  const catRow = $('#catRow');
  const syncArrows = () => {
    $('#catPrev').disabled = catRow.scrollLeft <= 2;
    $('#catNext').disabled = catRow.scrollLeft >= catRow.scrollWidth - catRow.clientWidth - 2;
  };
  $('#catPrev').onclick = () => catRow.scrollBy({ left: -180, behavior: 'smooth' });
  $('#catNext').onclick = () => catRow.scrollBy({ left: 180, behavior: 'smooth' });
  catRow.addEventListener('scroll', syncArrows);
  requestAnimationFrame(syncArrows);

  // examples
  renderExamples(false);
  $('#exShuffle').onclick = () => shuffleExamples();

  // rotating placeholder
  const ideas = ['Make a mobile app for...', 'Build a website for...', 'Create a game about...', 'Design a dashboard for...', 'Animate something that...'];
  let ii = 0;
  setInterval(() => {
    if (!hp.value && store.prefs.rotateIdeas) hp.placeholder = ideas[++ii % ideas.length];
  }, 3000);
}

function shuffleExamples() {
  exOffset = (exOffset + 3) % EXAMPLES.length;
  renderExamples(true);
}

function deriveName(prompt) {
  const words = prompt.replace(/[^\w\s-]/g, ' ').trim().split(/\s+/)
    .filter((w) => !/^(a|an|the|for|with|and|to|of|me|my|please|build|make|create|design|that|app|website)$/i.test(w));
  const base = (words.slice(0, 4).join(' ') || prompt.split(/\s+/).slice(0, 4).join(' ')).slice(0, 48);
  return base.replace(/\b\w/g, (c) => c.toUpperCase()) || 'New Project';
}

async function startFromHome() {
  let prompt = $('#homePrompt').value.trim();
  if (!prompt || streaming) return;
  if ($('#planPill').classList.contains('on')) {
    prompt += '\n\nBefore writing any files, briefly describe your plan in two or three sentences, then build it.';
  }
  const meta = await (await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: deriveName(prompt), description: $('#homePrompt').value.trim() }),
  })).json();
  $('#homePrompt').value = '';
  $('#homeSend').disabled = true;
  await openProject(meta);
  sendChat(prompt);
}

export async function importFiles(e) {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  const name = await promptDialog({
    title: 'Import files',
    desc: `${files.length} file${files.length === 1 ? '' : 's'} selected. They become a new project you can preview and keep editing with the Agent.`,
    label: 'Project name',
    value: files[0].name.replace(/\.[^.]+$/, ''),
    confirmText: 'Import',
  });
  if (name === null) return;
  const payload = [];
  for (const f of files.slice(0, 100)) {
    if (f.size > 2 * 1024 * 1024) continue;
    payload.push({ path: f.name, content: await f.text() });
  }
  const meta = await (await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description: `Imported ${payload.length} file(s)`, files: payload }),
  })).json();
  toast('Project imported', `${payload.length} file(s) copied into ${meta.name}.`, 'ok');
  openProject(meta);
}
