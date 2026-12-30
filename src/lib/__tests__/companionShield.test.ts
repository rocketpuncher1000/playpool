import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionSupportsEnhancedBoost, subscribeCompanionShield, type CompanionShieldState } from '../adShieldClient';

const ORIGIN = 'https://playpool.test';

describe('subscribeCompanionShield', () => {
  let onMessage: (event: unknown) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      location: { origin: ORIGIN },
      addEventListener: (_type: string, listener: (event: unknown) => void) => {
        onMessage = listener;
      },
      removeEventListener: () => {},
      postMessage: () => {},
      setTimeout,
      clearTimeout,
    });
    // What the Shield writes on the page, which carries no capability list.
    vi.stubGlobal('document', {
      documentElement: { dataset: { playpoolShield: 'extension', playpoolShieldVersion: '2.6.0' } },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('keeps the announced capabilities after the delayed page check', () => {
    let state: CompanionShieldState | undefined;
    subscribeCompanionShield((next) => (state = next));
    onMessage({
      origin: ORIGIN,
      data: { type: 'PLAYPOOL_COMPANION_HELLO', source: 'extension', version: '2.6.0', capabilities: ['volume-boost-300'] },
    });
    vi.advanceTimersByTime(1000);
    expect(companionSupportsEnhancedBoost(state!)).toBe(true);
  });

  it('still finds a Shield that only marked the page', () => {
    let state: CompanionShieldState | undefined;
    subscribeCompanionShield((next) => (state = next));
    vi.advanceTimersByTime(1000);
    expect(state).toMatchObject({ active: true, version: '2.6.0' });
  });
});
