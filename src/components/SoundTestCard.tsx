import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Square, Volume2 } from 'lucide-react';
import { renderSoundSample, SOUND_SAMPLES, type SoundSampleId } from '@/lib/soundTest';
import {
  MAX_BOOST,
  MIN_BOOST,
  createBoostChain,
  formatBoost,
  getSavedBoost,
  getSavedVoice,
  saveBoost,
  saveVoice,
  type BoostChain,
} from '@/lib/volumeBoost';
import { HigSwitch } from './HigSwitch';

interface Playing {
  id: SoundSampleId;
  ctx: AudioContext;
  chain: BoostChain;
  analyser: AnalyserNode;
}

/** Settings card that plays test sounds through the same chain as the player, so boost can be tried by ear. */
export function SoundTestCard() {
  const [boost, setBoost] = useState(getSavedBoost);
  const [voice, setVoice] = useState(getSavedVoice);
  const [compare, setCompare] = useState(false);
  const [playing, setPlaying] = useState<SoundSampleId | null>(null);
  const [failed, setFailed] = useState(false);
  const playingRef = useRef<Playing | null>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const settingsRef = useRef({ boost, voice, compare });
  settingsRef.current = { boost, voice, compare };

  const stop = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    void playingRef.current?.ctx.close().catch(() => undefined);
    playingRef.current = null;
    if (meterRef.current) meterRef.current.style.width = '0%';
    setPlaying(null);
  }, []);

  useEffect(() => stop, [stop]);

  useEffect(() => {
    playingRef.current?.chain.set(compare ? MIN_BOOST : boost, compare ? false : voice);
  }, [boost, voice, compare]);

  const start = async (id: SoundSampleId) => {
    stop();
    setFailed(false);
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.connect(ctx.destination);
      const chain = createBoostChain(ctx, analyser);
      playingRef.current = { id, ctx, chain, analyser };
      await ctx.resume();
      // Another button may have been pressed while the context was starting.
      if (playingRef.current?.ctx !== ctx) return;

      const channels = renderSoundSample(id, ctx.sampleRate);
      const buffer = ctx.createBuffer(2, channels[0].length, ctx.sampleRate);
      channels.forEach((data, channel) => buffer.copyToChannel(data, channel));
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(chain.input);
      const current = settingsRef.current;
      chain.set(current.compare ? MIN_BOOST : current.boost, current.compare ? false : current.voice);
      source.start();
      setPlaying(id);

      const samples = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const s of samples) peak = Math.max(peak, Math.abs(s));
        if (meterRef.current) meterRef.current.style.width = `${Math.min(100, peak * 100)}%`;
        frameRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      stop();
      setFailed(true);
    }
  };

  const active = SOUND_SAMPLES.find((s) => s.id === playing);

  return (
    <section className="space-y-2.5">
      <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-line)/60">Sound</h2>
      <div className="hig-frosted space-y-4 overflow-hidden rounded-[20px] px-5 py-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-primary)/18 text-(--c-accent) ring-1 ring-(--c-accent)/25">
            <Volume2 className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium text-(--c-text)">Sound test</p>
            <p className="text-[12px] text-(--c-sub)/58">
              Try the volume booster on this device. Start with your system volume low. It does not test a video server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {SOUND_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={playing === sample.id}
              onClick={() => (playing === sample.id ? stop() : void start(sample.id))}
              className={`hig-press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold ${
                playing === sample.id ? 'hig-btn-opal' : 'hig-pill text-(--c-sub)'
              }`}
            >
              {playing === sample.id ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {sample.label}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="text-[12px] text-(--c-sub)/70">
          {failed ? 'This browser could not start audio.' : active ? active.hint : 'Pick a sound to start.'}
        </p>

        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-(--c-line)/[0.18]">
          <div ref={meterRef} className="h-full w-0 rounded-full bg-(--c-green)" />
        </div>

        <label className="block space-y-2">
          <span className="flex items-baseline justify-between text-[13px] text-(--c-text)">
            Volume boost <span className="font-semibold tabular-nums">{formatBoost(boost)}</span>
          </span>
          <input
            type="range"
            min={MIN_BOOST * 100}
            max={MAX_BOOST * 100}
            step={5}
            value={Math.round(boost * 100)}
            onChange={(e) => {
              const next = Number(e.target.value) / 100;
              setBoost(next);
              saveBoost(next);
            }}
            className="h-2 w-full cursor-pointer accent-(--c-primary)"
          />
        </label>

        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-(--c-text)">Voice boost</p>
          <HigSwitch
            checked={voice}
            onChange={(on) => {
              setVoice(on);
              saveVoice(on);
            }}
            ariaLabel="Toggle voice boost"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-(--c-text)">Compare with boost off</p>
          <HigSwitch checked={compare} onChange={setCompare} ariaLabel="Play without boost to compare" />
        </div>
        <p className="text-[11.5px] text-(--c-sub)/55">Boost and voice boost are saved and used by the player.</p>
      </div>
    </section>
  );
}
