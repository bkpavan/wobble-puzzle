// TEST STUB for FUN's js/mascot.js (used only when the real file is missing).
export function createWobble({ color = '#4AA3FF', accessory = null, size = 120 } = {}) {
  const el = document.createElement('div');
  el.dataset.accessory = accessory || '';
  el.style.cssText = `width:${size}px;height:${size}px;position:relative`;
  el.innerHTML = `<svg viewBox="0 0 100 100" width="${size}" height="${size}"><g fill="${color}" stroke="#3A2A5C" stroke-width="4"><rect x="22" y="26" width="56" height="56" rx="10"/><circle cx="50" cy="22" r="10"/><circle cx="20" cy="54" r="10"/><circle cx="80" cy="54" r="10"/></g><rect x="24" y="28" width="52" height="52" rx="9" fill="${color}"/><circle cx="40" cy="50" r="9" fill="#fff"/><circle cx="60" cy="50" r="9" fill="#fff"/><circle cx="42" cy="52" r="4"/><circle cx="58" cy="52" r="4"/><path d="M40 66q10 8 20 0" stroke="#3A2A5C" stroke-width="3" fill="none"/></svg><span style="position:absolute;top:-6px;left:50%;transform:translateX(-50%);font-size:${size / 4}px">${{ crown: '👑', bow: '🎀', cap: '🧢', glasses: '👓', star: '⭐', flower: '🌸', headphones: '🎧', bandana: '🧣' }[accessory] || ''}</span>`;
  return { el, mood() {}, say: () => Promise.resolve(), destroy() {} };
}
