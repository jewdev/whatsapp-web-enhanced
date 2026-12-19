// Procedural SVG artwork, seeded so every render is identical: the photos people send in the chats.
import { rng } from './lib.js';

/** A sunset over hills, as a data: URL-free inline SVG string. */
export function sunset(seed = 3, sky = ['#1d2b53', '#7e2553', '#ff7b54', '#ffd56b']) {
  const r = rng(seed);
  const hill = (y, amp, color) => {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 400; x += 40) d += ` Q${x + 20} ${y - amp * (0.4 + r())} ${x + 40} ${y - amp * r() * 0.5}`;
    return `<path d="${d} V300 H0Z" fill="${color}"/>`;
  };
  return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="s${seed}" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${i / (sky.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
    <rect width="400" height="300" fill="url(#s${seed})"/>
    <circle cx="${150 + r() * 100}" cy="170" r="42" fill="#ffe8a3" opacity="0.95"/>
    ${hill(205, 50, '#3b1f4a')}${hill(235, 40, '#24133a')}${hill(268, 30, '#140b24')}
  </svg>`;
}

/** A concert stage with lights. */
export function stage(seed = 9) {
  const r = rng(seed);
  const beams = Array.from({ length: 6 }, (_, i) => {
    const x = 40 + i * 64;
    return `<path d="M${x} 0 L${x - 50 - r() * 30} 300 L${x + 50 + r() * 30} 300Z" fill="${['#2dd4bf', '#818cf8', '#f472b6'][i % 3]}" opacity="0.16"/>`;
  }).join('');
  const crowd = Array.from({ length: 26 }, (_, i) => `<circle cx="${i * 16 + r() * 6}" cy="${262 + r() * 14}" r="${10 + r() * 5}" fill="#0b0b14"/>`).join('');
  return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <rect width="400" height="300" fill="#120f24"/>${beams}
    <rect x="90" y="170" width="220" height="16" rx="3" fill="#2b2547"/>
    <circle cx="200" cy="140" r="16" fill="#f5d0fe"/><rect x="188" y="156" width="24" height="16" rx="6" fill="#f5d0fe"/>
    ${crowd}
  </svg>`;
}

/** Avatar colors for the fictional people. */
export const AVATAR = ['#0e7490', '#7c3aed', '#be185d', '#15803d', '#b45309', '#1d4ed8', '#4d7c0f', '#9d174d'];
