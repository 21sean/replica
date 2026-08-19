'use strict';

/**
 * Replica ships no runtime dependencies, so the rules here lean on what the
 * language and Node already give us rather than on plugins. The set is aimed
 * at the mistakes this codebase can actually make: an unhandled promise in a
 * stream, a variable that outlived its refactor, a stray console.log in a
 * server that has a real logger.
 */

const NODE_GLOBALS = {
  require: 'readonly',
  module: 'writable',
  exports: 'writable',
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  fetch: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  setImmediate: 'readonly',
  queueMicrotask: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
};

const BROWSER_GLOBALS = {
  window: 'readonly',
  document: 'readonly',
  innerWidth: 'readonly',
  innerHeight: 'readonly',
  navigator: 'readonly',
  location: 'readonly',
  history: 'readonly',
  localStorage: 'readonly',
  sessionStorage: 'readonly',
  fetch: 'readonly',
  console: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  Blob: 'readonly',
  File: 'readonly',
  FileReader: 'readonly',
  FormData: 'readonly',
  Headers: 'readonly',
  Request: 'readonly',
  Response: 'readonly',
  AbortController: 'readonly',
  TextDecoder: 'readonly',
  TextEncoder: 'readonly',
  CustomEvent: 'readonly',
  Event: 'readonly',
  MutationObserver: 'readonly',
  IntersectionObserver: 'readonly',
  ResizeObserver: 'readonly',
  requestAnimationFrame: 'readonly',
  cancelAnimationFrame: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  queueMicrotask: 'readonly',
  getComputedStyle: 'readonly',
  matchMedia: 'readonly',
  crypto: 'readonly',
  HTMLElement: 'readonly',
  Node: 'readonly',
};

const SHARED_RULES = {
  // correctness
  'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none' }],
  'no-undef': 'error',
  'no-implicit-globals': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-var': 'error',
  'prefer-const': ['error', { destructuring: 'all' }],
  'no-constant-binary-expression': 'error',
  'no-self-compare': 'error',
  'no-unmodified-loop-condition': 'error',
  'no-unreachable-loop': 'error',
  'no-template-curly-in-string': 'error',
  'no-return-assign': 'error',
  'no-throw-literal': 'error',
  'no-async-promise-executor': 'error',
  'require-await': 'error',
  // style, kept to the handful this codebase is already consistent about
  'no-else-return': ['error', { allowElseIf: false }],
  'object-shorthand': ['error', 'properties'],
  'dot-notation': 'error',
  yoda: 'error',
};

// Deliberately left out: prefer-template and require-atomic-updates. The first
// is a taste rule this codebase does not follow, and the second flags every
// `x = await f()` in a stream handler without any of them being a real race.

module.exports = [
  {
    ignores: ['projects/**', 'node_modules/**', 'public/fonts/**'],
  },
  {
    // server: CommonJS on Node
    files: ['server.js', 'lib/**/*.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: NODE_GLOBALS,
    },
    rules: {
      ...SHARED_RULES,
      // the server has a levelled logger; console output belongs there
      'no-console': 'error',
    },
  },
  {
    // ...and the logger is where it actually writes
    files: ['lib/log.js'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: NODE_GLOBALS,
    },
    rules: SHARED_RULES,
  },
  {
    // workspace and marketing frontend: ES modules in the browser
    files: ['public/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: BROWSER_GLOBALS,
    },
    rules: {
      ...SHARED_RULES,
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
];
