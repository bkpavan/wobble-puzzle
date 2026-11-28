// Silly finish surprises drawn on top of the finished picture (all SVG/CSS, no images).
import { createWobble } from './mascot.js';
import { sfx } from './sound.js';

const D = '#2B2D42';
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const CONFETTI_COLORS = ['#FF5C7A', '#FFD23F', '#4AA3FF', '#4CC38A', '#9B7BFF', '#FF8A4C', '#2EC4C4'];

/**
 * Confetti burst on a canvas inside `layerEl`. Resolves when the particles are gone.
 * @param {HTMLElement} layerEl positioned container
 * @param {{x?: number, y?: number, count?: number, power?: number, spread?: number}} [o] x/y in layer px (default: top-center)
 */
export function confettiBurst(layerEl, { x, y, count = 90, power = 1, spread = Math.PI * 2 } = {}) {
  const rect = layerEl.getBoundingClientRect();
  const W = Math.max(1, rect.width), H = Math.max(1, rect.height);
  const cv = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  cv.className = 'fn-confetti';
  layerEl.append(cv);
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const cx = x ?? W / 2, cy = y ?? H * 0.35;
  const n = reduced() ? Math.round(count / 3) : count;
  const ps = [];
  for (let i = 0; i < n; i++) {
    const a = (spread >= Math.PI * 2 ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * spread);
    const v = (3 + Math.random() * 9) * power;
    ps.push({
      x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * power, w: 5 + Math.random() * 7, h: 4 + Math.random() * 6,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: pick(CONFETTI_COLORS), shape: Math.random() < 0.3 ? 'c' : 'r', life: 0,
      max: 110 + Math.random() * 60,
    });
  }
  return new Promise((resolve) => {
    let raf = 0, dead = false;
    const step = () => {
      if (dead) return;
      g.clearRect(0, 0, W, H);
      let alive = 0;
      for (const p of ps) {
        p.life++;
        if (p.life > p.max) continue;
        alive++;
        p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.28; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.globalAlpha = Math.min(1, (p.max - p.life) / 30);
        g.fillStyle = p.c;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r);
        if (p.shape === 'c') { g.beginPath(); g.arc(0, 0, p.w / 2.2, 0, 7); g.fill(); } else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
        g.restore();
      }
      if (alive) raf = requestAnimationFrame(step); else { cv.remove(); resolve(); }
    };
    raf = requestAnimationFrame(step);
    // safety: if the layer disappears or rAF is throttled, still resolve
    setTimeout(() => { dead = true; cancelAnimationFrame(raf); cv.remove(); resolve(); }, 3800);
  });
}

/** Map a normalized source point/radius through imageRect.crop to layer px. null if cropped out. */
export function mapFace(face, imageRect, layerRect) {
  const c = imageRect.crop || { sx: 0, sy: 0, sw: 1, sh: 1 };
  const nx = (face.x - c.sx) / c.sw, ny = (face.y - c.sy) / c.sh;
  if (nx < 0.04 || nx > 0.96 || ny < 0.04 || ny > 0.96) return null;
  const rpx = ((face.r || 0.05) / c.sw) * imageRect.width;
  return { x: imageRect.left - layerRect.left + nx * imageRect.width, y: imageRect.top - layerRect.top + ny * imageRect.height, r: rpx };
}

function place(layer, html, cls, x, y, w, h, vars = {}) {
  const d = document.createElement('div');
  d.className = 'sp-item sp-persist ' + cls;
  d.style.cssText = `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;`;
  for (const [k, v] of Object.entries(vars)) d.style.setProperty(k, v);
  d.innerHTML = html;
  layer.append(d);
  return d;
}

const eyesSvg = `<svg viewBox="0 0 100 50"><g stroke="${D}" stroke-width="4"><circle cx="27" cy="25" r="22" fill="#fff"/><circle cx="73" cy="25" r="22" fill="#fff"/></g>
  <g class="sp-pupil"><circle cx="29" cy="28" r="9" fill="${D}"/><circle cx="26" cy="24" r="3" fill="#fff"/></g>
  <g class="sp-pupil sp-pupil-b"><circle cx="70" cy="27" r="9" fill="${D}"/><circle cx="67" cy="23" r="3" fill="#fff"/></g></svg>`;
