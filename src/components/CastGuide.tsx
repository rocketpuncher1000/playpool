import { useCallback, useEffect, useState } from 'react';
import { Cast, X } from 'lucide-react';
import { castGuideFor, startCast, type CastGuideContent } from '@/lib/cast';
import { isNative } from '@/lib/native';
import { toast } from '@/lib/toast';

/** Steps for the platform's own cast control, shown when the page can't start casting itself. */
export function CastGuide({ guide, onClose }: { guide: CastGuideContent; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="hig-media hig-backdrop-enter fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={guide.title}
        onClick={(e) => e.stopPropagation()}
        className="hig-frosted-popover hig-sheet-enter max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto rounded-t-[28px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:rounded-[28px]"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-(--c-white)">
            <Cast aria-hidden="true" className="size-[18px] text-(--c-accent)" />
            {guide.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="hig-pill hig-press flex size-9 items-center justify-center rounded-full text-(--c-sub)"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <ol className="mt-3 space-y-2.5">
          {guide.steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-[14px] leading-snug text-(--c-label)/85">
              <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-(--c-accent)/15 text-[11px] font-bold text-(--c-accent)">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        {guide.note && <p className="mt-3.5 text-[12.5px] leading-snug text-(--c-label)/55">{guide.note}</p>}
        <button
          type="button"
          onClick={onClose}
          className="hig-btn-opal mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-[14px] px-4 text-[14px] font-semibold"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

/**
 * Cast button behaviour shared by the player chrome and the standalone HLS player. `getVideo` returns the
 * <video> PlayPool owns, or null when the picture comes from a third-party embed.
 */
export function useCast(getVideo: () => HTMLVideoElement | null) {
  const [guide, setGuide] = useState<CastGuideContent | null>(null);
  const closeGuide = useCallback(() => setGuide(null), []);

  const cast = useCallback(async () => {
    const outcome = await startCast(getVideo());
    if (outcome === 'system') {
      toast.info('Pick your TV', 'Choose it in the Cast screen, then come back to PlayPool and press play.', 6000);
    } else if (outcome === 'manual') {
      setGuide(castGuideFor(navigator.userAgent, navigator.maxTouchPoints, isNative()));
    }
  }, [getVideo]);

  return { cast, guide: guide ? <CastGuide guide={guide} onClose={closeGuide} /> : null };
}
