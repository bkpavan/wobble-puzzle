// Tiny screen router. main.js registers the screen modules; go() swaps them inside #app.
const screens = {};
let cur = { name: null, params: {} };
let cleanup = null;
let seq = 0;

/** @param {Record<string,{mount:Function}>} map screen name -> module */
export function register(map) {
  Object.assign(screens, map);
}

/** Unmount the current screen (runs its cleanup) and mount another into #app. */
export function go(name, params = {}) {
  const mine = ++seq;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const app = document.getElementById('app');
  app.replaceChildren();
  const mod = screens[name];
  if (!mod) throw new Error('Unknown screen: ' + name);
  cur = { name, params };
  const host = document.createElement('div');
  host.className = 'screen-host';
  host.dataset.screen = name;
  app.append(host);
  let result;
  try {
    result = mod.mount(host, params);
  } catch (e) {
    console.error(e);
  }
  Promise.resolve(result).then((fn) => {
    if (typeof fn !== 'function') return;
    if (mine === seq) cleanup = fn; else { try { fn(); } catch (e) { console.error(e); } }
  }).catch((e) => console.error(e));
}

/** @returns {{name:string|null, params:object}} */
export function current() {
  return cur;
}
