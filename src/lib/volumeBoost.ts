import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export const MIN_BOOST = 1;
export const MAX_BOOST = 3;
/** The most an older Shield can do inside an embed. */
export const LEGACY_MAX_BOOST = 2;
export const BOOST_PRESETS = [1, 1.5, 2, 2.5, 3] as const;

/**
 * idle        no boost requested
 * applied     boost is active
 * blocked     the browser would not start audio processing yet (needs a click/tap on the player)
 * unsupported the media source cannot be routed through WebAudio without going silent
 * no-video    nothing to boost yet
 */
export type BoostStatus = 'idle' | 'applied' | 'blocked' | 'unsupported' | 'no-video';

const STORAGE_KEY = 'playpool:volume-boost:v1';
const VOICE_STORAGE_KEY = 'playpool:voice-boost:v1';

export function clampBoost(value: number): number {
  if (!Number.isFinite(value)) return MIN_BOOST;
  return Math.min(MAX_BOOST, Math.max(MIN_BOOST, Math.round(value * 100) / 100));
}

export function getSavedBoost(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? MIN_BOOST : clampBoost(Number(raw));
  } catch {
    return MIN_BOOST;
  }
}

export function saveBoost(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(clampBoost(value)));
  } catch {
    // storage unavailable
  }
}

