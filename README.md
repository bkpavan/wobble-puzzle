# Wobble Puzzles 🧩

A jigsaw puzzle game for kids (ages 5–10+) that runs on iPhone as a Home Screen app.
The guide is Wobble, a clumsy, friendly puzzle piece who is looking for its missing friend.

## Install on iPhone
1. Open the game's link in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open it from the Home Screen icon. It runs full-screen and works offline.

## Playing
- **10 levels:** 4 → 6 → 9 → 12 → 16 → 24 → 35 → 48 → 70 → 100 pieces. Finishing 3 puzzles at your top level unlocks the next one.
- **Helpers fade as levels rise:** the faded picture (levels 1–4), outlines (5), and a hint button (6–7). The 70- and 100-piece levels get zoom, a piece tray and an "edges first" button.
- **Built-in packs:** Dinos & Dragons, Space & Ocean, Wizard School (19 original cartoon pictures).
- **Every finished puzzle earns:** a silly surprise on the picture, a joke read aloud, and a sticker for the sticker book.
- **After every 5 puzzles,** Wobble suggests a stretch break.

## Grown-ups area
On the "Who's playing?" screen, **press and hold** the small grown-ups button for 3 seconds, then answer the sum.
- Add or edit kid profiles. Set each kid's **starting level** (e.g. 24 pieces for an older kid).
- **Make photo packs** from your photo library (up to 24 photos per pack).
- Turn sounds and Wobble's voice on or off. Reset a profile's progress.

## Privacy
Photos and progress are stored **only on this iPhone** (in the app's local storage). Nothing is uploaded: no accounts, no ads, no tracking.
Deleting the Home Screen icon can also delete its saved progress and photo packs.

## For developers
Static site, no build step (vanilla JS modules). Design and contracts are in `docs/`.
- Run locally: `python3 -m http.server` then open `http://localhost:8000/?sw=1`
- Unit tests: `node --test "tests/unit/*.test.mjs"`
- E2E tests (Playwright + Chromium): `node tests/e2e/core.spec.mjs`, `node tests/e2e/engine.spec.mjs`, `node tests/e2e/fun.spec.mjs`
- Releasing: bump `VERSION` in `sw.js` so installed copies pick up the update.
