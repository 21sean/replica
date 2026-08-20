# Architecture

Replica is deliberately small: a Node.js server with one focused runtime
dependency, a frontend of plain ES modules with no build step, and whichever
model provider you point it at. This document describes the pieces, the agent
streaming pipeline, and the design decisions behind them.

## System overview

```mermaid
flowchart TB
    subgraph Browser
        MP[Marketing page /]
        WS[Workspace /agent\npublic/js/ ES modules]
        IF[Preview iframe /preview/:id/]
    end

    subgraph Server["Replica server (Node + fflate)"]
        SEC[lib/security.js\nhost + origin guards\npath safety · cmd allowlist]
        APP[lib/app.js\nrouting · static · previews]
        API[lib/routes.js\nJSON API + chat stream]
        AGENT[lib/agent.js\nprompt builder · stream parsers]
        STORE[lib/store.js\nproject folders + .replica state]
        PROV[lib/providers.js\nprovider registry]
    end

    subgraph Adapters["lib/providers/"]
        OLL[lib/ollama.js\nOllama HTTP]
        CC[claudeCli.js\nclaude CLI]
        PC[plainCli.js\ngemini · copilot]
    end

    subgraph Machine["Your machine"]
        OLLAMA[Ollama daemon\nlocalhost:11434]
        CLIS[CLIs you already\nlogged into]
        DISK[(projects/\nplain folders)]
    end

    MP --> APP
    WS --> SEC
    IF --> SEC
    SEC --> APP
    APP --> API
    API --> AGENT
    API --> STORE
    API --> PROV
    API --> SEC
    PROV --> OLL
    PROV --> CC
    PROV --> PC
    OLL <--> OLLAMA
    CC <--> CLIS
    PC <--> CLIS
    STORE <--> DISK
```

**Module map**

| Module | Responsibility |
|---|---|
| `server.js` | Boot, bind (loopback by default), graceful shutdown, crash logging |
| `lib/app.js` | `createApp()` factory: request routing, static assets, preview serving, request logs |
| `lib/routes.js` | JSON API; the streaming `/chat` endpoint that orchestrates an agent turn |
| `lib/agent.js` | The protocol prompt, per-turn system prompt (embeds live file contents), and two streaming parsers |
| `lib/providers.js` | Provider registry: merged model catalog, per-provider health, one `chatStream()` for the rest of the app |
| `lib/ollama.js` | Ollama client: model listing, health, NDJSON chat stream as an async generator |
| `lib/providers/claudeCli.js` | The `claude` CLI in print mode, stripped of its own agent behaviour, normalised to Replica's event shape |
| `lib/providers/plainCli.js` | CLIs that print plain text (Gemini, Copilot), built from a small spec |
| `lib/providers/stream.js` | Shared plumbing: the queue bridging a child process to an async generator, and the NDJSON line reader |
| `lib/store.js` | Projects as plain directories; metadata + chat history + checkpoints under `.replica/` |
| `lib/proc.js` | Long-running project processes: spawn with a free `PORT`, readiness probe, log ring buffer, tree-kill |
| `lib/security.js` | `safeJoin` traversal guard, console command allowlist, and the Host and Origin guards |
| `lib/httpx.js`, `lib/log.js` | Request/response helpers, MIME table, leveled logging |

## An agent turn, end to end

```mermaid
sequenceDiagram
    participant UI as Workspace UI
    participant API as POST /api/projects/:id/chat
    participant CTX as Context builder
    participant OL as Ollama /api/chat
    participant TF as Think filter
    participant PP as Protocol parser
    participant FS as Project folder

    UI->>API: { message, model }
    API->>CTX: read project files
    CTX-->>API: system prompt (protocol + file contents)
    API->>OL: stream chat (history + new message)
    loop streamed NDJSON chunks
        OL-->>API: { thinking } / { content }
        API-->>UI: {type: "thinking", …}
        API->>TF: content tokens
        TF->>PP: non-think content
        alt narration
            PP-->>UI: {type: "token", …}
        else file block completes
            PP->>FS: write file
            PP-->>UI: {type: "fileDone", path, bytes}
        else delete marker
            PP->>FS: remove file
            PP-->>UI: {type: "deleted", path}
        end
    end
    API->>FS: persist compacted history (.replica/chat.json)
    API-->>UI: {type: "done", files, ms}
    UI->>UI: refresh preview + file tree
```

