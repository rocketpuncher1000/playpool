# Web app handoff (29 Dec 2026)

Everything below is merged into `main` through PRs #4, #5 and #6 and deployed to Vercel.

## Pick up on another machine

```sh
git fetch origin
git switch main && git pull
npm install
npm run typecheck && npm test   # 147 tests passed at handoff
npm run dev
```

`.env` is not in git, so copy it over yourself if you need it. With `DATABASE_URL` set, browsing locally can write catalog results to that database.

## What changed

### Playback and resume
- HLS.js Direct resumes at the saved spot, keeps its position across retries and when switching from an embed.
- A player that ignores the resume time and restarts at 0:00 no longer overwrites the saved position (`src/lib/resumeGuard.ts`).
- Progress is saved when the tab or app is hidden.
- Servers that can't start at a saved spot are flagged, or swapped for one that can (`src/lib/resume.ts`).

### Layout and keyboard
- The soft keyboard no longer switches the layout or closes fields (`src/lib/layoutMode.ts`, `src/lib/keyboard.ts`).
- The layout is read from `html[data-layout]`; use `useSideLayout()` rather than a new media query.
- Search sheet, playlist popover and side safe areas fixed for landscape, tablets and iOS.

### Casting
- Cast button: browser picker for HLS.js Direct, Android cast screen, otherwise on-screen steps (`src/lib/cast.ts`, `src/components/CastGuide.tsx`).

### Volume
- Boost goes to 300% with a limiter, plus an optional voice boost (`src/lib/volumeBoost.ts`).
- The same chain is duplicated in `extension/playpool-shield/scripts/embed-shield.js` and `public/playpool-shield.user.js`. Change all three together and rebuild `public/playpool-shield-extension.zip`.
- Shield extension 2.6.0, userscript 2.5.0. Older versions stay at 200%.
- PR #6 fixed an up-to-date Shield being detected as old. Confirmed working in the browser afterwards.
- Settings has a Sound test card (`src/components/SoundTestCard.tsx`, `src/lib/soundTest.ts`).

### Player settings
- Playback settings open in a side panel like Episodes (`src/components/PlayerSidePanel.tsx`).
- "Install PlayPool Shield" in the player now opens that panel.

## Not yet checked by hand
- [ ] Settings side panel on wide and narrow windows; Escape closes only the panel.
- [ ] Sound test: all three sounds, slider, voice boost, compare switch.
- [ ] 300% and voice boost on an embed server (reload the extension first) and in HLS.js Direct.
- [ ] Portrait tablet: open search, type, tap elsewhere in the sheet; it should stay open.
- [ ] HLS stream failing over mid-playback continues from the same spot.
- [ ] iPhone: the playlist name field stays above the keyboard.
- [ ] Casting on a real TV.

## Still to do
- [ ] Android release (not done): needs the existing signing key, a version bump from 1.2.0, a higher version code and an `android-v<version>` GitHub release. See README.

## Known problems, not fixed
Found by reading the code; confirm each before fixing.
- [ ] "Clear all data" keeps captured stream history (`src/lib/storage.ts`, `clearAllLocalData`).
- [ ] Placeholder catalog data can overwrite database rows when TMDB fails (`server/services/catalogRepo.ts`).
- [ ] Long proxied video segments can be cut off by the 15 s timeout (`server/app.ts`).
- [ ] Picking a partly watched episode from the details page starts at 0:00 (`src/pages/WatchPage.tsx`).
- [ ] Bookmark icon on an already saved title can remove it (`SimilarShelf.tsx`, `LibraryPage.tsx`).
- [ ] Android share sends a `https://localhost` link (`WatchPage.tsx`).
- [ ] Android Back skips some open menus and sheets.
