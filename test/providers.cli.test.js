'use strict';

/**
 * The CLI providers with a real child process on the other end. A stub script
 * stands in for `claude` / `gemini`, launched through the same `binArgs`
 * wrapper prefix a user would configure for a CLI that is not directly
 * executable. That keeps these tests running on every platform: a shebang
 * script would work on Linux and macOS, but Node refuses to spawn a Windows
 * shim with shell:false, and shell:false is exactly what we want to verify.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const config = require('../lib/config');
const claude = require('../lib/providers/claudeCli');
const { makeProvider } = require('../lib/providers/plainCli');

let tmp;
const saved = { ...config.claude };

test.before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replica-cli-')); });
test.after(() => {
  Object.assign(config.claude, saved);
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Write a stub CLI and return the { bin, binArgs } that launches it. */
function stub(name, js) {
  const file = path.join(tmp, `${name}.js`);
  fs.writeFileSync(file, js);
  return { bin: process.execPath, binArgs: [file] };
}

/** Point the claude provider at a stub. */
function useStub(name, js) {
  Object.assign(config.claude, { enabled: true }, stub(name, js));
}

// Every stub reads the prompt off stdin, then hands it to its own run().
const MAIN = `let stdin='';process.stdin.on('data',c=>{stdin+=c});process.stdin.on('end',()=>run(stdin));`;

async function collect(stream) {
  const out = [];
  for await (const ev of stream) out.push(ev);
  return out;
}

// --- detection ---------------------------------------------------------------

test('claude detect reports unavailable when disabled', async () => {
  Object.assign(config.claude, saved, { enabled: false });
  assert.deepEqual(await claude.detect(), { available: false, reason: 'disabled' });
});

test('claude detect reports available when the binary answers --version', async () => {
  useStub('detect-ok', `if (process.argv[2] === '--version') { console.log('1.0.0'); process.exit(0); } process.exit(9);`);
  assert.deepEqual(await claude.detect(), { available: true });
});

test('claude detect reports unavailable when the binary fails', async () => {
  useStub('detect-fail', `process.exit(1);`);
  assert.deepEqual(await claude.detect(), { available: false });
});

test('claude detect reports not installed for a missing binary', async () => {
  Object.assign(config.claude, { enabled: true, bin: path.join(tmp, 'definitely-not-here'), binArgs: [] });
  assert.deepEqual(await claude.detect(), { available: false, reason: 'not installed' });
});

test('a plain cli provider detects and lists its catalog', async () => {
  const p = makeProvider({
    id: 'stubcli',
    label: 'Stub',
    cfg: { enabled: true, ...stub('plain-detect', `process.exit(0);`) },
    sub: 'test login',
    catalog: [{ model: 'm1', label: 'Model One' }],
    args: () => [],
  });
  assert.deepEqual(await p.detect(), { available: true });
  assert.deepEqual(p.listModels(), [{
    id: 'stubcli:m1', provider: 'stubcli', model: 'm1', name: 'm1', label: 'Model One', params: '', sub: 'test login',
  }]);

  const off = makeProvider({ id: 's2', label: 'S2', cfg: { enabled: false, bin: 'x' }, catalog: [], args: () => [] });
  assert.deepEqual(await off.detect(), { available: false, reason: 'disabled' });
});

// --- claude chatStream -------------------------------------------------------

