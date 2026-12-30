/**
 * Test sounds for the volume booster, synthesised so there is no audio file to host and nothing for CORS to block.
 */
export type SoundSampleId = 'dialogue' | 'loud' | 'channels';

export const SOUND_SAMPLES: ReadonlyArray<{ id: SoundSampleId; label: string; hint: string }> = [
  { id: 'dialogue', label: 'Quiet voice', hint: 'A soft speech-like voice under music. Try voice boost here.' },
  { id: 'loud', label: 'Loud peaks', hint: 'Sudden loud hits. Raise the boost and listen for crackling.' },
  { id: 'channels', label: 'Left / right', hint: 'A beep on the left, then on the right.' },
];

const SECONDS = 4;
const TAU = Math.PI * 2;

/** A vowel-like tone: harmonics of a speaking pitch, weighted around two formants. */
function voiceAt(t: number): number {
  const syllable = Math.floor(t * 4);
  const envelope = syllable % 8 >= 6 ? 0 : Math.sin(Math.PI * ((t * 4) % 1)) ** 2;
  if (envelope === 0) return 0;
  const pitch = 130 + 25 * Math.sin(TAU * 0.5 * t);
  const formant = [700, 500, 350, 600][syllable % 4];
  let sum = 0;
  for (let h = 1; h <= 24; h++) {
    const f = h * pitch;
    const weight = Math.exp(-(((f - formant) / 220) ** 2)) + 0.5 * Math.exp(-(((f - 2400) / 400) ** 2)) + 0.05;
    sum += (weight / Math.sqrt(h)) * Math.sin(TAU * f * t);
  }
  return sum * envelope;
}

function musicAt(t: number): number {
  return (Math.sin(TAU * 55 * t) + 0.6 * Math.sin(TAU * 110 * t) + 0.3 * Math.sin(TAU * 165 * t)) / 1.9;
}

/** A decaying low hit once a second. */
function hitAt(t: number): number {
  const since = t % 1;
  return Math.exp(-since * 9) * Math.sin(TAU * 90 * since);
}

/** A seamless stereo loop, every sample within -1..1. */
export function renderSoundSample(id: SoundSampleId, sampleRate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = SECONDS * sampleRate;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    let l: number;
    let r: number;
    if (id === 'channels') {
      const slot = t % 2;
      const beep = slot < 0.5 ? 0.25 * Math.sin(Math.PI * (slot / 0.5)) * Math.sin(TAU * 660 * t) : 0;
      const onLeft = Math.floor(t / 2) % 2 === 0;
      l = onLeft ? beep : 0;
      r = onLeft ? 0 : beep;
    } else if (id === 'loud') {
      l = r = 0.08 * musicAt(t) + 0.75 * hitAt(t);
    } else {
      l = r = 0.05 * voiceAt(t) + 0.14 * musicAt(t);
    }
    left[i] = Math.max(-1, Math.min(1, l));
    right[i] = Math.max(-1, Math.min(1, r));
  }
  return [left, right];
}
