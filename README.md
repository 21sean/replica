# Replica

A Replit-style AI workspace that runs entirely on your own machine. Describe an
app in plain English and an agent writes real files to your disk, serves them in
a live preview, and keeps talking to you about them. A code editor and a console
sit next to the preview. No account, no credit balance, no cloud, and nothing
that phones home.

[![CI](https://github.com/21sean/replica/actions/workflows/ci.yml/badge.svg)](https://github.com/21sean/replica/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen)
![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-orange)

![The Replica workspace: the agent has built a habit tracker, hit a runtime error in the preview, diagnosed it, and rewritten the file](docs/screenshots/workspace.png)

That screenshot is one unedited session. The agent wrote three files, the preview
threw a `ReferenceError`, Replica offered to hand the error back, and the next
turn found the scoping bug and rewrote `script.js`.

## What it does

The agent streams its thinking, narrates a plan, then emits complete files that
are written to disk as they arrive, so you watch the app assemble itself. Keep
chatting and it iterates: every turn rebuilds the system prompt from the current
contents of the project folder, so it sees your manual edits too.

It can also check its own work. Mid-turn the model can ask to run a command
(`<<<RUN: node check.js>>>`), read the output, and fix what it finds, up to three
rounds per message. Runtime errors from the preview come back the same way,
through a one-click "Fix with Agent" button.

Everything else it needs is in the same window:

- Live preview, with a code editor beside it that shows files streaming in while
  the agent writes them. Ctrl+S saves.
- A console for running `node` and `python` inside the project folder.
- Run, for projects that are servers rather than static pages. Replica picks a
  free port, starts the process, streams its logs to the console, and points the
  preview at it. Node and Python backends both work.
- Publish, which gives a project a stable URL at `/apps/<project>/` that any
  browser tab can open. Set `HOST=0.0.0.0` and it works across your LAN.
- Checkpoints. The previous version of every file is snapshotted before the agent
  touches it, so a bad generation is one click from undone.

Projects are ordinary folders. Open them in VS Code, copy them, delete them, put
them in git. Nothing is hidden in a database. Generated apps are told to avoid
CDNs, so you can unplug the network and everything still runs.

There is also a landing page at `/`, which is mostly a joke at the expense of
the thing it imitates. It has a pricing section whose three tiers cost $0, $0,
and "$0 / forever", an Upgrade button that tells you there is nothing to
upgrade, and a credits meter in the sidebar reading "Unlimited, runs on
Ollama".

## Quickstart

You need Node 18 or newer and at least one model provider. The default is
[Ollama](https://ollama.com) running locally with a chat model. If you already
have the `claude` CLI installed and logged in, it shows up in the model picker on
its own, with no API key and no Ollama needed.

```bash
ollama pull qwen3.6:35b-a3b-q4_K_M   # or any chat model you like
git clone https://github.com/21sean/replica.git
cd replica
node server.js
```

| URL | What |
|---|---|
| `http://127.0.0.1:4747/` | Landing page |
| `http://127.0.0.1:4747/agent` | Agent workspace |

Open the workspace, describe what you want, and watch it happen. The first
message after Ollama has been idle takes a while, because the model has to load
into memory first.

![Home: "what do you want to make?"](docs/screenshots/home.png)

The Code tab is a real editor, not a viewer. Edit a file, save it, and the
agent's next turn works from what you wrote.

![The code editor, with the file tree and syntax highlighting](docs/screenshots/editor.png)

## How it works

```mermaid
flowchart LR
    UI[Workspace UI] -- "POST /chat (message)" --> S[Replica server]
    S -- "system prompt =\nprotocol + live project files" --> O[Model provider]
    O -- "streamed tokens" --> P[Streaming protocol parser]
    P -- "thinking / narration" --> UI
    P -- "complete file blocks" --> D[(Project folder\non disk)]
    D -- "live preview + editor" --> UI
```

The agent follows a strict output protocol. File writes stream as
`<<<FILE: path>>> … <<<END FILE>>>` blocks, parsed incrementally with
chunk-boundary hold-back, so each file lands on disk the moment its block
completes rather than at the end of the turn. Chat history is compacted down to
the narration plus a record of which files were touched, because the full
contents get rebuilt into the system prompt every turn anyway. The model works
against what is on disk, never against a stale transcript.

Ollama is the default provider, and the `claude`, `gemini`, and `copilot` CLIs
each appear in the model picker when their binary is present. The CLI providers
reuse a login you already have, so there is no API key to paste anywhere.

Diagrams and design decisions are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
The HTTP reference is in [docs/API.md](docs/API.md).

## Configuration

Everything is environment-driven. See [`lib/config.js`](lib/config.js).

| Variable | Default | Purpose |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind address. Loopback by default; set `0.0.0.0` to expose on your LAN. |
| `PORT` | `4747` | HTTP port. |
| `REPLICA_ALLOWED_HOSTS` | (loopback) | Extra hostnames the workspace and API will answer to, comma separated. Needed to reach the workspace itself from another machine. |
| `OLLAMA_HOST` | `http://localhost:11434` | Ollama base URL. |
| `REPLICA_PROJECTS_DIR` | `./projects` | Where generated projects live. |
| `REPLICA_TEMPERATURE` | `0.4` | Sampling temperature for the agent. |
| `REPLICA_NUM_CTX` | `32768` | Context window requested from Ollama. |
| `REPLICA_CTX_RESERVE` | `1024` | Tokens reserved for the model's reply when trimming history to fit the window. |
| `REPLICA_AGENT_MAX_ITERS` | `3` | Max model rounds per user message when the agent runs commands to verify its work. |
| `REPLICA_KEEP_ALIVE` | `20m` | How long Ollama keeps the model loaded. |
| `REPLICA_EXEC_TIMEOUT` | `60000` | Console command timeout (ms). |
| `REPLICA_CLAUDE` | `1` | Set `0` to hide the Claude CLI provider. Needs `claude` installed and logged in; no API key. |
| `REPLICA_CLAUDE_BIN` | `claude` | Path to the `claude` binary (`claude.exe` on Windows). |
| `REPLICA_CLAUDE_BIN_ARGS` | (empty) | Arguments placed before Replica's own, for a CLI that has to be launched through a wrapper. |
| `REPLICA_CLAUDE_EFFORT` | `medium` | Reasoning effort passed to `claude`: `low`..`max`. |
| `REPLICA_CLAUDE_MAX_OUTPUT` | `32000` | Max output tokens per Claude reply. Whole files can be large. |
| `REPLICA_GEMINI` / `REPLICA_COPILOT` | `1` | Set `0` to hide the Gemini / Copilot CLI providers. They appear only when installed. |
| `REPLICA_GEMINI_BIN_ARGS` / `REPLICA_COPILOT_BIN_ARGS` | (empty) | Wrapper arguments, as above. |
| `REPLICA_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |

## Development

```bash
npm run dev            # auto-restarting server (node --watch)
npm test               # the suite (node:test)
npm run lint           # eslint
npm run check          # lint, then test
npm run test:coverage  # the suite with coverage thresholds enforced
```

The integration tests boot the whole app against a mocked Ollama and drive a
complete agent turn: streamed events, files written to disk, history persisted,
preview served. The CLI providers are tested against stub binaries, so nothing
has to be installed for them to run. CI runs the suite on Linux, Windows, and
macOS across Node 20 and 22, and separately enforces coverage of 90% of lines
and 75% of branches.

ESLint is the only dependency in the repo and it is a devDependency. The server
and its tests still install nothing, which is why the test matrix has no install
step.

## Project layout

```
replica/
├── server.js          entry point: boot, bind, graceful shutdown
├── lib/
│   ├── config.js      environment-driven configuration
│   ├── app.js         HTTP app factory: routing, static, previews
│   ├── routes.js      JSON API + streaming chat endpoint
│   ├── agent.js       protocol prompt, context builder, streaming parsers
│   ├── providers.js   provider registry: merged catalog, health, chatStream
│   ├── providers/     claude / gemini / copilot CLI adapters + shared stream plumbing
│   ├── ollama.js      Ollama client (models, chat stream)
│   ├── store.js       project store (plain folders + .replica/ state)
│   ├── security.js    path safety, command allowlist, host + origin guards
│   ├── httpx.js       request/response helpers, MIME
│   └── log.js         leveled logger
├── public/
│   ├── index.html     landing page
│   ├── agent.html     workspace shell
│   └── js/            workspace frontend: ES modules, no build step
├── test/              node:test suite
└── projects/          your generated projects (gitignored)
```

## Security

Replica is a personal localhost tool rather than a multi-tenant service.
[SECURITY.md](SECURITY.md) has the whole threat model. The short version: it
binds to loopback, every file path goes through one traversal guard, console
commands are allowlisted to local runtimes with shell metacharacters rejected,
and previews render in a sandboxed iframe.

The workspace and the API also check the `Host` header against the addresses
Replica actually listens on, and reject requests whose `Origin` is not its own.
Both matter more than they sound. A browser will send some cross-site POSTs to
`127.0.0.1` with no preflight to stop them, and anyone can point a domain at
`127.0.0.1` so their page becomes same-origin with your workspace.

## License

[MIT](LICENSE)