### The output protocol

The model is instructed to emit file operations in plain markers, never fenced:

```
<<<FILE: relative/path.ext>>>
(complete file contents)
<<<END FILE>>>

<<<DELETE: relative/path.ext>>>

<<<RUN: node check.js>>>
```

**The RUN loop.** `RUN` markers make the turn iterative: after the model's
reply finishes, the requested commands execute (same allowlist and timeout as
the console), their output is appended to the conversation as a `CONSOLE
OUTPUT` message, and the model is called again so it can fix what it sees or
confirm success. This bounds at `REPLICA_AGENT_MAX_ITERS` rounds (default 3)
per user message. The agent also hears back from the preview: a bridge script
injected into statically served preview HTML reports runtime errors to the
workspace, which offers a one-click "Fix with Agent" message.

Two streaming parsers process the token stream:

1. **Think filter** (`createThinkFilter`) — some models inline
   `<think>…</think>` spans instead of (or in addition to) Ollama's dedicated
   thinking channel. The filter splits those out so reasoning never leaks into
   narration or files.
2. **Protocol parser** (`createAgentParser`) — a small state machine over an
   accumulating buffer. Outside a file block it looks for `FILE`/`DELETE`
   markers; inside one it looks for the end marker.

**Chunk-boundary hold-back.** Tokens arrive in arbitrary slices, so a marker can
be split across chunks (`<<<FI` + `LE: x>>>`). The parser only flushes text when
it is provably not the beginning of a marker, holding back a small tail
(marker-length + margin) until more input arrives. The same reasoning applies to
the newline *after* a file marker: the marker regex must not consume it (it may
not have arrived yet), so a single leading newline is stripped at emit time
instead. The test suite feeds the parser one character at a time to lock this
behavior in.

**Truncation flagging.** If the stream ends mid-file (context exhausted, model
stopped, user aborted), the partial file is still written but flagged
`truncated: true`, the UI shows ⚠, and the persisted history records it so the
model knows to rewrite that file next turn.

### Context strategy

Rather than replaying an ever-growing transcript, each turn rebuilds reality
from disk:

- **System prompt** = protocol + project name/brief + *the current contents of
  every text file* (per-file and total caps keep it bounded).
- **History** is compacted before persisting: the assistant's narration is kept,
  but file bodies are replaced with one-line records like
  `(wrote index.html, 5132 chars)`. File contents would be stale the moment the
  user edits anything; the system prompt already carries the truth.
- **History is trimmed to the window.** Before each turn, `fitMessages` budgets
  the request against `REPLICA_NUM_CTX` (minus a reply reserve) using a
  chars/4 token estimate and drops the oldest turns first, inserting a short
  "N earlier messages omitted" note so the model knows the transcript is
  elided. Old turns are the cheapest thing to lose: the system prompt already
  contains the current state of every file.

This makes manual edits first-class: change a file in the Code tab (or in VS
Code directly) and the agent's next turn sees exactly what's on disk.

## Data layout

```
projects/
├── workspace.json                ← profile, prefs, workspace name (server-side)
└── pomodoro-timer-3f2a/          ← one plain folder per project
    ├── index.html                ← the project itself, nothing else mixed in
    ├── style.css
    ├── script.js
    └── .replica/                 ← Replica-internal state (skipped in listings)
        ├── meta.json             {id, name, description, published, runCommand?, createdAt, updatedAt, model}
        ├── chat.json             [{role, content, at, turn?}, …] (compacted)
        └── history/              ← per-turn checkpoints (newest 50 kept)
            └── <turnId>/
                ├── manifest.json {id, at, message, files: [{path, existed}]}
                └── files/        pre-turn copies of every touched file
```

**Publishing.** `meta.published` gates the `/apps/:id/*` routes: a stable URL
for the app that works in any browser tab with no workspace attached, serving
statically or proxying to the project's running process exactly like previews
(minus the error bridge). Set `HOST=0.0.0.0` to share published apps on your
network.

**Checkpoints.** Before the streaming parser overwrites or deletes a file, the
pre-turn version is copied into the turn's history folder. Restoring a
checkpoint unwinds every turn from the newest down to and including the target
(each manifest describes exactly how to undo its own turn), then removes the
consumed checkpoints. A bad generation is one click away from undone instead
of being permanent data loss.

