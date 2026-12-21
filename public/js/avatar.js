import { esc } from './format.js';

// Avatar ilustrativo gerado por SVG a partir das cores do barbeiro (sem fotos nem pedidos externos).
const colour = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : fallback);

export function avatarSVG(b) {
  const skin = colour(b.skin, '#8d5524'), hair = colour(b.hair, '#1b1b1b'), shirt = colour(b.shirt, '#1a2542');
  return `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect width="200" height="200" fill="transparent"/>
    <circle cx="100" cy="72" r="38" fill="${skin}"/>
    <path d="M62 66 Q62 26 100 26 Q138 26 138 66 L138 58 Q138 40 100 40 Q62 40 62 58 Z" fill="${hair}"/>
    <path d="M60 60 Q100 40 140 60 L140 52 Q100 30 60 52 Z" fill="${hair}"/>
    <rect x="40" y="112" width="120" height="88" rx="34" fill="${shirt}"/>
    <rect x="86" y="106" width="28" height="24" rx="8" fill="${skin}"/>
    <rect x="60" y="112" width="80" height="14" rx="7" fill="#0d1428"/>
    <path d="M96 120 L104 120 L100 132 Z" fill="${skin}"/>
  </svg>`;
}

export function svcSVG(s) {
  return `<svg viewBox="0 0 62 62" aria-hidden="true"><rect width="62" height="62" fill="#22305c"/><text x="31" y="41" text-anchor="middle" font-size="26">${esc(s.icon || '💈')}</text></svg>`;
}
