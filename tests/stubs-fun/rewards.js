const q = new URLSearchParams(location.search);
export async function completePuzzle(picture, step) {
  (window.__completed = window.__completed || []).push({ picture: picture.id, step });
  return {
    stickerId: q.get('sticker') || 'trex', shiny: q.get('shiny') === '1', unlockedStep: q.get('unlock') ? Number(q.get('unlock')) : null,
    breakDue: q.get('break') === '1', firstTimeFinished: true,
  };
}
