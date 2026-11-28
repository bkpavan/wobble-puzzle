# Wobble Puzzles — Product Design (source of truth)

A jigsaw puzzle game for iPhone, installed as a Home Screen web app (PWA).
Players: a 5-year-old (non-reader) and a 10-year-old, each with their own profile.
Mascot: **Wobble**, a living puzzle piece with googly eyes who is looking for its missing friend.

## Principles
1. **Playable without reading.** Every kid-facing action is an icon, a picture, or a big button, and Wobble says instructions aloud (speech synthesis). Text is only a backup.
2. **Dopamine, not addiction.** Rewards come from finishing: snap pops, confetti, a silly surprise, a joke and a sticker. There are no timers, streaks, daily-login rewards, loss aversion, ads, purchases or countdowns. After 5 puzzles Wobble suggests a break.
3. **Funny, never gross.** Slapstick, silly faces, puns and role reversals. No potty humor, no insults, no scary content.
4. **Big touch targets.** Kid buttons ≥ 64pt. Nothing important within the iPhone safe-area insets.
5. **Private.** Photos stay on the phone (IndexedDB). There is no network after install, no analytics and no accounts.

## Screens & flow
```
[Who's playing?] ──► [Pick a pack] ──► [Pick a picture] ──► [Play] ──► [Celebrate] ──► next / home
     │  (avatars)        (covers)          (thumbnails +           │        │
     │                                      step picker)           │        └─► [Break time] after 5 puzzles
     └─► [Grown-ups] (behind lock): profiles, start step, make/delete photo packs, sound on/off
[Sticker book] reachable from home and celebrate
```

### Who's playing (profiles)
- Up to 4 profiles. Each one has an avatar (Wobble in one of 8 colors plus an accessory: crown, bow, cap, glasses, star, flower, headphones, bandana), an optional name (typed by a grown-up), a start step, and its progress.
- The first launch goes straight to "create a profile" (grown-up flow, no lock on first run).
- Tapping an avatar enters home. Wobble says "Hi! Let's puzzle!".

### Pick a pack → pick a picture
- Built-in packs: **Dinos & Dragons** (6 pictures) and **Space & Ocean** (6 pictures). Custom photo packs follow.
- The picture grid shows thumbnails. Finished pictures get a small check badge.
- The **step picker** is a row of big piece-count bubbles (4, 6, 9 …). Locked steps show a padlock. The default is the highest unlocked step. Kids may always pick a lower step.

### Difficulty ladder (10 steps)
| Step | Pieces | Grid (portrait cols×rows) | Shape | Helpers |
|---|---|---|---|---|
| 1 | 4 | 2×2 | square | faded picture under board (ghost), strong snap |
| 2 | 6 | 2×3 | square | ghost, strong snap |
| 3 | 9 | 3×3 | chunky tabs | ghost |
| 4 | 12 | 3×4 | chunky tabs | ghost |
| 5 | 16 | 4×4 | jigsaw | faint piece outlines on board |
| 6 | 24 | 4×6 | jigsaw | hint button |
| 7 | 35 | 5×7 | jigsaw | hint button |
| 8 | 48 | 6×8 | jigsaw | none |
| 9 | 70 | 7×10 | jigsaw | expert tools: pinch-zoom, piece tray, edges-first sort, landscape |
| 10 | 100 | 10×10 | jigsaw | expert tools |

- "Peek at the box" (shows the full picture while held) is available on every step. It works like looking at a real puzzle box.
- In landscape the grid swaps (e.g. 10×7).
- **Unlocking:** finishing 3 puzzles at your highest unlocked step unlocks the next one. A profile's start step unlocks every step up to it.
- No rotation, no time scoring, no failure states. A puzzle can't be "lost".

### Play
- Pieces only snap to their own correct spot (no piece-to-piece grouping). The snap radius shrinks with the step (generous → precise).
- Feedback: pick-up lift + shadow + soft blip. Snap: pop, sparkle, and a chime whose pitch rises with progress. A wrong drop just settles (no penalty sound, just a gentle "hmm" from Wobble now and then).
- A thin progress bar ("7 / 12") at the top, shown as a row of pieces filling in.
- Wobble sits in a corner and reacts: a cheer every few snaps, a gasp at 50%, a random sneeze/trip idle gag about every 40 s, and big excitement near the end.
- Toolbar (icons only): Back (home), Peek, Hint (if the step allows), Edges-first (expert), Sound toggle.

### Celebrate (the "dopamine moment"; ~8–12 s total, skippable)
1. The last snap → confetti burst + kazoo-style fanfare + Wobble jumps.
2. **Silly finish surprise** on the completed picture, picked at random:
   - Built-in art: googly eyes pop onto characters, a mustache appears, or a party hat (positions come from art metadata), or the whole picture does a wiggle dance.
   - Photos: wiggle-dance, "ACHOO" sneeze-squash, or Wobble pops in wearing a silly hat on top of the photo.
3. **Joke:** Wobble reads the setup aloud with a speech bubble, then "Tap me!" → punchline read aloud, and Wobble laughs and spins.
4. **Sticker:** a wrapped present wobbles → tap to open → the sticker flies into the sticker book icon.
5. If this unlocked a new step: a "New level!" banner with a bigger piece-count bubble that pops.
6. Buttons: big **Next picture**, smaller **Sticker book** and **Home**.

### Sticker book
- 60 original stickers (emoji-based art on die-cut sticker shapes), 12 per page, 5 pages: Dinos, Dragons & Castles, Space, Ocean, Silly stuff.
- Each finished puzzle gives a new random sticker that isn't owned yet. Once all 60 are owned, duplicates come back as **shiny** (gold shimmer).
- Unowned slots show a faint silhouette ("?").

### Break time
- A session counts puzzles finished by this profile since the app opened, the last break, or 30 minutes of inactivity.
- After the 5th puzzle, the break screen replaces Next: Wobble yawns and stretches ("Wow, 5 puzzles! Time to stretch. Reach up high!") and does a 20 s stretch animation the kid can copy.
- Then the big button is **All done for now** (goes to profiles). A small **One more** button fades in after 10 s. The break returns after every further 5 puzzles.

### Grown-ups area (locked)
- Lock: press and hold the grown-ups button for 3 s, then answer a two-digit sum (number keypad).
- Profiles: add, edit, delete; set the start step (1–10, with piece counts shown).
- Photo packs: make a pack (name it, pick up to 24 photos from the gallery via the iOS photo picker), add or remove photos, rename, delete. Photos are downscaled to 1600px on the long edge and stored on the device only.
- Sound effects on/off, Wobble's voice on/off.
- "Reset progress" for a profile (with confirm).

## Humor guide
- Wobble's personality: enthusiastic, clumsy and kind. Trips over pieces, sneezes, gets googly eyes stuck crossed, does tiny victory dances.
- Jokes: about 80 short kid jokes (puns, knock-knocks and silly questions) themed to dinos, dragons, space, ocean and puzzles. Each one has a setup and a punchline, readable by the speech engine.
- Art: every built-in picture has a visual gag (role reversal, an animal doing a human job, a slapstick moment).
- Forbidden: potty/body-fluid humor, insults or mean teasing, scary imagery, weapons, romance, brand or franchise characters.

## Out of scope (v1)
Online sync, multiplayer, rotation, timers or leaderboards, App Store packaging.
