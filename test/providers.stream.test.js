'use strict';

/**
 * The plumbing under the CLI providers: the queue that bridges a child
 * process into an async generator, and the NDJSON reader that has to cope
 * with stdout splitting wherever the OS chose to split it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueue, createNdjsonReader, splitMessages, flatten } = require('../lib/providers/stream');

async function drain(queue) {
  const out = [];
  for await (const v of queue) out.push(v);
  return out;
}

test('queue yields values pushed before iteration starts', async () => {
  const q = createQueue();
  q.push(1);
  q.push(2);
  q.close();
  assert.deepEqual(await drain(q), [1, 2]);
});

test('queue yields values pushed while a consumer is waiting', async () => {
  const q = createQueue();
  const collected = drain(q);
  // the consumer is parked on next() before anything arrives
  await new Promise((r) => setImmediate(r));
  q.push('a');
  await new Promise((r) => setImmediate(r));
  q.push('b');
  q.close();
  assert.deepEqual(await collected, ['a', 'b']);
});

test('queue drains buffered values before ending', async () => {
  const q = createQueue();
  q.push('x');
  q.push('y');
  q.close();
  assert.equal(q.size, 2);
  assert.deepEqual(await drain(q), ['x', 'y']);
});

test('queue close is idempotent and ends an idle consumer', async () => {
  const q = createQueue();
  const collected = drain(q);
  await new Promise((r) => setImmediate(r));
  q.close();
  q.close();
  assert.deepEqual(await collected, []);
});

test('ndjson reader parses whole lines', () => {
  const seen = [];
  const r = createNdjsonReader((o) => seen.push(o));
  r.feed('{"a":1}\n{"a":2}\n');
  assert.deepEqual(seen, [{ a: 1 }, { a: 2 }]);
  assert.equal(r.pending, '');
});

test('ndjson reader reassembles objects split across chunks', () => {
  const seen = [];
  const r = createNdjsonReader((o) => seen.push(o));
  // a real stdout chunk boundary can land anywhere, including mid-token
  r.feed('{"type":"stream_e');
  assert.deepEqual(seen, []);
  r.feed('vent","n":1}');
  assert.deepEqual(seen, [], 'no newline yet, so nothing is complete');
  r.feed('\n{"n":2}\n');
  assert.deepEqual(seen, [{ type: 'stream_event', n: 1 }, { n: 2 }]);
});

test('ndjson reader holds a trailing partial line', () => {
  const seen = [];
  const r = createNdjsonReader((o) => seen.push(o));
  r.feed('{"n":1}\n{"n":2');
  assert.deepEqual(seen, [{ n: 1 }]);
  assert.equal(r.pending, '{"n":2');
});

test('ndjson reader skips blank lines and non-json noise', () => {
  const seen = [];
  const r = createNdjsonReader((o) => seen.push(o));
  r.feed('\n\n  \nStarting up...\n{"n":1}\n[not json\n{"n":2}\n');
  assert.deepEqual(seen, [{ n: 1 }, { n: 2 }]);
});

test('ndjson reader handles crlf line endings', () => {
  const seen = [];
  const r = createNdjsonReader((o) => seen.push(o));
  r.feed('{"n":1}\r\n{"n":2}\r\n');
  assert.deepEqual(seen, [{ n: 1 }, { n: 2 }]);
});

test('splitMessages separates system prompt from a labelled transcript', () => {
  const { systemPrompt, userPrompt } = splitMessages([
    { role: 'system', content: 'A' },
    { role: 'system', content: 'B' },
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'yo' },
  ]);
  assert.equal(systemPrompt, 'A\n\nB');
  assert.equal(userPrompt, '## USER\nhi\n\n## ASSISTANT\nyo');
});

test('flatten folds everything into one prompt', () => {
  assert.equal(
    flatten([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'hi' }]),
    'SYS\n\n---\n\n## USER\nhi',
  );
  // no system messages means no separator
  assert.equal(flatten([{ role: 'user', content: 'hi' }]), '## USER\nhi');
  assert.equal(flatten([]), '');
});
