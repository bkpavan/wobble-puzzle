// Boot: storage, settings, screens, audio/speech unlock, service worker, test hooks.
import { register, go } from './router.js';
import { loadState, state } from './state.js';
import { unlockAudio, sfx } from './sound.js';
import { unlockSpeech } from './speech.js';
import * as profiles from './screens/profiles.js';
import * as home from './screens/home.js';
import * as pictures from './screens/pictures.js';
import * as play from './screens/play.js';
import * as stickerBook from './screens/stickerBook.js';
import * as breakTime from './screens/breakTime.js';
import * as grownups from './screens/grownups.js';

const params = new URLSearchParams(location.search);
const TEST = params.get('test') === '1';

register({ profiles, home, pictures, play, stickers: stickerBook, break: breakTime, grownups });

// Kid-UI hardening: no pinch/double-tap zoom, no callouts, no context menu (inputs excepted).
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest('input,textarea')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });

// Unlock audio + speech on the very first touch (iOS requirement); tap blip on kid buttons.
document.addEventListener('pointerdown', function first() {
  document.removeEventListener('pointerdown', first, true);
  try { unlockAudio(); } catch (e) { console.error(e); }
  try { unlockSpeech(); } catch (e) { console.error(e); }
}, true);
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.kbtn,.tap')) { try { sfx('tap'); } catch (err) { /* ignore */ } }
}, true);

// Service worker: skipped for ?test=1 and on localhost/127.0.0.1 so tests and dev always see fresh files.
// Use ?sw=1 to force-enable it locally.
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if ('serviceWorker' in navigator && !TEST && (!isLocal || params.get('sw') === '1')) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW failed', e));
}

if (TEST) {
  // Test-only hooks (never relied on by the app). play.js should set window.__wobble.engine.
  window.__wobble = {
    engine: null,
    solveAllButOne() { this.engine?.__debugPlaceAll?.(1); },
    go,
    state,
  };
}

async function boot() {
  const { profiles: list, lastProfileId } = await loadState();
  state.ui.profileCount = list.length;
  state.ui.lastProfileId = lastProfileId;
  go('profiles');
}
boot().catch((e) => {
  console.error(e);
  document.getElementById('app').textContent = 'Oops! Please reload.';
});