test('claude chatStream maps a stub stream-json run to replica events', async () => {
  const dump = path.join(tmp, 'argv.json');
  useStub('claude-ok', `
function run(stdin) {
  require('fs').writeFileSync(${JSON.stringify(dump)}, JSON.stringify({ argv: process.argv.slice(2), stdin, cwd: process.cwd() }));
  const ev = (d) => JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: d } });
  const hello = ev({ type: 'text_delta', text: 'Hello' });
  // split mid-object, the way a real stdout chunk boundary lands
  process.stdout.write(ev({ type: 'thinking_delta', thinking: 'planning' }) + '\\n' + hello.slice(0, 20));
  setTimeout(() => {
    process.stdout.write(hello.slice(20) + '\\n');
    process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: 'Hello' }) + '\\n');
    process.exit(0);
  }, 10);
}
${MAIN}`);

  const events = await collect(claude.chatStream({
    model: 'claude-sonnet-5',
    messages: [{ role: 'system', content: 'PROTOCOL' }, { role: 'user', content: 'make a page' }],
  }));
  assert.deepEqual(events, [
    { message: { thinking: 'planning' } },
    { message: { content: 'Hello' } },
  ]);

  const seen = JSON.parse(fs.readFileSync(dump, 'utf8'));
  // the transcript goes in on stdin, never on the command line
  assert.match(seen.stdin, /## USER\nmake a page/);
  assert.equal(seen.stdin.includes('PROTOCOL'), false, 'system prompt travels by file');
  // the flags that keep Claude Code a text generator rather than an agent
  assert.ok(seen.argv.includes('--strict-mcp-config'));
  assert.ok(seen.argv.includes('--disable-slash-commands'));
  assert.equal(seen.argv[seen.argv.indexOf('--tools') + 1], '', 'empty --tools survives shell:false');
  assert.equal(seen.argv[seen.argv.indexOf('--model') + 1], 'claude-sonnet-5');
  // a neutral cwd, so no CLAUDE.md or project memory is picked up
  assert.equal(fs.realpathSync(seen.cwd), fs.realpathSync(os.tmpdir()));
  // the system prompt is passed as a file, since it embeds the whole project
  const sysFile = seen.argv[seen.argv.indexOf('--system-prompt-file') + 1];
  assert.match(path.basename(sysFile), /^replica-claude-sys-/);
  // ...and is cleaned up once the stream ends
  assert.equal(fs.existsSync(sysFile), false);
});

test('claude chatStream omits --model when none is chosen', async () => {
  const dump = path.join(tmp, 'argv-nomodel.json');
  useStub('claude-nomodel', `
function run() {
  require('fs').writeFileSync(${JSON.stringify(dump)}, JSON.stringify(process.argv.slice(2)));
  process.exit(0);
}
${MAIN}`);
  await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(JSON.parse(fs.readFileSync(dump, 'utf8')).includes('--model'), false);
});

test('claude chatStream reports a crash with the binary stderr', async () => {
  useStub('claude-crash', `
function run() { process.stderr.write('boom: bad flag'); process.exit(3); }
${MAIN}`);
  const events = await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(events.length, 1);
  assert.match(events[0].error, /claude exited 3: boom: bad flag/);
});

test('claude chatStream translates a not-logged-in result', async () => {
  useStub('claude-auth', `
function run() {
  process.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'Not logged in. Please run /login' }) + '\\n');
  process.exit(0);
}
${MAIN}`);
  const events = await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(events.length, 1);
  assert.match(events[0].error, /claude login/);
});

test('claude chatStream keeps partial output when the binary exits nonzero', async () => {
  useStub('claude-partial', `
function run() {
  process.stdout.write(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'half an answer' } } }) + '\\n');
  setTimeout(() => process.exit(1), 20);
}
${MAIN}`);
  const events = await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  // content already reached the user, so the exit code is not turned into an error
  assert.deepEqual(events, [{ message: { content: 'half an answer' } }]);
});

test('claude chatStream surfaces a missing binary as a fixable message', async () => {
  Object.assign(config.claude, { enabled: true, bin: path.join(tmp, 'gone'), binArgs: [] });
  const events = await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(events.length, 1);
  assert.match(events[0].error, /not found/);
  assert.match(events[0].error, /REPLICA_CLAUDE_BIN/);
});

test('claude chatStream stops when the turn is aborted', async () => {
  useStub('claude-slow', `
function run() {
  const ev = JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'tick' } } });
  process.stdout.write(ev + '\\n');
  setInterval(() => process.stdout.write(ev + '\\n'), 20);
}
${MAIN}`);
  const ac = new AbortController();
  const out = [];
  for await (const ev of claude.chatStream({ messages: [{ role: 'user', content: 'hi' }], signal: ac.signal })) {
    out.push(ev);
    if (out.length === 1) ac.abort();
  }
  // the loop ends rather than hanging on a process that would never stop
  assert.deepEqual(out[0], { message: { content: 'tick' } });
});

test('claude chatStream gives up after its timeout', async () => {
  useStub('claude-hang', `function run() { setInterval(() => {}, 1000); }\n${MAIN}`);
  config.claude.timeoutMs = 150;
  const events = await collect(claude.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  config.claude.timeoutMs = saved.timeoutMs;
  assert.match(events[0].error, /did not respond within/);
});

// --- plain-text cli providers ------------------------------------------------

function plain(name, js, args = () => []) {
  return makeProvider({
    id: 'stubcli',
    label: 'Stub',
    cfg: { enabled: true, ...stub(name, js) },
    catalog: [],
    args,
  });
}

test('a plain cli provider forwards stdout as content and the prompt on stdin', async () => {
  const dump = path.join(tmp, 'plain-stdin.json');
  const p = plain('plain-ok', `
function run(stdin) {
  require('fs').writeFileSync(${JSON.stringify(dump)}, JSON.stringify({ stdin, argv: process.argv.slice(2) }));
  process.stdout.write('Sure, ');
  setTimeout(() => { process.stdout.write('here you go.'); process.exit(0); }, 10);
}
${MAIN}`, (model) => (model ? ['-m', model] : []));

  const events = await collect(p.chatStream({
    model: 'm1',
    messages: [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'hi' }],
  }));
  assert.equal(events.map((e) => e.message.content).join(''), 'Sure, here you go.');

  const seen = JSON.parse(fs.readFileSync(dump, 'utf8'));
  // these CLIs take one undivided prompt, system included
  assert.equal(seen.stdin, 'SYS\n\n---\n\n## USER\nhi');
  assert.deepEqual(seen.argv, ['-m', 'm1']);
});

test('a plain cli provider reports a nonzero exit', async () => {
  const p = plain('plain-crash', `
function run() { process.stderr.write('not logged in'); process.exit(2); }
${MAIN}`);
  const events = await collect(p.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.match(events.at(-1).error, /stubcli exited 2: not logged in/);
});

test('a plain cli provider reports a missing binary', async () => {
  const p = makeProvider({
    id: 'stubcli',
    label: 'Stub',
    cfg: { enabled: true, bin: path.join(tmp, 'nope'), binArgs: [] },
    catalog: [],
    args: () => [],
  });
  const events = await collect(p.chatStream({ messages: [{ role: 'user', content: 'hi' }] }));
  assert.match(events[0].error, /not found/);
});

test('a plain cli provider stops when the turn is aborted', async () => {
  const p = plain('plain-slow', `
function run() { process.stdout.write('tick'); setInterval(() => process.stdout.write('tick'), 20); }
${MAIN}`);
  const ac = new AbortController();
  const out = [];
  for await (const ev of p.chatStream({ messages: [{ role: 'user', content: 'hi' }], signal: ac.signal })) {
    out.push(ev);
    if (out.length === 1) ac.abort();
  }
  assert.deepEqual(out[0], { message: { content: 'tick' } });
});
