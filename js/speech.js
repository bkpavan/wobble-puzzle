// speechSynthesis wrapper: friendly voice, Wobble pitch, iOS unlock, always resolves.
import { state } from './state.js';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|pipe|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i;
const LIKED = ['samantha', 'karen', 'serena', 'google us english', 'google uk english female', 'moira', 'tessa', 'allison', 'ava', 'susan', 'zira', 'aria', 'jenny', 'daniel'];

let voice = null;
const pending = new Set(); // resolvers of in-flight speak() calls
const keep = []; // hold utterances so they are not garbage collected before onend

function pickVoice() {
  if (!synth) return null;
  let list = [];
  try { list = synth.getVoices() || []; } catch (e) { return null; }
  if (!list.length) return null;
  const en = list.filter((v) => /^en[-_](US|GB|AU|CA|IE|ZA|IN)?/i.test(v.lang) && !NOVELTY.test(v.name));
  const rank = (v) => {
    const n = v.name.toLowerCase();
    let s = 0;
    const i = LIKED.findIndex((k) => n.includes(k));
    if (i >= 0) s += 50 - i;
    if (/en[-_]US/i.test(v.lang)) s += 8; else if (/en[-_]GB/i.test(v.lang)) s += 6;
    if (v.localService) s += 2;
    if (/enhanced|premium/i.test(n)) s += 1;
    return s;
  };
  en.sort((a, b) => rank(b) - rank(a));
  voice = en[0] || null;
  return voice;
}

if (synth) {
  try { synth.addEventListener('voiceschanged', pickVoice); } catch (e) { synth.onvoiceschanged = pickVoice; }
  pickVoice();
}

/** Call on the first user gesture: iOS only allows speech after a gesture. */
export function unlockSpeech() {
  if (!synth) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
    pickVoice();
  } catch (e) { /* ignore */ }
}

/**
 * Speak with Wobble's voice. Always resolves (end, error, cancel, or timeout fallback).
 * @param {string} text
 * @param {{rate?: number, pitch?: number, volume?: number}} [opts]
 * @returns {Promise<void>}
 */
export function speak(text, opts = {}) {
  if (!text || !synth || (state && state.settings && state.settings.voice === false)) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pending.delete(finish);
      resolve();
    };
    pending.add(finish);
    try {
      if (!voice) pickVoice();
      const u = new SpeechSynthesisUtterance(String(text));
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
      u.pitch = opts.pitch ?? 1.3;
      u.rate = opts.rate ?? 0.95;
      u.volume = opts.volume ?? 1;
      u.onend = u.onerror = () => { const i = keep.indexOf(u); if (i >= 0) keep.splice(i, 1); finish(); };
      keep.push(u);
      synth.speak(u);
    } catch (e) { finish(); return; }
    timer = setTimeout(finish, 1500 + String(text).length * 95);
  });
}

/** Stop talking right now (pending speak() promises resolve). */
export function cancelSpeech() {
  if (synth) { try { synth.cancel(); } catch (e) { /* ignore */ } }
  keep.length = 0;
  for (const f of [...pending]) f();
}
