/* Pure formatting and text helpers: escaping, byte and time formatting, and
   the small markdown subset the agent narrates in. No DOM and no state,
   which is what lets the Node test suite import this file directly. */

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtBytes(n) {
  if (n == null) return '';
  return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
}

// minimal markdown for agent narration: paragraphs, headings, lists,
// fenced code, `code`, **bold**, *italic*. Input is escaped first.
function mdInline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}
export function mdToHtml(src) {
  const out = [];
  let code = null, list = null, para = [];
  const endPara = () => { if (para.length) { out.push(`<p>${mdInline(para.join(' '))}</p>`); para = []; } };
  const endList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of esc(src).split('\n')) {
    if (/^\s*```/.test(line)) {
      if (code !== null) { out.push(`<pre>${code.join('\n')}</pre>`); code = null; }
      else { endPara(); endList(); code = []; }
      continue;
    }
    if (code !== null) { code.push(line); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    const li = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)/);
    if (h) { endPara(); endList(); out.push(`<h4>${mdInline(h[2])}</h4>`); }
    else if (li) {
      endPara();
      const want = /^\s*\d/.test(line) ? 'ol' : 'ul';
      if (list !== want) { endList(); out.push(`<${want}>`); list = want; }
      out.push(`<li>${mdInline(li[1])}</li>`);
    } else if (!line.trim()) { endPara(); endList(); }
    else { endList(); para.push(line.trim()); }
  }
  if (code !== null) out.push(`<pre>${code.join('\n')}</pre>`);
  endPara();
  endList();
  return out.join('');
}
export function timeAgo(ts) {
  if (!ts) return 'just now';
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}
