import { describe, expect, it } from 'vitest';
import {
  formatResumeClock,
  newStartSeekState,
  pickResumeProvider,
  resumeSeekTarget,
  shouldSendStartSeek,
} from '../resume';

describe('resumeSeekTarget', () => {
  it('seeks to the saved spot once the duration is known', () => {
    expect(resumeSeekTarget(100, 600)).toBe(100);
  });
  it('does not guess while the duration is still unknown (the manifest-parsed bug)', () => {
    expect(resumeSeekTarget(100, Number.NaN)).toBeNull();
    expect(resumeSeekTarget(100, 0)).toBeNull();
  });
  it('starts over for live streams, tiny positions and finished titles', () => {
    expect(resumeSeekTarget(100, Infinity)).toBeNull();
    expect(resumeSeekTarget(3, 600)).toBeNull();
    expect(resumeSeekTarget(595, 600)).toBeNull();
    expect(resumeSeekTarget(589, 600)).toBe(589);
  });
});

describe('shouldSendStartSeek', () => {
  it('waits for a real stream, then retries until the position reaches the saved spot', () => {
    const state = newStartSeekState();
    // pre-roll: 30s long, shorter than saved spot + margin
    expect(shouldSendStartSeek(state, { currentTime: 1, duration: 30 }, 120, 0)).toBe(false);
    // player not ready yet (no duration)
    expect(shouldSendStartSeek(state, { currentTime: 0, duration: 0 }, 120, 100)).toBe(false);
    expect(shouldSendStartSeek(state, { currentTime: 0, duration: 3000 }, 120, 5000)).toBe(true);
    // too soon to retry
    expect(shouldSendStartSeek(state, { currentTime: 0, duration: 3000 }, 120, 5500)).toBe(false);
    // the first seek was swallowed by the player: try again
    expect(shouldSendStartSeek(state, { currentTime: 1, duration: 3000 }, 120, 7100)).toBe(true);
    // it landed
    expect(shouldSendStartSeek(state, { currentTime: 121, duration: 3000 }, 120, 9200)).toBe(false);
    expect(state.done).toBe(true);
    expect(shouldSendStartSeek(state, { currentTime: 0, duration: 3000 }, 120, 20000)).toBe(false);
  });
  it('gives up after a handful of attempts', () => {
    const state = newStartSeekState();
    let sent = 0;
    for (let i = 0; i < 40; i++) {
      if (shouldSendStartSeek(state, { currentTime: 0, duration: 3000 }, 120, 3000 + i * 2500)) sent++;
    }
    expect(sent).toBe(6);
  });
  it('never seeks without a saved spot', () => {
    expect(shouldSendStartSeek(newStartSeekState(), { currentTime: 0, duration: 3000 }, 0, 9999)).toBe(false);
  });
});

describe('pickResumeProvider', () => {
  const can = new Set(['vidlink', 'vidfast']);
  const list = [
    { id: 'twoembed', available: true, sandboxCompatible: false },
    { id: 'vidlink', available: false, sandboxCompatible: true },
    { id: 'vidfast', available: true, sandboxCompatible: true },
  ];
  it('keeps a server that can already start at the saved spot', () => {
    expect(pickResumeProvider(list, 'vidfast', can, false)).toBeNull();
  });
  it('moves off a server that cannot, to the first available one that can', () => {
    expect(pickResumeProvider(list, 'twoembed', can, false)).toBe('vidfast');
  });
  it('respects the strict sandbox', () => {
    const strict = [{ id: 'vidcore', available: true, sandboxCompatible: false }, ...list];
    expect(pickResumeProvider(strict, 'twoembed', new Set(['vidcore']), true)).toBeNull();
  });
  it('returns null when nothing qualifies', () => {
    expect(pickResumeProvider(list.slice(0, 2), 'twoembed', can, false)).toBeNull();
  });
});

describe('formatResumeClock', () => {
  it('formats minutes and hours', () => {
    expect(formatResumeClock(75)).toBe('1:15');
    expect(formatResumeClock(3725)).toBe('1:02:05');
  });
});
