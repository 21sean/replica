# Changelog

## 0.3.0 - 2026-08-20

- Projects can be downloaded as portable ZIP archives from the project menu.
  Exports use the focused `fflate` package and exclude Replica state, dependency
  folders, and git history.
- Projects can be duplicated from the project menu. The copy keeps the source
  files, description, and run command, while starting unpublished with fresh
  chat and checkpoint history.
- Completed agent responses now have a one-click copy action in both live turns
  and restored conversation history.
- The README is now a shorter product overview with a clearer quick start,
  focused feature list, workspace tour, and links to deeper technical docs.

## 0.2.0 - 2026-08-19

- Security: the workspace, the API, and previews now check the `Host` header
  against the addresses Replica listens on, and reject a request whose `Origin`
  is not Replica's own. That closes cross-site writes (a simple POST needs no
  preflight, so CORS alone would not have stopped one) and DNS rebinding (an
  attacker-controlled name pointed at `127.0.0.1` still arrives with their
  hostname). `Origin: null` is refused too, which covers a hostile generated app
  calling the API from its sandboxed preview. Published apps under `/apps/` stay
  exempt so LAN sharing keeps working, and `REPLICA_ALLOWED_HOSTS` opts extra
  hostnames in
- The workspace frontend is now 17 ES modules under `public/js/` instead of one
  2052-line file, loaded with `<script type="module">`, still with no build step.
  Cross-module state assignment became `clearWorkspace()`, `resetRunState()`,
  and `adoptRunState()`. `highlight.js` is a module rather than a `window`
  global, which is what makes it testable
- Tests: stub-binary coverage for the CLI providers (spawn flags, stdin prompt,
  stdout mapping, aborts, timeouts, error paths) and for the pure frontend
  modules, including the escaping that guards `innerHTML`. Coverage went from
  89% to 97% of lines; `lib/providers/` went from about 46% to about 99%
- The queue and NDJSON reader the CLI providers each had their own copy of now
  live in `lib/providers/stream.js`
- `REPLICA_CLAUDE_BIN_ARGS`, `REPLICA_GEMINI_BIN_ARGS`, and
  `REPLICA_COPILOT_BIN_ARGS` place arguments before Replica's own, for a CLI
  that cannot be executed directly
- Tooling: ESLint with a flat config (the only dependency in the repo, and a
  devDependency), plus coverage thresholds enforced by node itself. CI gained a
  lint job and a coverage job; the test matrix still installs nothing

- Bring-your-own model providers: alongside local Ollama, the agent can run on
  the already-authenticated `claude` CLI (Claude Opus/Sonnet/Haiku) with no API
  key, reusing your existing `claude login`. Gemini and Copilot CLIs are wired
  through the same adapter. Providers are auto-detected, so each only appears in
  the model picker when its CLI is installed; the chat request carries an
  explicit `provider`, and `/api/models` returns a merged, namespaced catalog.
  The agent loop, protocol, checkpoints, and RUN loop are provider-agnostic. See
  `lib/providers.js` and `lib/providers/`.
- Real publishing: `published` lives in project metadata and gates stable
  `/apps/<project>/` URLs (static or proxied to the running process); the
  Published Projects view links and copies those URLs
- Workspace state (profile, prefs, workspace name, model) moved server-side to
  `projects/workspace.json` with one-time migration from localStorage, so
  every browser sees the same workspace
- Syntax-highlighted editor: a zero-dependency tokenizer (JS/TS, CSS, HTML,
  JSON, Python) rendered under a transparent textarea, so editing behavior is
  unchanged; `fileChunk` chat events now carry the streamed text and the Code
  tab shows files assembling live as the agent writes them
- Agent RUN loop: `<<<RUN: command>>>` markers execute allowlisted commands
  mid-turn and feed the output back to the model for up to
  `REPLICA_AGENT_MAX_ITERS` rounds, so the agent can verify and fix its own
  work; run results render in chat with expandable output
- Preview error bridge: runtime errors in statically served previews report
  back to the workspace with a one-click Fix with Agent prompt
- Run button: start a long-lived dev server per project (`POST /run`, `/stop`,
  incremental `/logs`); the process gets a free port via `PORT` and the
  preview proxies to it once it accepts connections, so Node and Python
  server apps preview like static sites
- Per-turn checkpoints: every agent turn snapshots the files it touches before
  writing, and a Restore checkpoint button on each turn rolls the project back
  (`GET /checkpoints`, `POST /rollback`)
- Chat history is trimmed oldest-first to fit the model context window
  (`REPLICA_CTX_RESERVE` controls the reply reserve); long sessions no longer
  silently overflow `num_ctx`
- Console commands now reject shell metacharacters (`;`, `&`, `|`, `<`, `>`,
  backticks, `$(`, newlines), closing the chaining bypass of the runtime
  allowlist
- `safeJoin` and command allowlist reject null bytes in path and command input

## 0.1.0 - 2026-07-07

Initial release.

- Marketing landing page (`/`) with a functional prompt hand-off into the workspace
- Agent workspace (`/agent`): onboarding, home, projects, and a full IDE view
  (agent chat · live preview · code editor · console)
- Streaming agent pipeline over Ollama: thinking channel, narration, and
  file blocks written to disk mid-stream with truncation flagging
- Per-turn context rebuilt from the live project files; compacted chat history
- Project store: plain folders with `.replica/` metadata; import, delete, rename
- Console command runner (allowlisted local runtimes, timeout, output cap)
- Environment-driven config; loopback binding by default; graceful shutdown
- Unit + integration test suite (`node:test`, mocked Ollama); CI matrix across
  Linux/Windows/macOS on Node 20/22
- Zero npm dependencies throughout
