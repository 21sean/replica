'use strict';

const path = require('path');

const ROOT = path.join(__dirname, '..');

/**
 * All runtime configuration, sourced from the environment with safe defaults.
 * Replica binds to loopback by default. Set HOST=0.0.0.0 explicitly to
 * expose it on a network.
 */
const HOST = process.env.HOST || '127.0.0.1';

const config = {
  host: HOST,
  port: intEnv('PORT', 4747),

  // Host names the workspace and API will answer to, which is what makes DNS
  // rebinding fail. Loopback is always in; a literal HOST joins it. Sharing
  // the workspace itself over a LAN needs the address added explicitly:
  //   REPLICA_ALLOWED_HOSTS=192.168.1.20,my-laptop.local
  // Published apps under /apps/ are exempt and answer to any hostname.
  allowedHosts: allowedHosts(HOST),
  ollamaHost: (process.env.OLLAMA_HOST || 'http://localhost:11434').replace(/\/+$/, ''),

  publicDir: path.join(ROOT, 'public'),
  projectsDir: process.env.REPLICA_PROJECTS_DIR || path.join(ROOT, 'projects'),

  // request handling
  bodyLimitBytes: intEnv('REPLICA_BODY_LIMIT', 20 * 1024 * 1024),

  // agent / model settings
  temperature: floatEnv('REPLICA_TEMPERATURE', 0.4),
  numCtx: intEnv('REPLICA_NUM_CTX', 32768),
  keepAlive: process.env.REPLICA_KEEP_ALIVE || '20m',
  contextFileCap: intEnv('REPLICA_CONTEXT_FILE_CAP', 24_000),
  contextTotalCap: intEnv('REPLICA_CONTEXT_TOTAL_CAP', 90_000),
  ctxReserve: intEnv('REPLICA_CTX_RESERVE', 1024),
  agentMaxIters: intEnv('REPLICA_AGENT_MAX_ITERS', 3),

  // console command execution
  execTimeoutMs: intEnv('REPLICA_EXEC_TIMEOUT', 60_000),
  execOutputCap: intEnv('REPLICA_EXEC_OUTPUT_CAP', 200_000),

  // BYO-model providers that shell out to an already-authenticated local CLI.
  // No API key: they reuse whatever the user logged in with. Each is gated on
  // its binary being present, so it only appears when actually installed.
  claude: {
    enabled: process.env.REPLICA_CLAUDE !== '0',
    bin: process.env.REPLICA_CLAUDE_BIN || (process.platform === 'win32' ? 'claude.exe' : 'claude'),
    // Args placed before Replica's own, for a CLI that has to be launched
    // through something else: REPLICA_CLAUDE_BIN=node with
    // REPLICA_CLAUDE_BIN_ARGS=/path/to/cli.js, or a wsl / wrapper prefix.
    binArgs: wordsEnv('REPLICA_CLAUDE_BIN_ARGS'),
    effort: process.env.REPLICA_CLAUDE_EFFORT || 'medium',
    maxOutputTokens: intEnv('REPLICA_CLAUDE_MAX_OUTPUT', 32_000),
    timeoutMs: intEnv('REPLICA_CLAUDE_TIMEOUT', 180_000),
  },
  gemini: {
    enabled: process.env.REPLICA_GEMINI !== '0',
    bin: process.env.REPLICA_GEMINI_BIN || (process.platform === 'win32' ? 'gemini.cmd' : 'gemini'),
    binArgs: wordsEnv('REPLICA_GEMINI_BIN_ARGS'),
  },
  copilot: {
    enabled: process.env.REPLICA_COPILOT !== '0',
    bin: process.env.REPLICA_COPILOT_BIN || (process.platform === 'win32' ? 'copilot.cmd' : 'copilot'),
    binArgs: wordsEnv('REPLICA_COPILOT_BIN_ARGS'),
  },

  logLevel: process.env.REPLICA_LOG_LEVEL || 'info',
};

/** Loopback, plus a literal HOST, plus anything the user opted into. */
function allowedHosts(host) {
  const set = new Set(['localhost', '127.0.0.1', '::1']);
  if (host && host !== '0.0.0.0' && host !== '::') set.add(host.toLowerCase());
  for (const h of String(process.env.REPLICA_ALLOWED_HOSTS || '').split(',')) {
    const clean = h.trim().toLowerCase();
    if (clean) set.add(clean);
  }
  return [...set];
}

/** Whitespace-separated argument list from the environment. */
function wordsEnv(name) {
  return String(process.env[name] || '').split(/\s+/).filter(Boolean);
}

function intEnv(name, fallback) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) ? v : fallback;
}
function floatEnv(name, fallback) {
  const v = parseFloat(process.env[name]);
  return Number.isFinite(v) ? v : fallback;
}

module.exports = config;
