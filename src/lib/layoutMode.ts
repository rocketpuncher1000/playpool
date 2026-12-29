import { isTyping } from './keyboard';

/**
 * Wide screens get the sidebar shell; phones and tablet-portrait keep the top bar and dock. The height conditions
 * keep short landscape phones on the compact shell.
 */
const SIDE_LAYOUT_QUERY =
  '((min-width: 1024px) and (min-height: 480px)), ((min-width: 768px) and (min-height: 600px) and (orientation: landscape))';

/**
 * Publishes the shell as html[data-layout='side' | 'stack'], which the CSS keys off instead of the media query.
 *
 * The reason it is a script and not a plain media query: the on-screen keyboard shrinks the viewport's height,
 * which pushes a tablet in landscape under the "min-height" limit. The page then swaps to the other shell and
 * the sidebar, with the search box the viewer is typing in, disappears. The field loses focus and Android
 * closes the keyboard. While a field has focus and the width is unchanged, the layout is therefore held as it
 * was. Rotating the device changes the width and always re-evaluates.
 */
export function installLayoutMode(): () => void {
  const root = document.documentElement;
  const query = window.matchMedia(SIDE_LAYOUT_QUERY);
  let appliedWidth = -1;
  let timer = 0;

  const apply = () => {
    root.dataset.layout = query.matches ? 'side' : 'stack';
    appliedWidth = window.innerWidth;
  };
  const update = () => {
    if (isTyping() && window.innerWidth === appliedWidth) return;
    apply();
  };
  const settle = () => {
    window.clearTimeout(timer);
    // Long enough for the keyboard to finish closing; sooner, the viewport can still be short.
    timer = window.setTimeout(update, 400);
  };

  apply();
  query.addEventListener('change', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', settle);
  // Once the field is left the keyboard is on its way out; pick the layout the real viewport calls for.
  document.addEventListener('focusout', settle);

  return () => {
    window.clearTimeout(timer);
    query.removeEventListener('change', update);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', settle);
    document.removeEventListener('focusout', settle);
    delete root.dataset.layout;
  };
}
