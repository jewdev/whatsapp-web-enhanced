import { SCENES } from '../timeline.js';
import { h, clamp, ease, prog, kf, lerp, vis, style } from '../lib.js';
import { caption, browserWindow } from '../kit.js';
import { waApp, bubble } from '../wa.js';

export function problem() {
  const [, end] = SCENES.problem;
  const root = h('div');
  const win = browserWindow({ w: 1500, h: 900 });
  style(win.el, { left: '210px', top: '90px' });
  const app = waApp();
  win.view.append(app.el);
  app.msgs.append(bubble('Are you coming tonight?', { time: '14:12' }).el, bubble('Yes! What time?', { me: true, time: '14:13' }).el, bubble('8, at the place near the river', { time: '14:14' }).el);
  const dim = h('div', { class: 'abs', style: { inset: '0', background: 'radial-gradient(ellipse 70% 60% at 50% 50%, rgb(5 6 11 / 0.84), rgb(5 6 11 / 0.55))' } });
  const head = h('h1', { class: 'abs', style: { left: '0', right: '0', top: '380px', margin: '0', textAlign: 'center', font: '680 76px/1.05 var(--display)', letterSpacing: '-0.035em' } });
  const words = 'WhatsApp Web forgets things.'.split(' ').map((w, i) => h('span', { style: { display: 'inline-block', whiteSpace: 'pre' } }, (i ? ' ' : '') + w));
  head.append(...words);
  const gaps = ['Deleted messages vanish', 'Edits erase the original', 'View once won’t open here', 'Anyone can read over your shoulder'];
  const X = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#ff8a7a" stroke-width="2.4" stroke-linecap="round"><path d="M17 7 7 17M7 7l10 10"/></svg>';
  const row = h('div', { class: 'abs', style: { left: '0', right: '0', top: '520px', display: 'flex', justifyContent: 'center', gap: '14px' } }, ...gaps.map((g) => h('span', { class: 'chip', html: `${X}${g}` })));
  root.append(win.el, dim, head, row);

  return {
    root,
    update(t) {
      const push = kf(t, [[0, 1.0], [end, 1.06, ease.linear]]);
      const blur = prog(t, 0.9, 1.8) * 7;
      style(win.el, { transform: `scale(${push})`, filter: blur ? `blur(${blur}px) saturate(${1 - prog(t, 0.9, 1.8) * 0.35})` : 'none' });
      vis(dim, prog(t, 0.9, 1.8));
      words.forEach((w, i) => {
        const p = prog(t, 1.05 + i * 0.08, 1.8 + i * 0.08, ease.outQuart);
        style(w, { opacity: String(p), transform: `translateY(${(1 - p) * 30}px)`, filter: `blur(${(1 - p) * 10}px)` });
      });
      [...row.children].forEach((c, i) => {
        const p = prog(t, 2.5 + i * 0.32, 3.0 + i * 0.32, ease.outBack);
        style(c, { opacity: String(clamp(p)), transform: `translateY(${(1 - p) * 18}px) scale(${lerp(0.9, 1, p)})` });
      });
    },
  };
}

export function hero() {
  const [start, end] = SCENES.hero;
  const root = h('div');
  const glow = h('div', { class: 'abs', style: { left: '660px', top: '90px', width: '600px', height: '600px', borderRadius: '50%', background: 'conic-gradient(from 210deg, #2dd4bf, #14b8a6, #0e74a6, #6366f1, #22d3ee, #2dd4bf)', filter: 'blur(120px)' } });
  const ripple = h('div', { class: 'abs', style: { left: '960px', top: '390px', width: '0', height: '0' } }, h('i', { style: { position: 'absolute', left: '-130px', top: '-130px', width: '260px', height: '260px', borderRadius: '30%', border: '2px solid rgb(255 255 255 / 0.5)' } }));
  const logoBox = h('div', { class: 'abs', style: { left: '845px', top: '275px', width: '230px', height: '230px', borderRadius: '54px', overflow: 'hidden', boxShadow: '0 40px 90px -20px rgb(20 140 150 / 0.55), 0 0 0 1px rgb(255 255 255 / 0.12)' } });
  const logo = h('img', { src: '/repo/docs/icon.svg', width: '230', height: '230', style: { display: 'block' } });
  const sheen = h('div', { class: 'abs', style: { top: '-50%', left: '-60%', width: '50%', height: '200%', background: 'linear-gradient(90deg, transparent, rgb(255 255 255 / 0.55), transparent)', transform: 'rotate(20deg)' } });
  logoBox.append(logo, sheen);
  const title = caption({ title: 'Meet *WhatsApp *Web *Enhanced.', x: 0, y: 560, width: 1920, size: 96 });
  title.el.style.textAlign = 'center';
  const tag = h('p', { class: 'abs', style: { left: '0', right: '0', top: '712px', margin: '0', textAlign: 'center', font: '500 40px/1.2 var(--display)', color: 'var(--ink-2)', letterSpacing: '-0.015em' } }, 'Keep what others delete. See more of every message.');
  root.append(glow, ripple, logoBox, title.el, tag);

  return {
    root,
    update(t) {
      const lt = t - start;
      const s = ease.spring(clamp((lt - 0.15) / 1.1));
      style(logoBox, { opacity: String(clamp((lt - 0.1) / 0.3)), transform: `translateY(${(1 - s) * 40}px) scale(${lerp(0.55, 1, s)}) rotate(${(1 - s) * -10}deg)` });
      const breathe = 1 + 0.04 * Math.sin(lt * 1.6);
      style(glow, { opacity: String(clamp((lt - 0.2) / 0.8) * (0.45 + 0.25 * Math.exp(-Math.max(0, lt - 0.5) * 2))), transform: `scale(${breathe}) rotate(${lt * 8}deg)` });
      const r = prog(t, 6.0, 7.1, ease.out);
      style(ripple.firstChild, { opacity: String(t < 6.0 ? 0 : (1 - r) * 0.7), transform: `scale(${1 + r * 1.6})` });
      sheen.style.transform = `translateX(${kf(t, [[6.1, 0], [7.0, 520, ease.inOut]])}px) rotate(20deg)`;
      title.update(t, start + 0.95);
      const tp = prog(t, start + 2.4, start + 3.2, ease.outQuart);
      style(tag, { opacity: String(tp), transform: `translateY(${(1 - tp) * 24}px)`, filter: `blur(${(1 - tp) * 8}px)` });
      root.style.translate = `0 ${-prog(t, end - 1.2, end + 0.3, ease.in) * 30}px`;
    },
  };
}