Projects are the unit of everything: previews serve from the folder root, the
console runs with it as cwd, deletion is `rm -rf` of the folder, and backup is
"copy the folder".

## The frontend

`public/js/` is seventeen ES modules, no framework and no build step.
`agent.html` loads `main.js` as a module; the browser resolves everything else.

```
public/js/
  main.js        boot, sidebar, model catalog, view switching   ← entry
  state.js       server-backed workspace state (profile, prefs, model)
  dom.js         $, $$, el, ic, autosize
  format.js      escaping, byte/time formatting, markdown subset
  highlight.js   regex tokenizer for the editor
  ui.js          toasts, menus, selects, dialogs
  home.js  projects.js  security.js  integrations.js  settings.js  palette.js
  ide.js   chat.js  editor.js  preview.js  run.js  console.js
```

Each module exports only what another module imports. State lives with the
code that owns it: `run.js` holds the run state, `chat.js` holds the streaming
flags, `state.js` holds the workspace. Where another module used to reach in
and assign, there is now a named operation instead (`resetRunState()`,
`clearWorkspace()`), because ES modules make cross-module assignment an error
rather than a mystery.

`format.js` and `highlight.js` are pure: no DOM, no network, no state. That is
what lets `test/frontend.test.js` import them straight into Node and test the
markdown renderer and the highlighter without a browser or a build. Both write
strings into `innerHTML`, so escaping is tested explicitly.

`public/js/package.json` contains only `{"type": "module"}`. It tells Node
these `.js` files are ES modules when the test suite imports them; browsers
ignore it.

## Running server apps

Static projects are served straight from disk. For server apps, the Run button
starts one long-lived process per project (`lib/proc.js`):

1. Replica finds a free loopback port and spawns the command with it in `PORT`.
2. A probe reconnects every 300 ms until the app accepts connections.
3. From that moment `/preview/:id/*` proxies to `127.0.0.1:<port>` (plain
   `http.request` piping, no dependency); when the process exits or is
   stopped, the preview falls back to static file serving.
4. stdout/stderr land in a ring buffer (newest 2000 lines) that the Console
   tab polls incrementally with a cursor.

Stop is a tree-kill (`taskkill /T /F` on Windows, process-group signal
elsewhere) so shell-spawned grandchildren die too. All processes are killed on
server shutdown and on project deletion.

## Design decisions

- **A small dependency budget, on purpose.** The target audience runs this next
  to a 20 GB model file; a 200 MB `node_modules` for an HTTP server is absurd.
  Node and browser APIs cover almost everything. The exception is `fflate`, a
  focused package that creates portable ZIP exports without a large dependency
  tree or a hand-rolled archive implementation.
- **NDJSON over WebSockets/SSE.** The chat stream is a plain chunked HTTP
  response of JSON lines. `fetch` + `ReadableStream` consumes it in ~15 lines of
  client code, it proxies cleanly, and there's no connection state to manage.
- **Files written mid-stream.** Writing each file the moment its block completes
  (rather than at end of turn) gives the live "app assembling itself" preview
  and means an aborted turn still leaves useful work on disk.
- **Plain ES modules on the frontend.** No framework, and no build step either:
  `agent.html` loads `public/js/main.js` as a module and the browser resolves
  the rest. Editing a file and hitting refresh is the whole dev loop.
- **Loopback binding by default.** Exposing an agent that writes files and runs
  commands should be a deliberate act (`HOST=0.0.0.0`), not a default. The Host
  and Origin guards in `lib/security.js` mean a page on another origin cannot
  reach the API even though the browser will happily send it requests.

## Failure modes and handling

| Failure | Behavior |
|---|---|
| Ollama down | `/api/health` reports it; UI shows a red status dot; chat returns a structured error event |
| Model stops mid-file | File written with `truncated` flag; ⚠ in UI; recorded in history for the next turn |
| Client disconnects mid-turn | Server aborts the Ollama request; partial narration/files persisted with `(interrupted)` marker |
| Malformed model output | Non-protocol text is just narration; stray fences around file bodies are stripped; unparseable NDJSON lines are skipped |
| Unsafe file path from model | Rejected by `safeJoin`, surfaced as an error event, turn continues |
