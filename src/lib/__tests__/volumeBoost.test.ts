import { describe, expect, it } from 'vitest';
import { companionSupportsEnhancedBoost, companionSupportsVolumeBoost } from '../adShieldClient';
import { BOOST_PRESETS, MAX_BOOST, MIN_BOOST, clampBoost, formatBoost, getSavedBoost } from '../volumeBoost';

describe('clampBoost', () => {
  it('keeps values inside 100%-300%', () => {
    expect(clampBoost(0.4)).toBe(MIN_BOOST);
    expect(clampBoost(1)).toBe(1);
    expect(clampBoost(1.5)).toBe(1.5);
    expect(clampBoost(3)).toBe(3);
    expect(clampBoost(4)).toBe(MAX_BOOST);
  });

  it('rejects garbage and rounds to 1%', () => {
    expect(clampBoost(Number.NaN)).toBe(1);
    expect(clampBoost(Infinity)).toBe(1);
    expect(clampBoost(1.23456)).toBe(1.23);
  });

  it('presets are all valid and ordered', () => {
    expect([...BOOST_PRESETS]).toEqual([...BOOST_PRESETS].sort((a, b) => a - b));
    for (const p of BOOST_PRESETS) expect(clampBoost(p)).toBe(p);
  });
});

describe('formatBoost / saved value', () => {
  it('formats as a whole percentage', () => {
    expect(formatBoost(1)).toBe('100%');
    expect(formatBoost(1.75)).toBe('175%');
    expect(formatBoost(2)).toBe('200%');
  });

  it('defaults to 100% when nothing is stored', () => {
    expect(getSavedBoost()).toBe(1);
  });
});

describe('companionSupportsVolumeBoost', () => {
  const base = { active: true, adBlockerEnabled: true, pipCapable: true };

  it('is false when no companion is installed', () => {
    expect(
      companionSupportsVolumeBoost({ ...base, active: false, source: null, version: null })
    ).toBe(false);
  });

  it('trusts an advertised capability', () => {
    expect(
      companionSupportsVolumeBoost({
        ...base,
        source: 'extension',
        version: '2.0.0',
        capabilities: ['volume-boost'],
      })
    ).toBe(true);
  });

  it('falls back to version thresholds per install type', () => {
    expect(companionSupportsVolumeBoost({ ...base, source: 'extension', version: '2.4.0' })).toBe(true);
    expect(companionSupportsVolumeBoost({ ...base, source: 'extension', version: '2.3.1' })).toBe(false);
    expect(companionSupportsVolumeBoost({ ...base, source: 'userscript', version: '2.3.0' })).toBe(true);
    expect(companionSupportsVolumeBoost({ ...base, source: 'userscript', version: '2.2.1' })).toBe(false);
    expect(companionSupportsVolumeBoost({ ...base, source: 'extension', version: '2.10.0' })).toBe(true);
  });
});

describe('companionSupportsEnhancedBoost', () => {
  const base = { active: true, source: 'extension' as const, adBlockerEnabled: true, pipCapable: true };

  it('needs the capability, so an older Shield stays at 200%', () => {
    expect(companionSupportsEnhancedBoost({ ...base, version: '2.5.0', capabilities: ['volume-boost'] })).toBe(false);
    expect(companionSupportsEnhancedBoost({ ...base, version: '2.6.0', capabilities: ['volume-boost-300'] })).toBe(true);
  });
});
