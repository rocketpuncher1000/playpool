/** Saved positions shorter than this aren't worth jumping to; the viewer just starts the title. */
export const MIN_RESUME_SECONDS = 5;
/** A position this close to the end is treated as finished. */
const END_MARGIN_SECONDS = 10;

/**
 * Where to seek once a video's metadata is available, or null to play from the start. The duration is
 * only known after metadata loads, which is why seeking any earlier (e.g. when a manifest is parsed)
 * can never validate the saved position.
 */
export function resumeSeekTarget(saved: number, duration: number, min = MIN_RESUME_SECONDS): number | null {
  if (!Number.isFinite(saved) || saved <= min) return null;
  if (duration === Infinity) return null; // live stream: nothing to resume
  if (Number.isFinite(duration) && duration > 0) return saved < duration - END_MARGIN_SECONDS ? saved : null;
  return null; // duration unknown: wait for it rather than guess
}

/** Progress of the "jump to the saved spot" request sent to an embed through the Shield bridge. */
export interface StartSeekState {
  attempts: number;
  lastAt: number;
  done: boolean;
}

export const newStartSeekState = (): StartSeekState => ({ attempts: 0, lastAt: 0, done: false });

const START_SEEK_MAX_ATTEMPTS = 6;
const START_SEEK_RETRY_MS = 2000;

/**
 * Decides whether to (re)send the seek to the saved spot. Embeds load in stages (pre-roll, then the real
 * stream) and ignore a seek that arrives before their player is ready, so the request is repeated until the
 * reported position actually reaches the saved spot. The reported duration must be longer than the saved spot,
 * which also keeps a short ad from being "seeked". Mutates the state.
 */
export function shouldSendStartSeek(
  state: StartSeekState,
  position: { currentTime: number; duration: number },
  startAt: number,
  now: number,
): boolean {
  if (state.done || startAt <= 0) return false;
  if (position.currentTime >= startAt - 5) {
    state.done = true;
    return false;
  }
  if (state.attempts >= START_SEEK_MAX_ATTEMPTS || now - state.lastAt < START_SEEK_RETRY_MS) return false;
  if (!(position.duration > startAt + END_MARGIN_SECONDS)) return false;
  state.attempts += 1;
  state.lastAt = now;
  return true;
}

export interface ResumeProviderCandidate<Id extends string = string> {
  id: Id;
  available: boolean;
  sandboxCompatible: boolean;
}

/**
 * Most embeds can't be told where to start from a URL; without the Shield they simply start from 0:00. When a
 * saved position exists and the current server can't honour it, this picks the first server that can.
 */
export function pickResumeProvider<Id extends string>(
  providers: ReadonlyArray<ResumeProviderCandidate<Id>>,
  current: Id | null,
  canStartAt: ReadonlySet<string>,
  strictSandbox: boolean,
): Id | null {
  if (current !== null && canStartAt.has(current)) return null;
  const match = providers.find((p) => p.available && canStartAt.has(p.id) && (!strictSandbox || p.sandboxCompatible));
  return match ? match.id : null;
}

export function formatResumeClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
