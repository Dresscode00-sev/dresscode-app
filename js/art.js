// رسومات الفساتين المؤقتة لحد ما الصور الحقيقية تترفع من البرنامج.
// متجّهة (SVG)، فالزوم عليها بيفضل حاد مهما كبّرتي.
let uid = 0;

const SHAPES = {
  ball:    'M170 70 Q200 58 230 70 L236 150 Q222 168 218 180 L344 478 Q200 502 56 478 L182 180 Q178 168 164 150 Z',
  royal:   'M168 72 Q200 56 232 72 L238 146 Q224 164 220 176 L372 480 Q200 510 28 480 L180 176 Q176 164 162 146 Z',
  a:       'M172 72 Q200 62 228 72 L232 156 Q222 170 220 182 L300 478 Q200 494 100 478 L180 182 Q178 170 168 156 Z',
  mermaid: 'M174 72 Q200 62 226 72 L230 160 Q226 230 222 300 Q260 400 312 478 Q200 496 88 478 Q140 400 178 300 Q174 230 170 160 Z',
  column:  'M176 72 Q200 64 224 72 L228 160 Q230 300 238 478 Q200 488 162 478 Q170 300 172 160 Z'
};

export function dressSVG(art = {}, { label = '', fit = 'slice' } = {}) {
  const id = 'd' + (++uid);
  const tint = art.tint || '#F6DDE3';
  const line = art.line || '#C2416B';
  const shape = SHAPES[art.shape] || SHAPES.ball;
  const aria = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid ${fit}" ${aria}>
  <defs>
    <pattern id="${id}l" width="18" height="18" patternUnits="userSpaceOnUse">
      <rect width="18" height="18" fill="#FFFDFB"/>
      <circle cx="9" cy="9" r="3.6" fill="none" stroke="${line}" stroke-opacity=".28" stroke-width=".6"/>
      <circle cx="9" cy="9" r="1.1" fill="${line}" fill-opacity=".3"/>
      <path d="M9 0 Q13 4.5 9 9 Q5 4.5 9 0 M9 18 Q13 13.5 9 9 Q5 13.5 9 18" fill="none" stroke="${line}" stroke-opacity=".18" stroke-width=".4"/>
      <circle cx="0" cy="0" r="2.2" fill="none" stroke="${line}" stroke-opacity=".2" stroke-width=".4"/>
      <circle cx="18" cy="18" r="2.2" fill="none" stroke="${line}" stroke-opacity=".2" stroke-width=".4"/>
    </pattern>
    <pattern id="${id}p" width="9" height="9" patternUnits="userSpaceOnUse">
      <rect width="9" height="9" fill="#FFFDFB"/>
      <circle cx="4.5" cy="4.5" r="1.4" fill="#F4E6C8" stroke="#C9A35C" stroke-width=".35"/>
      <circle cx="4" cy="4" r=".4" fill="#fff"/>
    </pattern>
    <radialGradient id="${id}g" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="400" height="500" fill="${tint}"/>
  <circle cx="200" cy="200" r="260" fill="url(#${id}g)"/>
  <ellipse cx="200" cy="486" rx="180" ry="12" fill="${line}" fill-opacity=".12"/>
  <path d="${shape}" fill="url(#${id}l)" stroke="${line}" stroke-width="1.3"/>
  <path d="M170 72 Q200 60 230 72 L236 150 Q200 168 164 150 Z" fill="url(#${id}p)" stroke="${line}" stroke-width="1"/>
  <path d="M170 72 L160 34 M230 72 L240 34" stroke="${line}" stroke-width="1.3" fill="none"/>
  <path d="M164 150 Q200 172 236 150" stroke="#D9B26A" stroke-width="3.2" fill="none" stroke-linecap="round"/>
  <path d="M140 330 Q200 350 260 330 M110 410 Q200 438 290 410" stroke="${line}" stroke-opacity=".22" stroke-width="1" fill="none"/>
</svg>`;
}

export function photoHTML(photo, { alt = '', sizes = '(max-width: 700px) 92vw, 320px', eager = false } = {}) {
  const src = photo.src || photo.full;
  const srcset = photo.srcset ? ` srcset="${photo.srcset}" sizes="${sizes}"` : '';
  const w = photo.w ? ` width="${photo.w}" height="${photo.h}"` : '';
  return `<img src="${src}"${srcset}${w} alt="${alt}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
}
