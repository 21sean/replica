<p align="center">
  <img src="public/favicon.svg" width="72" alt="Replica logo">
</p>

<h1 align="center">Replica</h1>

<p align="center">
  <strong>Build and run apps with an AI agent entirely on your machine.</strong>
</p>

<p align="center">
  Replica writes ordinary files, serves a live preview, runs its own checks, and
  keeps every project in a folder you control. No account, metering, or cloud
  workspace required.
</p>

<p align="center">
  <a href="https://github.com/21sean/replica/actions/workflows/ci.yml"><img src="https://github.com/21sean/replica/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 18 or newer">
  <img src="https://img.shields.io/badge/runtime_dependency-fflate-F26207" alt="One small runtime dependency: fflate">
</p>

![Replica building and repairing an app in the workspace](docs/screenshots/workspace.png)

Replica is a local-first coding workspace for Ollama and authenticated AI CLIs.
Describe an app, watch the agent stream files into the editor, and iterate in
the same window with chat, preview, code, and console tools.

## Why Replica

- **Local by default.** The server binds to loopback, projects stay on disk, and
  Ollama keeps prompts and code on your machine.
- **Real files, not an opaque workspace.** Open projects in any editor, put them
  in git, or copy the folder somewhere else.
- **An agent that checks its work.** The model can run allowlisted Node, Python,
  and npm commands, read the output, and fix what failed.
- **Immediate feedback.** File writes stream into the code editor and refresh
  the sandboxed preview as they complete.
- **Built-in recovery.** Every agent turn creates a checkpoint that can be
  restored from the conversation.
- **Provider choice.** Use Ollama, Claude CLI, Gemini CLI, or Copilot CLI. CLI
  providers reuse their existing local login.
- **Small dependency footprint.** One 8 kB library powers portable ZIP exports;
  the rest uses Node and web platform APIs directly.

## Quick start

You need [Node.js 18+](https://nodejs.org/) and at least one model provider.

### With Ollama

```bash
ollama pull qwen3.6:35b-a3b-q4_K_M
git clone https://github.com/21sean/replica.git
cd replica
npm install
npm start
```

Any Ollama chat model works. Larger coding models generally produce better
multi-file apps.

### With an authenticated CLI

If `claude`, `gemini`, or `copilot` is installed and logged in, Replica detects
it automatically. Clone the repository and start the server; no API key needs
to be pasted into Replica.

```bash
git clone https://github.com/21sean/replica.git
cd replica
npm install
npm start
```

Open **http://127.0.0.1:4747/agent** and describe what you want to build.

## The workspace

<p align="center">
  <img src="docs/screenshots/home.png" width="49%" alt="Replica prompt screen">
  <img src="docs/screenshots/editor.png" width="49%" alt="Replica code editor">
</p>

- **Chat:** build, change, debug, and copy completed responses.
- **Preview:** see static apps immediately or proxy a running development
  server with the Run button.
- **Code:** browse, edit, create, and delete files with syntax highlighting.
- **Console:** run allowlisted local commands inside the current project.
- **Projects:** search, rename, duplicate, download as ZIP, publish, or delete
  local projects.
- **Checkpoints:** restore the files from any previous agent turn.
- **Publishing:** give an app a stable `/apps/<project>/` URL on the same
  machine or local network.

## How it works

```mermaid
flowchart LR
    UI[Workspace] -->|message + model| API[Replica server]
    API -->|prompt + current files| MODEL[Model provider]
    MODEL -->|streamed protocol| PARSER[Agent parser]
    PARSER -->|narration| UI
    PARSER -->|file blocks| DISK[(Project folder)]
    PARSER -->|allowlisted commands| RUN[Local runtime]
    DISK -->|editor + preview| UI
    RUN -->|output for another model turn| MODEL
```

The system prompt is rebuilt from the current project files on every turn, so
manual edits are never hidden behind stale chat context. Complete
`<<<FILE: path>>> ... <<<END FILE>>>` blocks land on disk as soon as they finish
streaming. `<<<RUN: command>>>` requests execute through a strict local command
allowlist and return their output to the model.

For implementation details, see:

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [HTTP API reference](docs/API.md)
- [Security model](SECURITY.md)

## Configuration

Replica works without a configuration file. Set environment variables only when
you want to change the defaults:

- `HOST` / `PORT` — bind address and port; defaults to `127.0.0.1:4747`
- `OLLAMA_HOST` — Ollama base URL; defaults to `http://localhost:11434`
- `REPLICA_PROJECTS_DIR` — where projects are stored
- `REPLICA_ALLOWED_HOSTS` — additional hostnames allowed to reach the workspace
- `REPLICA_NUM_CTX` / `REPLICA_CTX_RESERVE` — model context sizing
- `REPLICA_AGENT_MAX_ITERS` — maximum self-check rounds per request
- `REPLICA_EXEC_TIMEOUT` — console command timeout in milliseconds
- `REPLICA_LOG_LEVEL` — `debug`, `info`, `warn`, or `error`

CLI providers can be disabled with `REPLICA_CLAUDE=0`,
`REPLICA_GEMINI=0`, or `REPLICA_COPILOT=0`. The full provider configuration is
documented in [the architecture guide](docs/ARCHITECTURE.md).

## Development

```bash
npm ci
npm run dev
npm run check
npm run test:coverage
```

The test suite boots the real server against mocked model providers and covers
project operations, streaming agent turns, checkpoints, process execution,
publishing, provider adapters, security guards, and frontend formatters. CI runs
on Linux, Windows, and macOS with Node 20 and 22.

Replica deliberately stays small: vanilla JavaScript in the browser, CommonJS
on the server, no frontend build step, and one focused runtime package.

## Security

Replica is a personal localhost tool, not a multi-tenant service. It validates
project paths, restricts executable commands, rejects cross-origin control
requests and DNS rebinding, and renders generated apps in a sandboxed iframe.
Read [SECURITY.md](SECURITY.md) before exposing the workspace beyond your
machine.

## License

[MIT](LICENSE)
