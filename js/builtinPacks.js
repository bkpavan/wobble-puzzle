// Built-in art packs, described by art/<pack>/meta.json. A pack with a missing/bad meta is skipped.
const BUILTIN = ['dinos', 'space', 'wizard'];

async function loadOne(packId) {
  try {
    const res = await fetch(`./art/${packId}/meta.json`);
    if (!res.ok) return null;
    const meta = await res.json();
    const pictures = (meta.pictures || []).map((p) => ({
      id: `${packId}/${p.id}`,
      packId,
      title: p.title || p.id,
      src: `./art/${packId}/${p.file}`,
      kind: 'art',
      faces: p.faces || [],
      gag: p.gag || '',
    }));
    if (!pictures.length) return null;
    const cover = pictures.find((p) => p.src.endsWith('/' + meta.cover)) || pictures[0];
    return { id: packId, name: meta.name || packId, kind: 'builtin', cover: cover.src, pictures };
  } catch (e) {
    return null;
  }
}

/** @returns {Promise<object[]>} built-in packs that could be loaded */
export async function loadBuiltinPacks() {
  const packs = await Promise.all(BUILTIN.map(loadOne));
  return packs.filter(Boolean);
}
