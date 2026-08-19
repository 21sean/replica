/* The integrations view. */

import { $, el } from './dom.js';
import { toast } from './ui.js';

// ─────────────────────────────────────────────── integrations
export const INTEG_TILES = [
  ['#F5F9FC', '<path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7 3.6 3.6 0 0 1 .1-2.7s.9-.3 2.8 1a9.5 9.5 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1a3.6 3.6 0 0 1 .1 2.7 3.9 3.9 0 0 1 1 2.7c0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" fill="currentColor"/>'],
  ['#E8453C', '<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor"/><path d="M8.5 8.5h7v7h-7z" fill="#fff" opacity=".9"/>'],
  ['#E01E5A', '<rect x="10.5" y="3" width="3" height="8" rx="1.5" fill="#36C5F0"/><rect x="13" y="10.5" width="8" height="3" rx="1.5" fill="#2EB67D"/><rect x="10.5" y="13" width="3" height="8" rx="1.5" fill="#E01E5A"/><rect x="3" y="10.5" width="8" height="3" rx="1.5" fill="#ECB22E"/>'],
  ['#4285F4', '<path d="m9 4 6 10.5-3 5.5L6 9.5z" fill="#FBBC05"/><path d="M9 4h6l6 10.5h-6z" fill="#4285F4"/><path d="m6 20 3-5.5h12L18 20z" fill="#34A853"/>'],
  ['#34A853', '<rect x="5" y="3" width="14" height="18" rx="2" fill="currentColor"/><path d="M8 9h8v8H8zM8 11.6h8M8 14.2h8M11 9v8" stroke="#fff" stroke-width="1.1" fill="none"/>'],
  ['#611F69', '<rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor"/><circle cx="9" cy="9" r="2" fill="#E01E5A"/><circle cx="15" cy="9" r="2" fill="#36C5F0"/><circle cx="9" cy="15" r="2" fill="#ECB22E"/><circle cx="15" cy="15" r="2" fill="#2EB67D"/>'],
  ['#FF7A59', '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'],
  ['#4285F4', '<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor"/><text x="12" y="15.5" font-size="8.5" font-weight="700" text-anchor="middle" fill="#fff" font-family="Arial">31</text>'],
  ['#F22F46', '<circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="9.5" cy="9.5" r="1.6" fill="#fff"/><circle cx="14.5" cy="9.5" r="1.6" fill="#fff"/><circle cx="9.5" cy="14.5" r="1.6" fill="#fff"/><circle cx="14.5" cy="14.5" r="1.6" fill="#fff"/>'],
  ['#635BFF', '<rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor"/><text x="12" y="16.5" font-size="12" font-weight="700" text-anchor="middle" fill="#fff" font-family="Arial">S</text>'],
  ['#0061FF', '<path d="m7 4 5 3.2L7 10.4 2 7.2zM17 4l5 3.2-5 3.2-5-3.2zM7 10.4l5 3.2-5 3.2-5-3.2zM17 10.4l5 3.2-5 3.2-5-3.2zM12 17.5l5 3.2H7z" fill="currentColor" transform="scale(.92) translate(1 0)"/>'],
  ['#5BA7F7', '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="currentColor"/><path d="M18 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="currentColor" opacity=".7"/>'],
];
export function wireIntegrations() {
  const wrap = $('#integIcons');
  for (const [color, glyph] of INTEG_TILES) {
    wrap.appendChild(el(`<div class="integ-tile" style="color:${color}"><svg viewBox="0 0 24 24">${glyph}</svg></div>`));
  }
  $('#integNotify').onclick = () =>
    toast('Request received', 'Integrations are on the roadmap. Everything else already runs locally.', 'ok');
}