const stacheSvg = `<svg viewBox="0 0 120 50"><path d="M60 14 C50 4 34 2 20 8 C8 13 2 24 4 36 C16 28 24 32 32 38 C44 46 54 38 60 28 C66 38 76 46 88 38 C96 32 104 28 116 36 C118 24 112 13 100 8 C86 2 70 4 60 14 Z" fill="#4a2f23" stroke="${D}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M20 14 C30 12 40 14 50 20 M100 14 C90 12 80 14 70 20" fill="none" stroke="#7a5342" stroke-width="3" stroke-linecap="round" opacity=".7"/></svg>`;
const hatSvg = (c1, c2) => `<svg viewBox="0 0 80 100"><path d="M40 6 L72 90 Q40 100 8 90 Z" fill="${c1}" stroke="${D}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M26 46 L54 40 M18 68 L62 62 M33 26 L47 24" stroke="${c2}" stroke-width="7" stroke-linecap="round"/><ellipse cx="40" cy="91" rx="33" ry="7" fill="${c2}" stroke="${D}" stroke-width="3.5"/>
  <g fill="${c2}" stroke="${D}" stroke-width="3"><circle cx="40" cy="8" r="9"/></g><circle cx="35" cy="5" r="2.5" fill="#fff" opacity=".7"/></svg>`;
const propHatSvg = `<svg viewBox="0 0 100 70" overflow="visible"><path d="M12 56 Q14 14 50 14 Q86 14 88 56 Z" fill="#4AA3FF" stroke="${D}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M50 14 L50 56 M31 20 Q27 38 24 56 M69 20 Q73 38 76 56" fill="none" stroke="#FF5C7A" stroke-width="5" stroke-linecap="round"/><path d="M12 56 H88" stroke="${D}" stroke-width="5" stroke-linecap="round"/>
  <rect x="47" y="2" width="6" height="14" fill="${D}"/><g class="sp-prop-x"><path d="M10 4 Q30 -6 50 4 Q30 10 10 4 Z M90 4 Q70 -6 50 4 Q70 10 90 4 Z" fill="#FFD23F" stroke="${D}" stroke-width="3" stroke-linejoin="round"/></g></svg>`;

