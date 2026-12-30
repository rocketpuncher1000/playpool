# Android (Capacitor) device checklist

Install `android/app/build/outputs/apk/debug/app-debug.apk` (or the signed release) on a physical phone, then
watch the shield log while testing: `adb logcat -s PlayPoolShield chromium:I`.

## Launch and shell
- [X] Splash shows the dark background, then fades into the home screen (no white flash).
- [/] Catalog rows and posters load (needs `https://localhost` in the API's `CORS_ORIGIN`).
- [/] Content sits below the status bar and above the gesture bar on a notched phone.
- [/] Android back button: steps back through pages, minimizes on home, closes the player first. (note: closes player but returns to home instead of the movie details screen)
- [/] Switching to the Light theme turns the status-bar icons dark.

## Ad shield
- [X] Settings shows the companion shield as **active** (no "install extension" prompt in the player). (note: shows install extension)
- [X] Tapping around a playing embed never opens the browser or another app (try 3 different sources). (note: does not automatically open or direct to external links or apps but shows up a modal that says "Confirm Navigation - Changes that you made may not be saved. Are you sure you want to navigate away from this page?" and this popup is becoming annoying)
- [X] logcat shows `Blocked top-level navigation` when an embed tries to redirect, and the app stays put.
- [X] No full-screen click-trap eats the first taps on the player.

## Playback, per source
Run on one movie, one series episode and one anime with SUB and DUB. For each source (VidLink, VidFast, CineSrc,
2Embed, VidSrc ×3, VidCore, MegaPlay):
- [/] Plays, with sound; pause/seek work.
- [X] Fullscreen button hides the system bars; closing the player brings them back. (note: fullscreen button still shows system buttons)
- [/] Rotate button locks landscape, then portrait; leaving the player unlocks rotation.
- [/] Resume: close mid-episode, reopen, playback resumes near the same position.
- [X] Auto-next advances at the end/outro.
- [ ] Note any source that refuses to load (these likely reject the `https://localhost` origin). (note: everything loads, some videos in some sources may not load but i think it is the provider's issue already, not playpool's)

## Resume, keyboard and casting (verified in desktop Chrome emulation only, confirm on a device)
- [ ] HLS.js Direct: close mid-stream, reopen with Resume: playback starts at the saved spot (not 0:00).
- [ ] VidLink / VidFast / VidCore: Resume starts at the saved spot. With a server that can't seek (2Embed, VidSrc ×3, CineSrc, MegaPlay)
      and the shield **active**, it jumps to the saved spot within a few seconds. With the shield **off**, PlayPool moves to VidLink/VidFast and says so.
- [ ] Press Home while playing, swipe the app away, reopen: Resume is within ~5 s of where you were.
- [ ] Landscape, Library → create playlist / Title page → Playlist → "New playlist name…": the keyboard stays up, the field is visible above it, typing works.
- [ ] Landscape, player → Episodes → Search: the keyboard stays up and filters the list.
- [ ] Landscape on a tablet / large phone: tap the sidebar Search, the keyboard stays up (the layout does not switch to the phone layout).
- [ ] Portrait search sheet: the bottom dock hides while the keyboard is up and returns after.
- [ ] Rotate while the keyboard is up: the layout follows the rotation, nothing is stuck.
- [ ] Player → Cast button: with an embed server it opens Android's Cast screen (Quick Settings fallback steps if the OEM has none); pick a TV and it mirrors.
- [ ] Player → HLS.js Direct → Cast: same system Cast screen in the app; in Chrome (PWA/web) the browser's cast picker, or the steps dialog if the stream can't be cast.
- [ ] HLS Studio → Cast button next to Save.

## HLS Studio
- [/] Apple sample stream plays; subtitles menu works; custom saved URL persists after force-close.

## Library and data
- [/] Watchlist, playlist, saved episode, history survive force-close and reboot.
- [/] Backup export/import round-trips (Settings).

## Backups (phase 5)
- [ ] Library → Export opens the Android share sheet; saving to Files/Drive works.
- [ ] Importing that file back reports the right counts and changes nothing the second time.
- [ ] A backup exported from the Expo app imports without "invalid entries skipped".
- [ ] Importing an older backup does not roll back newer watch progress.
