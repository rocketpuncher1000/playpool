import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { isTyping } from './keyboard';

function subscribeLayout(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-layout'] });
  return () => observer.disconnect();
}

/**
 * True while the sidebar shell is showing. Reads html[data-layout] (see layoutMode.ts), the same value the CSS
 * uses, so it doesn't change just because the soft keyboard shrank the viewport.
 */
export function useSideLayout(): boolean {
  return useSyncExternalStore(
    subscribeLayout,
    () => document.documentElement.dataset.layout === 'side',
    () => false,
  );
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/**
 * Returns true while the page is scrolled down and the user is moving further down.
 * Reappears on any meaningful upward scroll, or when back near the top.
 */
export function useHideOnScrollDown(options?: { threshold?: number; topOffset?: number }): boolean {
  const threshold = options?.threshold ?? 10;
  const topOffset = options?.topOffset ?? 96;
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      if (y <= topOffset) {
        setHidden(false);
        lastY = y;
      } else if (Math.abs(delta) >= threshold) {
        setHidden(delta > 0);
        lastY = y;
      }
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold, topOffset]);

  return hidden;
}

/**
 * Dismisses a floating popover when the page moves out from under it (rotation, scrolling the page behind it).
 * The soft keyboard also fires resize and scroll events, the latter when the browser scrolls the focused field
 * into view. A popover with a text field in it must survive those, otherwise opening the keyboard closes the
 * very field being typed in and the keyboard goes away with it.
 */
export function useDismissOnViewportChange(
  open: boolean,
  close: () => void,
  inside: ReadonlyArray<RefObject<Element | null>>,
): void {
  useEffect(() => {
    if (!open) return;
    let width = window.innerWidth;
    const onResize = () => {
      const widthChanged = window.innerWidth !== width;
      width = window.innerWidth;
      // Height-only changes while typing are the keyboard.
      if (isTyping() && !widthChanged) return;
      close();
    };
    const onScroll = (event: Event) => {
      if (isTyping()) return;
      const target = event.target;
      if (target instanceof Node && inside.some((ref) => ref.current?.contains(target))) return;
      close();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
    // inside holds stable refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, close]);
}