export function getSavedVoice(): boolean {
  try {
    return localStorage.getItem(VOICE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveVoice(on: boolean): void {
  try {
    localStorage.setItem(VOICE_STORAGE_KEY, on ? '1' : '0');
  } catch {
    // storage unavailable
  }
}

export function formatBoost(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * A media element routed through createMediaElementSource outputs SILENCE if its data is
 * cross-origin without CORS. blob: (MSE / hls.js), same-origin and MediaStream sources are safe.
 */
export function isBoostSafeMedia(video: HTMLMediaElement): boolean {
  if (video.srcObject) return true;
  const src = video.currentSrc || video.src;
  if (!src) return false;
  if (src.startsWith('blob:')) return true;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

const LIMITER_THRESHOLD_DB = -3;
const LIMITER_RATIO = 20;
/**
 * DynamicsCompressorNode adds its own makeup gain: (1 / full-scale output) ^ 0.6. This undoes it, so quiet
 * sound is raised by exactly the chosen percentage.
 */
const LIMITER_TRIM = 10 ** ((0.6 * LIMITER_THRESHOLD_DB * (1 - 1 / LIMITER_RATIO)) / 20);

export interface BoostChain {
  /** Connect the source here. */
  input: AudioNode;
  set(gain: number, voice: boolean): void;
}

/**
 * voice EQ -> gain -> limiter -> soft clip -> destination.
 * At 100% with voice boost off every stage is neutral. The Shield scripts build the same chain for embeds.
 */
export function createBoostChain(ctx: BaseAudioContext, destination: AudioNode): BoostChain {
  const rumble = ctx.createBiquadFilter();
  rumble.type = 'lowshelf';
  rumble.frequency.value = 220;
  rumble.gain.value = 0;
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2500;
  presence.Q.value = 0.9;
  presence.gain.value = 0;
  const gain = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = 0;
  limiter.knee.value = 0;
  limiter.ratio.value = 1;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  const trim = ctx.createGain();
  const softClip = ctx.createWaveShaper();
  softClip.curve = makeSoftClipCurve();
  softClip.oversample = '2x';

  rumble.connect(presence);
  presence.connect(gain);
  gain.connect(limiter);
  limiter.connect(trim);
  trim.connect(softClip);
  softClip.connect(destination);

  return {
    input: rumble,
    set(value, voice) {
      const target = clampBoost(value);
      const limiting = target > MIN_BOOST || voice;
      const now = ctx.currentTime;
      rumble.gain.setTargetAtTime(voice ? -4 : 0, now, 0.03);
      presence.gain.setTargetAtTime(voice ? 6 : 0, now, 0.03);
      gain.gain.setTargetAtTime(target, now, 0.03);
      limiter.threshold.setValueAtTime(limiting ? LIMITER_THRESHOLD_DB : 0, now);
      limiter.ratio.setValueAtTime(limiting ? LIMITER_RATIO : 1, now);
      trim.gain.setValueAtTime(limiting ? LIMITER_TRIM : 1, now);
    },
  };
}

/**
 * Exactly linear up to 0.7 full-scale, then a smooth tanh knee: boosted peaks are rounded off
 * instead of hard-clipping, and the gain percentage stays accurate (a compressor node would add
 * automatic makeup gain and make the slider lie).
 */
function makeSoftClipCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const t = 0.7;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= t ? a : t + (1 - t) * Math.tanh((a - t) / (1 - t));
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * element -> boost chain -> speakers.
 * An element can only ever be attached to one context, so the graph lives for the element's lifetime.
 */
class VideoBoostEngine {
  private ctx: AudioContext | null = null;
  private graphs = new WeakMap<HTMLMediaElement, BoostChain>();

  async apply(video: HTMLMediaElement, value: number, voice: boolean): Promise<BoostStatus> {
    const target = clampBoost(value);
    const wanted = target > MIN_BOOST || voice;
    let graph = this.graphs.get(video);

    if (!graph) {
      // Never hook the element unless a boost is actually requested.
      if (!wanted) return 'idle';
      if (!isBoostSafeMedia(video)) return 'unsupported';

      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return 'unsupported';

      this.ctx ??= new Ctor();
      const ctx = this.ctx;
      if (ctx.state !== 'running') {
        await Promise.race([ctx.resume().catch(() => undefined), delay(1200)]);
      }
      // Hooking while suspended would mute the player, so refuse and let the user retry.
      if (ctx.state !== 'running') return 'blocked';

      try {
        const source = ctx.createMediaElementSource(video);
        graph = createBoostChain(ctx, ctx.destination);
        source.connect(graph.input);
        this.graphs.set(video, graph);
      } catch {
        return 'unsupported';
      }
    }

    const ctx = this.ctx;
    if (!ctx) return 'unsupported';
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    graph.set(target, voice);
    return wanted ? 'applied' : 'idle';
  }
}

const sharedEngine = new VideoBoostEngine();

/** Volume boost for a same-origin <video> we own (the HLS player). */
export function useVideoBoost(videoRef: RefObject<HTMLVideoElement | null>, sourceKey: string) {
  const [value, setValue] = useState<number>(getSavedBoost);
  const [status, setStatus] = useState<BoostStatus>('idle');
  const valueRef = useRef(value);
  const [voice, setVoiceState] = useState(getSavedVoice);
  const voiceRef = useRef(voice);

  const applyNow = useCallback(async () => {
    const video = videoRef.current;
    if (!video) {
      setStatus('no-video');
      return;
    }
    setStatus(await sharedEngine.apply(video, valueRef.current, voiceRef.current));
  }, [videoRef]);

  const update = useCallback(
    (next: number) => {
      const clamped = clampBoost(next);
      valueRef.current = clamped;
      setValue(clamped);
      saveBoost(clamped);
      void applyNow();
    },
    [applyNow]
  );

  const setVoice = useCallback(
    (on: boolean) => {
      voiceRef.current = on;
      setVoiceState(on);
      saveVoice(on);
      void applyNow();
    },
    [applyNow]
  );

  // A saved boost applies once playback starts (that tap/click also unlocks audio processing).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !sourceKey) return;
    const reapply = () => {
      if (valueRef.current > MIN_BOOST || voiceRef.current) void applyNow();
    };
    video.addEventListener('play', reapply);
    video.addEventListener('loadedmetadata', reapply);
    reapply();
    return () => {
      video.removeEventListener('play', reapply);
      video.removeEventListener('loadedmetadata', reapply);
    };
  }, [videoRef, sourceKey, applyNow]);

  return { value, status, voice, setValue: update, setVoice };
}
