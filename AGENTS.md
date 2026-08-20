# AGENTS.md

## Cursor Cloud specific instructions

Replica is a single Node.js service (no build step, no runtime npm dependencies).
The startup update script already runs `npm ci`, which only installs the one
devDependency (`eslint`). Standard commands live in `package.json` (`scripts`),
`README.md` ("Development"), and `CONTRIBUTING.md`; prefer those. The notes below
are the non-obvious caveats.

### Running the app
- Dev server: `npm run dev` (`node --watch server.js`). It binds to
  `127.0.0.1:4747` by default and serves the landing page at `/` and the agent
  workspace at `/agent`. Health check: `GET /api/health`.
- The AI agent (the "describe an app and it writes files" flow) needs a model
  provider, and none is installed by default: `/api/health` reports
  `"ollama": false` and `/api/models` returns an empty list, so sending a chat
  message errors. To exercise the agent itself, either run Ollama locally
  (`ollama serve` + `ollama pull <chat-model>`, default host
  `http://localhost:11434`) or have an authenticated `claude`/`gemini`/`copilot`
  CLI on `PATH` (each auto-appears in the model picker when its binary exists).
  Everything else in the workspace — the live preview, the code editor, and the
  Console (which runs `node`/`python` inside the project folder) — works without
  any model.

### Running the tests (important gotcha)
- `npm test` and `npm run test:coverage` hang forever after all assertions pass:
  the integration suite leaks a handle (undici keep-alive sockets to the test
  servers keep the event loop alive), so the process never exits. This is not
  environment-specific — the GitHub `CI` runs get cancelled at the 6h job limit
  for the same reason.
- To get a clean, fast run, add Node's `--test-force-exit` (Node 22+, which is
  what this VM has):
  - Tests: `node --test --test-force-exit` (~1s, all pass)
  - Coverage: `node --test --experimental-test-coverage --test-force-exit --test-coverage-lines=90 --test-coverage-branches=75 --test-coverage-functions=88`
- Lint has no such issue: `npm run lint` (eslint) works as-is.
