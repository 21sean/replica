'use strict';

/**
 * Plumbing shared by the CLI-backed providers. Both of them bridge a spawned
 * process into an async generator, and the Claude one additionally has to read
 * NDJSON off a stdout stream that splits wherever the OS felt like splitting
 * it. Both pieces live here, away from the spawn calls, so they can be tested
 * without a child process. lib/agent.js exports its parsers the same way.
 */

/**
 * A queue that an event-emitter can push into and an async generator can pull
 * from. `close()` ends the iteration once the buffer drains.
 */
function createQueue() {
  const buf = [];
  let waiting = null;
  let closed = false;
  const wake = (result) => {
    const w = waiting;
    waiting = null;
    w(result);
  };
  return {
    push(v) {
      if (waiting) return wake({ value: v, done: false });
      buf.push(v);
    },
    close() {
      closed = true;
      if (waiting) wake({ value: undefined, done: true });
    },
    get size() {
      return buf.length;
    },
    [Symbol.asyncIterator]() {
      return this;
    },
    next() {
      if (buf.length) return Promise.resolve({ value: buf.shift(), done: false });
      if (closed) return Promise.resolve({ value: undefined, done: true });
      return new Promise((resolve) => { waiting = resolve; });
    },
  };
}

/**
 * Read newline-delimited JSON out of arbitrarily chunked stdout. Each complete
 * line is parsed and handed to `onObject`; a line that is blank or not valid
 * JSON is skipped, since a CLI is free to print progress noise alongside its
 * stream. A trailing partial line is held until the rest of it arrives.
 */
function createNdjsonReader(onObject) {
  let buf = '';
  return {
    feed(chunk) {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        onObject(obj);
      }
    },
    /** Whatever is still buffered, for assertions and diagnostics. */
    get pending() {
      return buf;
    },
  };
}

/**
 * Fold Replica's message array into the single prompt a print-mode CLI takes.
 * System messages are joined and returned separately, since some CLIs accept a
 * system prompt of their own; the rest becomes a labelled transcript.
 */
function splitMessages(messages) {
  const system = [];
  const turns = [];
  for (const m of messages) {
    if (m.role === 'system') system.push(m.content);
    else turns.push(`## ${m.role === 'assistant' ? 'ASSISTANT' : 'USER'}\n${m.content}`);
  }
  return { systemPrompt: system.join('\n\n'), userPrompt: turns.join('\n\n') };
}

/** The same fold for CLIs that take one undivided prompt on stdin. */
function flatten(messages) {
  const { systemPrompt, userPrompt } = splitMessages(messages);
  return [systemPrompt, userPrompt].filter(Boolean).join('\n\n---\n\n');
}

module.exports = { createQueue, createNdjsonReader, splitMessages, flatten };
