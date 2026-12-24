// Tycoon portraits, drawn as small SVG busts from a few features. Our own drawings.

import type { Tycoon } from './rivals';

export function portraitSvg(t: Tycoon, size = 72): string {
  const { hair, beard, hat, coat } = t.look;
  const skin = '#e8c3a0';
  const shade = '#cfa582';
  const parts: string[] = [];
  parts.push(`<rect width="60" height="72" rx="6" fill="${t.color}" opacity="0.25"/>`);
  // shoulders and coat, white collar and dark tie
  parts.push(`<path d="M6 72 Q8 52 30 50 Q52 52 54 72 Z" fill="${coat}"/>`);
  parts.push(`<path d="M24 51 L30 60 L36 51 Z" fill="#f2efe6"/>`);
  parts.push(`<path d="M28 54 L30 62 L32 54 Z" fill="#1a1a1e"/>`);
  // neck and head
  parts.push(`<rect x="25" y="40" width="10" height="11" fill="${shade}"/>`);
  parts.push(`<ellipse cx="30" cy="31" rx="12" ry="14" fill="${skin}"/>`);
  // hair at the sides (and on top if bare-headed)
  parts.push(`<path d="M18 30 Q17 18 30 16 Q43 18 42 30 Q40 22 30 21 Q20 22 18 30 Z" fill="${hair}"/>`);
  // eyes, brows, nose, mouth
  parts.push(`<circle cx="25" cy="30" r="1.3" fill="#2a2420"/><circle cx="35" cy="30" r="1.3" fill="#2a2420"/>`);
  parts.push(`<path d="M22 27 L28 26.5 M32 26.5 L38 27" stroke="${hair === '#e8e4dc' ? '#b8b0a4' : hair}" stroke-width="1.2"/>`);
  parts.push(`<path d="M30 31 L29 36 L31 36" stroke="${shade}" stroke-width="1" fill="none"/>`);
  parts.push(`<path d="M27 39 Q30 40 33 39" stroke="#9a6a5a" stroke-width="1" fill="none"/>`);
  if (beard === 'mutton') {
    parts.push(`<path d="M18 30 Q17 42 24 44 L25 36 Q21 35 20 30 Z" fill="${hair}"/>`);
    parts.push(`<path d="M42 30 Q43 42 36 44 L35 36 Q39 35 40 30 Z" fill="${hair}"/>`);
  } else if (beard === 'full') {
    parts.push(`<path d="M18 31 Q18 50 30 51 Q42 50 42 31 Q40 38 34 37 Q30 41 26 37 Q20 38 18 31 Z" fill="${hair}"/>`);
  } else if (beard === 'chin') {
    parts.push(`<path d="M24 41 Q30 50 36 41 Q33 43 30 43 Q27 43 24 41 Z" fill="${hair}"/>`);
  }
  if (hat === 'top') {
    parts.push(`<rect x="13" y="17" width="34" height="3" rx="1" fill="#141418"/>`);
    parts.push(`<rect x="19" y="2" width="22" height="16" rx="1" fill="#1c1c22"/>`);
    parts.push(`<rect x="19" y="14" width="22" height="2.5" fill="#3a3a44"/>`);
  }
  return `<svg class="portrait" viewBox="0 0 60 72" width="${size}" height="${Math.round((size * 72) / 60)}" role="img" aria-label="Portrait of ${t.name}">${parts.join('')}</svg>`;
}
