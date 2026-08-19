'use strict';

/**
 * The frontend modules that hold real logic and touch neither the DOM nor the
 * network: the markdown subset the agent narrates in, the formatting helpers,
 * and the syntax highlighter. They are plain ES modules, so Node imports them
 * directly and no browser or build step is involved.
 *
 * mdToHtml and highlight both write strings straight into innerHTML, which is
 * why escaping gets its own tests here.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const load = (m) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', m)).href);

let esc, fmtBytes, mdToHtml, timeAgo, highlight;

test.before(async () => {
  ({ esc, fmtBytes, mdToHtml, timeAgo } = await load('format.js'));
  ({ highlight } = await load('highlight.js'));
});

// --- escaping ----------------------------------------------------------------

test('esc neutralises every character that could break out of markup', () => {
  assert.equal(esc('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(esc(`a & b "q" 'p'`), 'a &amp; b &quot;q&quot; &#39;p&#39;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
});

// --- byte and time formatting ------------------------------------------------

test('fmtBytes switches to KB past a kilobyte', () => {
  assert.equal(fmtBytes(0), '0 B');
  assert.equal(fmtBytes(1023), '1023 B');
  assert.equal(fmtBytes(1024), '1.0 KB');
  assert.equal(fmtBytes(9598), '9.4 KB');
  assert.equal(fmtBytes(null), '');
  assert.equal(fmtBytes(undefined), '');
});

test('timeAgo reads in the units a person would use', () => {
  const now = Date.now();
  assert.equal(timeAgo(0), 'just now');
  assert.equal(timeAgo(null), 'just now');
  assert.equal(timeAgo(now), 'just now');
  assert.equal(timeAgo(now - 30 * 1000), 'just now');
  assert.equal(timeAgo(now - 5 * 60 * 1000), '5m ago');
  assert.equal(timeAgo(now - 3 * 3600 * 1000), '3h ago');
  assert.equal(timeAgo(now - 2 * 86400 * 1000), '2d ago');
});

// --- the markdown subset -----------------------------------------------------

test('mdToHtml renders paragraphs, headings, and both kinds of list', () => {
  assert.equal(mdToHtml('hello there'), '<p>hello there</p>');
  assert.equal(mdToHtml('## Plan'), '<h4>Plan</h4>');
  assert.equal(mdToHtml('- one\n- two'), '<ul><li>one</li><li>two</li></ul>');
  assert.equal(mdToHtml('1. one\n2. two'), '<ol><li>one</li><li>two</li></ol>');
});

test('mdToHtml switches list type rather than nesting one inside the other', () => {
  assert.equal(mdToHtml('- a\n1. b'), '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('mdToHtml joins wrapped lines into one paragraph', () => {
  assert.equal(mdToHtml('one\ntwo\n\nthree'), '<p>one two</p><p>three</p>');
});

test('mdToHtml renders inline emphasis and code', () => {
  assert.equal(mdToHtml('a `x = 1` b'), '<p>a <code>x = 1</code> b</p>');
  assert.equal(mdToHtml('**bold** and *italic*'), '<p><strong>bold</strong> and <em>italic</em></p>');
  // a lone asterisk mid-word is multiplication, not emphasis
  assert.equal(mdToHtml('6 * 7 = 42'), '<p>6 * 7 = 42</p>');
});

test('mdToHtml keeps fenced code verbatim', () => {
  assert.equal(mdToHtml('```\nconst a = 1;\n```'), '<pre>const a = 1;</pre>');
  // markdown inside a fence is not markdown
  assert.equal(mdToHtml('```\n- not a list\n**not bold**\n```'), '<pre>- not a list\n**not bold**</pre>');
});

test('mdToHtml closes an unterminated fence instead of dropping it', () => {
  assert.equal(mdToHtml('```\nhalf a block'), '<pre>half a block</pre>');
});

test('mdToHtml escapes the model output before rendering it', () => {
  assert.equal(mdToHtml('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(mdToHtml('```\n<script>alert(1)</script>\n```'), '<pre>&lt;script&gt;alert(1)&lt;/script&gt;</pre>');
  assert.equal(mdToHtml('**<b>x</b>**'), '<p><strong>&lt;b&gt;x&lt;/b&gt;</strong></p>');
});

// --- syntax highlighting -----------------------------------------------------

test('highlight tags the pieces of a javascript line', () => {
  const out = highlight('const greeting = "hi"; // note', 'js');
  assert.match(out, /<span class="tk-kw">const<\/span>/);
  assert.match(out, /<span class="tk-str">"hi"<\/span>/);
  assert.match(out, /<span class="tk-com">\/\/ note<\/span>/);
});

test('highlight handles css and html', () => {
  assert.match(highlight('h1 { color: teal; }', 'css'), /tk-attr">color/);
  assert.match(highlight('<div class="a">x</div>', 'html'), /tk-tag">div/);
});

test('highlight escapes markup it does not tokenise', () => {
  const out = highlight('<script>alert(1)</script>', 'txt');
  assert.equal(out.includes('<script>'), false);
  assert.match(out, /&lt;script&gt;/);
});

test('highlight escapes the contents of the tokens it does recognise', () => {
  const out = highlight('const x = "<img onerror=alert(1)>";', 'js');
  assert.equal(out.includes('<img'), false);
  assert.match(out, /&lt;img/);
});

test('highlight leaves an unknown language readable rather than styled', () => {
  const out = highlight('SELECT * FROM t', 'sql');
  assert.equal(out.includes('<span'), false);
  assert.equal(out, 'SELECT * FROM t');
});

test('highlight gives up on a file too large to tokenise, without losing it', () => {
  const huge = 'const a = 1;\n'.repeat(20000);
  const out = highlight(huge, 'js');
  assert.equal(out.includes('<span'), false, 'no tokenising past the size cap');
  assert.ok(out.length >= huge.length, 'the text still comes back');
});
