// Packs and pictures: built-in art plus custom photo packs stored in IndexedDB.
import { get, put, del, all } from './storage.js';
import { loadBuiltinPacks } from './builtinPacks.js';

export const MAX_PHOTOS = 24;
const MAX_EDGE = 1600;
const THUMB_EDGE = 300;
const urls = new Map(); // photoId -> { src, thumb }

const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function blobUrls(photo) {
  let u = urls.get(photo.id);
  if (!u) {
    u = { src: URL.createObjectURL(photo.blob), thumb: URL.createObjectURL(photo.thumbBlob || photo.blob) };
    urls.set(photo.id, u);
  }
  return u;
}

/**
 * Picture descriptor: { id, packId, title, src, thumb, kind:'art'|'photo', faces:[{x,y,r}] }
 * @returns {Promise<object[]>} built-in packs first, then custom packs: { id, name, kind, cover, pictures }
 */
export async function listPacks() {
  const builtin = await loadBuiltinPacks();
  for (const p of builtin) for (const pic of p.pictures) pic.thumb = pic.src;
  const [packs, photos] = await Promise.all([all('packs'), all('photos')]);
  const byPack = new Map();
  for (const ph of photos) (byPack.get(ph.packId) || byPack.set(ph.packId, []).get(ph.packId)).push(ph);
  const custom = packs.sort((a, b) => a.createdAt - b.createdAt).map((pk) => {
    const list = byPack.get(pk.id) || [];
    const order = new Map((pk.photoIds || []).map((id, i) => [id, i]));
    list.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
    const pictures = list.map((ph, i) => {
      const u = blobUrls(ph);
      return { id: 'photo/' + ph.id, packId: pk.id, photoId: ph.id, title: `Photo ${i + 1}`, src: u.src, thumb: u.thumb, kind: 'photo', faces: [] };
    });
    return { id: pk.id, name: pk.name, kind: 'custom', cover: pictures[0] ? pictures[0].thumb : null, pictures };
  });
  return [...builtin, ...custom];
}

/** Find a picture by id across all packs. @returns {Promise<object|null>} */
export async function getPicture(pictureId) {
  for (const p of await listPacks()) {
    const f = p.pictures.find((x) => x.id === pictureId);
    if (f) return f;
  }
  return null;
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });
}

function drawScaled(img, w, h, maxEdge) {
  const k = Math.min(1, maxEdge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  c.getContext('2d').drawImage(img, 0, 0, cw, ch);
  return c;
}

/** @returns {Promise<HTMLCanvasElement>} the picture rasterized at <= 1600px on the long edge */
export async function loadImage(picture) {
  const img = await loadImg(picture.src);
  const isSvg = picture.kind === 'art' && /\.svg(\?|$)/i.test(picture.src);
  if (isSvg) {
    // SVGs with only a viewBox may report odd sizes: use its aspect and render big (vector stays crisp).
    const a = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const w = a >= 1 ? MAX_EDGE : Math.round(MAX_EDGE * a);
    const h = a >= 1 ? Math.round(MAX_EDGE / a) : MAX_EDGE;
    img.width = w; img.height = h;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  }
  return drawScaled(img, img.naturalWidth, img.naturalHeight, MAX_EDGE);
}

const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

/** @returns {Promise<{id,name,createdAt,photoIds}>} */
export async function createPack(name) {
  const pack = { id: uid('k'), name: (name || '').trim() || 'My Photos', createdAt: Date.now(), photoIds: [] };
  await put('packs', pack);
  return pack;
}

/**
 * Add photos (max 24 per pack). Never throws for a bad image.
 * @returns {Promise<{added:number, failed:number, skipped:number}>} skipped = over the 24 limit
 */
export async function addPhotos(packId, files) {
  const pack = await get('packs', packId);
  if (!pack) return { added: 0, failed: 0, skipped: 0 };
  let added = 0, failed = 0, skipped = 0;
  for (const file of Array.from(files)) {
    if (pack.photoIds.length >= MAX_PHOTOS) { skipped++; continue; }
    let objUrl;
    try {
      objUrl = URL.createObjectURL(file);
      const img = await loadImg(objUrl);
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) throw new Error('empty');
      const big = drawScaled(img, w, h, MAX_EDGE);
      const blob = await toBlob(big, 'image/jpeg', 0.85);
      const thumbBlob = await toBlob(drawScaled(big, big.width, big.height, THUMB_EDGE), 'image/jpeg', 0.8);
      if (!blob) throw new Error('encode');
      const photo = { id: uid('f'), packId, blob, width: big.width, height: big.height, thumbBlob };
      await put('photos', photo);
      pack.photoIds.push(photo.id);
      added++;
    } catch (e) {
      failed++;
    } finally {
      if (objUrl) URL.revokeObjectURL(objUrl);
    }
  }
  await put('packs', pack);
  return { added, failed, skipped };
}

/** Remove one photo from its pack. */
export async function removePhoto(photoId) {
  const photo = await get('photos', photoId);
  if (!photo) return;
  const pack = await get('packs', photo.packId);
  if (pack) { pack.photoIds = pack.photoIds.filter((id) => id !== photoId); await put('packs', pack); }
  await del('photos', photoId);
  const u = urls.get(photoId);
  if (u) { URL.revokeObjectURL(u.src); URL.revokeObjectURL(u.thumb); urls.delete(photoId); }
}

export async function renamePack(id, name) {
  const pack = await get('packs', id);
  if (!pack) return;
  pack.name = (name || '').trim() || pack.name;
  await put('packs', pack);
}

/** Delete a pack and all its photos. */
export async function deletePack(id) {
  const pack = await get('packs', id);
  if (pack) for (const pid of [...pack.photoIds]) await removePhoto(pid);
  await del('packs', id);
}
