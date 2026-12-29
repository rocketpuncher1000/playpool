import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { registerBackHandler } from '@/lib/backHandlers';

interface PlayerSidePanelProps {
  title: string;
  subtitle?: string;
  open: boolean;
  onClose: () => void;
  /** Called once the slide-out has finished, so the parent can unmount the panel. */
  onClosed: () => void;
  children: ReactNode;
}

/**
 * The player's slide-in panel: docked to the right on wide players, a bottom sheet on narrow ones, matching the
 * episode catalog. Unlike a centred modal it leaves the video in view while servers and options are changed.
 */
export function PlayerSidePanel({ title, subtitle, open, onClose, onClosed, children }: PlayerSidePanelProps) {
  const headingId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Read while first rendering: by the time effects run the player behind is inert and has lost focus.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus({ preventScroll: true });
      // Android back closes the panel before it closes the player.
      return registerBackHandler(onClose);
    }
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    const [slide] = panelRef.current?.getAnimations?.() ?? [];
    if (!slide) {
      onClosed();
      return;
    }
    let closing = true;
    const finish = () => {
      if (closing) onClosed();
    };
    void slide.finished.then(finish, finish);
    return () => {
      closing = false;
    };
  }, [open, onClose, onClosed, opener]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      data-open={open}
      inert={!open}
      className="hig-episode-catalog @container absolute inset-x-0 top-0 z-40 h-[var(--pp-vh,100dvh)] overflow-clip data-[open=false]:pointer-events-none"
    >
      <div
        className="flex h-full items-end justify-end @min-[640px]:items-stretch"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          onKeyDown={onKeyDown}
          className="hig-episode-catalog-panel flex max-h-[85%] w-full flex-col overflow-hidden rounded-t-[24px] border border-white/10 bg-(--c-ink) pb-[env(safe-area-inset-bottom)] text-(--c-white) shadow-2xl @min-[640px]:max-h-full @min-[640px]:w-[min(25rem,50%)] @min-[640px]:rounded-none @min-[640px]:pr-[env(safe-area-inset-right)] @min-[640px]:pt-[env(safe-area-inset-top)] @min-[640px]:[--episode-slide:translateX(100%)]"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">
            <div className="min-w-0">
              <h2 id={headingId} className="text-[16px] font-semibold">{title}</h2>
              {subtitle && <p className="truncate text-[13px] text-(--c-label)/70">{subtitle}</p>}
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${title.toLowerCase()}`}
              className="hig-pill hig-press grid size-11 shrink-0 place-items-center rounded-full"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="hig-seg-uniform @container mt-3 min-h-0 touch-pan-y space-y-4 overflow-y-auto overscroll-contain px-3 pb-3">
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}
