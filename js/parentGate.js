// Parent gate: press-and-hold for 3 s (visible fill ring), then a two-digit addition on a keypad.
import { h, icon } from './ui.js';

export const HOLD_MS = 3000;
const R = 54, CIRC = 2 * Math.PI * R;

/** @returns {Promise<boolean>} true when a grown-up passed, false when cancelled */
export function parentGate() {
  return new Promise((resolve) => {
    let raf = 0;
    const finish = (ok) => { cancelAnimationFrame(raf); overlay.remove(); resolve(ok); };
    const card = h('div', { class: 'modal gate' });
    const overlay = h('div', { class: 'overlay', 'data-testid': 'gate' }, card);
    const close = h('button', { class: 'gate-x', type: 'button', 'aria-label': 'Close', 'data-testid': 'gate-close', onClick: () => finish(false) }, icon('x', 26));

    function holdStage() {
      card.replaceChildren(close);
      const ring = h('div', { class: 'ring', html: `<svg viewBox="0 0 120 120" width="180" height="180"><circle cx="60" cy="60" r="${R}" class="ring-bg"/><circle cx="60" cy="60" r="${R}" class="ring-fg" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC}" transform="rotate(-90 60 60)"/></svg>` });
      const fg = ring.querySelector('.ring-fg');
      const btn = h('button', { class: 'ring-btn', type: 'button', 'data-testid': 'gate-hold', 'aria-label': 'Hold for 3 seconds' }, icon('lock', 56));
      ring.append(btn);
      card.append(h('p', { class: 'modal-text', text: 'Grown-ups only' }), ring, h('p', { class: 'modal-sub', text: 'Press and hold the lock for 3 seconds' }));
      let start = 0, pid = null;
      const tick = () => {
        const p = Math.min(1, (performance.now() - start) / HOLD_MS);
        fg.style.strokeDashoffset = String(CIRC * (1 - p));
        if (p >= 1) { start = 0; quizStage(); return; }
        raf = requestAnimationFrame(tick);
      };
      const stop = () => {
        if (!start) return;
        start = 0; cancelAnimationFrame(raf);
        fg.style.strokeDashoffset = String(CIRC);
        btn.classList.remove('holding');
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pid = e.pointerId;
        try { btn.setPointerCapture(pid); } catch (err) { /* ignore */ }
        start = performance.now(); btn.classList.add('holding'); raf = requestAnimationFrame(tick);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, stop);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    function quizStage() {
      const a = 10 + Math.floor(Math.random() * 80), b = 10 + Math.floor(Math.random() * 80);
      const answer = a + b;
      let typed = '';
      const q = h('div', { class: 'gate-q', 'data-testid': 'gate-q', text: `${a} + ${b} = ?` });
      const out = h('div', { class: 'gate-a', 'data-testid': 'gate-a', text: ' ' });
      const show = () => { out.textContent = typed || ' '; };
      const key = (label, fn, cls = '') => h('button', { class: `key ${cls}`, type: 'button', 'data-key': label, onClick: fn }, label);
      const pad = h('div', { class: 'keypad' });
      for (let n = 1; n <= 9; n++) pad.append(key(String(n), () => { if (typed.length < 3) typed += n; show(); }));
      pad.append(
        key('⌫', () => { typed = typed.slice(0, -1); show(); }, 'key-alt'),
        key('0', () => { if (typed.length < 3) typed += '0'; show(); }),
        key('✓', () => {
          if (Number(typed) === answer) finish(true);
          else { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); typed = ''; show(); }
        }, 'key-ok'));
      card.replaceChildren(close, h('p', { class: 'modal-text', text: 'Solve to enter' }), q, out, pad);
    }
    holdStage();
    document.body.append(overlay);
  });
}
