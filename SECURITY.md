# Security model

Replica is a **personal, single-user, localhost tool**. It is designed to be run
by you, for you, on your own machine, not deployed as a service. The measures
below are defense-in-depth for that scenario, not multi-tenant isolation.

## What Replica does

- **Binds to loopback by default.** The server listens on `127.0.0.1` unless you
  explicitly set `HOST=0.0.0.0`. Nothing is reachable from your network out of
  the box.
- **Path traversal guards everywhere.** Every user- or model-supplied path
  (file API, previews, agent file writes/deletes) is resolved through a single
  `safeJoin` helper that rejects `..` escapes, absolute paths, drive-letter
  paths, and null bytes. The agent cannot write outside its project folder.
- **Console command allowlist.** `/exec` only accepts commands starting with
  local runtimes (`node`, `python`, `npm`, and similar), runs them with the
  project as cwd, and enforces a timeout and output cap. Shell metacharacters
  (`;`, `&`, `|`, `<`, `>`, backticks, `$(`, newlines) and null bytes are
  rejected outright, so an allowlisted prefix cannot chain into arbitrary
  commands.
- **Pinned Host header.** The workspace, the API, and previews only answer to
  the names Replica listens on (loopback by default, plus anything in
  `REPLICA_ALLOWED_HOSTS`). A request arriving as `Host: evil.example` is
  refused, which is what makes DNS rebinding fail: an attacker can point their
  domain at `127.0.0.1`, but the request still carries their hostname.
- **Origin checks on the control surface.** Browsers send some cross-site POSTs
  without a preflight, so CORS alone would not stop the write from landing.
  Replica refuses any request to `/api/`, `/agent`, or `/preview/` whose `Origin` is
  not its own, so a site you happen to have open cannot create projects, write
  files, or run commands behind your back. `Origin: null`, which is what a
  sandboxed preview iframe sends, is refused too.
- **Sandboxed previews.** Generated apps render in an iframe with a `sandbox`
  attribute; preview responses are served `Cache-Control: no-store` with
  `X-Content-Type-Options: nosniff`.
- **Outbound only to your model providers.** The server talks to the providers
  you configure (local Ollama by default, optional CLI providers). There is no
  telemetry, no update check, and no analytics.

## What Replica does not defend against

Be aware of these before changing the defaults:

- **The console is code execution by design.** `node script.js` runs with your
  user's privileges. The allowlist prevents *accidental* shell commands, not a
  determined attacker who can already write project files. Treat generated code
  the way you'd treat code from any untrusted source: read it before running it
  outside the sandboxed preview.
- **Previews are served from the same origin.** Generated apps live under
  `/preview/`, which shares an origin with the workspace. The sandbox attribute
  gives them an opaque origin, so their calls to the API arrive as
  `Origin: null` and are refused. That is a guard, not isolation: read
  generated code before running it outside the preview, or run Replica under a
  separate OS user if the distinction matters to you.
- **There is no authentication.** Replica assumes one user on one machine.
  Anyone who can reach the port under an allowed hostname has the same
  authority you do. `HOST=0.0.0.0` publishes apps under `/apps/` to your
  network; reaching the workspace itself from another machine additionally
  needs that address in `REPLICA_ALLOWED_HOSTS`, and you should only add it on
  a network where you trust every device, ideally behind an authenticating
  reverse proxy.

## Reporting

If you find a vulnerability that violates the model above, please open a GitHub
issue (or a private security advisory) with reproduction steps.