const EFFECTS = {
  eyes(layer, faces, ir) {
    sfx('boing');
    faces.forEach((f, i) => {
      const w = f.r * 2.5, h = w / 2;
      const d = place(layer, eyesSvg, 'sp-eyes', f.x, f.y - f.r * 0.12, w, h);
      d.style.animationDelay = i * 0.18 + 's';
      if (i > 0) setTimeout(() => sfx('boing'), i * 180);
    });
    return 2700;
  },
  mustache(layer, faces) {
    sfx('whoosh');
    faces.forEach((f, i) => {
      const w = f.r * 1.9, h = w * 0.42;
      place(layer, stacheSvg, 'sp-stache', f.x, f.y + f.r * 0.5, w, h, { '--delay': i * 0.2 + 's', '--from': (i % 2 ? '-' : '') + '260%' });
    });
    setTimeout(() => sfx('pop'), 700);
    return 2700;
  },
  hat(layer, faces) {
    sfx('whoosh');
    const cols = [['#FF5C7A', '#FFD23F'], ['#4AA3FF', '#FFD23F'], ['#9B7BFF', '#4CC38A']];
    faces.forEach((f, i) => {
      const w = f.r * 1.4, h = w * 1.25;
      place(layer, hatSvg(...cols[i % 3]), 'sp-hat', f.x + f.r * 0.12, f.y - f.r * 0.95 - h * 0.35, w, h, { '--delay': i * 0.22 + 's' });
      setTimeout(() => sfx('pop'), 650 + i * 220);
    });
    return 2700;
  },
  dance(layer, faces, ir, o) {
    sfx('boing');
    const t = o.targetEl || layer.parentElement;
    if (t) {
      const lr = t.getBoundingClientRect();
      t.style.transformOrigin = `${((ir.left + ir.width / 2 - lr.left) / lr.width) * 100}% ${((ir.top + ir.height / 2 - lr.top) / lr.height) * 100}%`;
      t.classList.remove('sp-wiggle'); void t.offsetWidth; t.classList.add('sp-wiggle');
      setTimeout(() => t.classList.remove('sp-wiggle'), 2700);
    }
    [300, 900, 1500].forEach((d) => setTimeout(() => sfx('giggle'), d));
    return 2700;
  },
  achoo(layer, faces, ir, o, lr) {
    const t = o.targetEl || layer.parentElement;
    const cx = ir.left - lr.left + ir.width / 2, cy = ir.top - lr.top + ir.height / 2;
    if (t) {
      const r = t.getBoundingClientRect();
      t.style.transformOrigin = `${((ir.left + ir.width / 2 - r.left) / r.width) * 100}% ${((ir.top + ir.height * 0.9 - r.top) / r.height) * 100}%`;
      t.classList.remove('sp-achoo'); void t.offsetWidth; t.classList.add('sp-achoo');
      setTimeout(() => t.classList.remove('sp-achoo'), 2500);
    }
    sfx('sneeze');
    setTimeout(() => {
      const w = document.createElement('div');
      w.className = 'sp-word'; w.textContent = 'ACHOO!';
      w.style.left = cx + 'px'; w.style.top = cy + 'px';
      layer.append(w); setTimeout(() => w.remove(), 1600);
      confettiBurst(layer, { x: cx, y: cy, count: 110, power: 1.25 });
    }, 1250);
    return 2700;
  },
  wobble(layer, faces, ir, o, lr) {
    const wob = createWobble({ color: o.color || '#FF8A4C', size: Math.max(70, Math.min(150, ir.width * 0.34)) });
    wob.el.classList.add('sp-wobble', 'sp-persist');
    const w = parseFloat(wob.el.style.getPropertyValue('--wb-size'));
    const corner = Math.random() < 0.5 ? 0.22 : 0.78;
    wob.el.style.left = ir.left - lr.left + ir.width * corner + 'px';
    wob.el.style.top = ir.top - lr.top + ir.height - w * 1.25 + 'px';
    const hat = document.createElement('div');
    hat.style.cssText = `position:absolute;left:${w * 0.2}px;top:${-w * 0.2}px;width:${w * 0.6}px;height:${w * 0.42}px;transform:rotate(-8deg);z-index:2`;
    hat.innerHTML = propHatSvg;
    const wrap = document.createElement('div');
    wrap.append(hat);
    wob.el.append(hat);
    layer.append(wob.el);
    sfx('boing');
    setTimeout(() => { wob.mood('wave'); sfx('giggle'); }, 700);
    setTimeout(() => wob.mood('dance'), 1500);
    return 2700;
  },
};

/**
 * Run a silly surprise on the finished picture.
 * @param {HTMLElement} layerEl positioned overlay container (its box is the coordinate space)
 * @param {{imageRect: {left,top,width,height,crop?:{sx,sy,sw,sh}}, faces?: {x,y,r}[], kind?: 'art'|'photo', effect?: string, targetEl?: HTMLElement, color?: string}} opts
 *   effect forces one of eyes|mustache|hat|dance|achoo|wobble (tests). targetEl = element to wiggle/squash (default: layerEl.parentElement).
 * @returns {Promise<void>} resolves after ~2.7 s; face overlays stay (class .sp-persist) until the caller clears the layer
 */
export async function runSurprise(layerEl, opts = {}) {
  const { imageRect: ir, faces = [], kind = 'photo' } = opts;
  if (!layerEl || !ir) return;
  const lr = layerEl.getBoundingClientRect();
  const mapped = kind === 'art' ? faces.map((f) => mapFace(f, ir, lr)).filter(Boolean) : [];
  let name = opts.effect;
  if (!name) name = mapped.length ? pick(['eyes', 'mustache', 'hat']) : pick(['dance', 'achoo', 'wobble']);
  if (EFFECTS[name] && ['eyes', 'mustache', 'hat'].includes(name) && !mapped.length) name = 'dance';
  const ms = EFFECTS[name](layerEl, mapped, ir, opts, lr);
  await wait(reduced() ? Math.min(ms, 1600) : ms);
}
