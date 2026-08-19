'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {
  safeJoin, isAllowedCommand, isControlPath, isAllowedHost, isAllowedOrigin,
} = require('../lib/security');

const BASE = path.resolve(__dirname, 'fixture-base');

test('safeJoin resolves normal relative paths', () => {
  assert.equal(safeJoin(BASE, 'index.html'), path.join(BASE, 'index.html'));
  assert.equal(safeJoin(BASE, 'css/style.css'), path.join(BASE, 'css', 'style.css'));
  assert.equal(safeJoin(BASE, './a/./b.txt'), path.join(BASE, 'a', 'b.txt'));
});

test('safeJoin rejects traversal and absolute paths', () => {
  assert.equal(safeJoin(BASE, '../outside.txt'), null);
  assert.equal(safeJoin(BASE, 'a/../../outside.txt'), null);
  assert.equal(safeJoin(BASE, '..\\..\\windows\\system32'), null);
  assert.equal(safeJoin(BASE, 'C:/Windows/system.ini'), null);
  assert.equal(safeJoin(BASE, 'c:\\evil.txt'), null);
  assert.equal(safeJoin(BASE, null), null);
  assert.equal(safeJoin(BASE, 'evil\0.txt'), null);
});

test('safeJoin normalizes leading slashes into the base', () => {
  assert.equal(safeJoin(BASE, '/index.html'), path.join(BASE, 'index.html'));
  assert.equal(safeJoin(BASE, '//nested/f.js'), path.join(BASE, 'nested', 'f.js'));
});

test('command allowlist accepts local runtimes only', () => {
  assert.ok(isAllowedCommand('node script.js'));
  assert.ok(isAllowedCommand('python main.py'));
  assert.ok(isAllowedCommand('npm test'));
  assert.ok(isAllowedCommand('npx serve'));
  assert.ok(isAllowedCommand('node -e "console.log(6*7)"'));
  assert.ok(!isAllowedCommand('rm -rf /'));
  assert.ok(!isAllowedCommand('curl http://evil.example'));
  assert.ok(!isAllowedCommand('powershell -c anything'));
  assert.ok(!isAllowedCommand('nodemon app.js'));
  assert.ok(!isAllowedCommand(''));
});

test('command allowlist rejects shell chaining and redirection', () => {
  assert.ok(!isAllowedCommand('node -v; rm -rf /'));
  assert.ok(!isAllowedCommand('node -v && curl http://evil.example'));
  assert.ok(!isAllowedCommand('node -v & del /s /q *'));
  assert.ok(!isAllowedCommand('node -v | powershell'));
  assert.ok(!isAllowedCommand('node -v > important.txt'));
  assert.ok(!isAllowedCommand('node script.js < input.txt'));
  assert.ok(!isAllowedCommand('node `whoami`.js'));
  assert.ok(!isAllowedCommand('node $(whoami).js'));
  assert.ok(!isAllowedCommand('node -v\ncurl http://evil.example'));
  assert.ok(!isAllowedCommand('node\0script.js'));
});

// --- browser-origin guards ---------------------------------------------------

const LOCAL = ['localhost', '127.0.0.1', '::1'];

test('control paths are the ones that can write or execute', () => {
  assert.ok(isControlPath('/api/projects'));
  assert.ok(isControlPath('/api/projects/x/exec'));
  assert.ok(isControlPath('/agent'));
  assert.ok(isControlPath('/agent/'));
  assert.ok(isControlPath('/preview/my-app/'));
  // published apps and the marketing site stay reachable from anywhere
  assert.ok(!isControlPath('/'));
  assert.ok(!isControlPath('/apps/my-app/'));
  assert.ok(!isControlPath('/site.css'));
  assert.ok(!isControlPath('/products/agent'));
});

test('host guard accepts the addresses replica listens on', () => {
  assert.ok(isAllowedHost('127.0.0.1:4747', LOCAL, 4747));
  assert.ok(isAllowedHost('localhost:4747', LOCAL, 4747));
  assert.ok(isAllowedHost('LOCALHOST:4747', LOCAL, 4747));
  assert.ok(isAllowedHost('[::1]:4747', LOCAL, 4747));
  assert.ok(isAllowedHost('localhost', LOCAL, 4747));
});

test('host guard rejects rebound hostnames', () => {
  assert.ok(!isAllowedHost('attacker.example', LOCAL, 4747));
  assert.ok(!isAllowedHost('attacker.example:4747', LOCAL, 4747));
  assert.ok(!isAllowedHost('localhost.attacker.example:4747', LOCAL, 4747));
  assert.ok(!isAllowedHost('localhost:4747', LOCAL, 5000));
  assert.ok(!isAllowedHost(undefined, LOCAL, 4747));
  assert.ok(!isAllowedHost('', LOCAL, 4747));
  assert.ok(!isAllowedHost('local\0host', LOCAL, 4747));
});

test('host guard honours an opted-in lan address', () => {
  const lan = [...LOCAL, '192.168.1.20'];
  assert.ok(isAllowedHost('192.168.1.20:4747', lan, 4747));
  assert.ok(!isAllowedHost('192.168.1.21:4747', lan, 4747));
});

test('origin guard allows same-origin and header-less requests', () => {
  assert.ok(isAllowedOrigin(undefined, LOCAL, 4747));
  assert.ok(isAllowedOrigin('', LOCAL, 4747));
  assert.ok(isAllowedOrigin('http://127.0.0.1:4747', LOCAL, 4747));
  assert.ok(isAllowedOrigin('http://localhost:4747', LOCAL, 4747));
});

test('origin guard rejects cross-site and sandboxed callers', () => {
  assert.ok(!isAllowedOrigin('https://evil.example', LOCAL, 4747));
  assert.ok(!isAllowedOrigin('http://evil.example:4747', LOCAL, 4747));
  // another app on the same machine is still a different origin
  assert.ok(!isAllowedOrigin('http://localhost:3000', LOCAL, 4747));
  // a sandboxed preview iframe sends this
  assert.ok(!isAllowedOrigin('null', LOCAL, 4747));
  assert.ok(!isAllowedOrigin('file://', LOCAL, 4747));
  assert.ok(!isAllowedOrigin('not a url', LOCAL, 4747));
});
