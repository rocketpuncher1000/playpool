import { describe, expect, it } from 'vitest';
import { renderSoundSample, SOUND_SAMPLES } from '../soundTest';

const peak = (data: Float32Array) => data.reduce((max, s) => Math.max(max, Math.abs(s)), 0);

describe('renderSoundSample', () => {
  it('renders audible, unclipped audio for every sample', () => {
    for (const { id } of SOUND_SAMPLES) {
      for (const channel of renderSoundSample(id, 8000)) {
        expect(peak(channel)).toBeGreaterThan(0.1);
        expect(peak(channel)).toBeLessThan(1);
      }
    }
  });

  it('plays the channel check on one side at a time', () => {
    const [left, right] = renderSoundSample('channels', 8000);
    expect(left.every((sample, i) => sample === 0 || right[i] === 0)).toBe(true);
  });
});
