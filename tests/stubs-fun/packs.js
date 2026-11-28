import { makeSample, FACES } from './sample.js';
const q = new URLSearchParams(location.search);
const kind = q.get('kind') || 'art';
const pics = ['one', 'two', 'three'].map((n, i) => ({ id: `stub/${n}`, packId: q.get('pack') || 'dinos', title: 'Stub ' + n, src: 'stub', kind, faces: kind === 'art' ? FACES : [] }));
export async function listPacks() { return [{ id: pics[0].packId, name: 'Stub', kind: 'builtin', cover: null, pictures: pics }]; }
export async function loadImage() { await new Promise((r) => setTimeout(r, Number(q.get('delay') || 0))); return makeSample(); }
