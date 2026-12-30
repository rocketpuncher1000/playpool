const NON_TEXT_INPUT_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit',
]);

/** True for elements that bring up the soft keyboard when focused. */
export function isEditableElement(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  return el instanceof HTMLElement && el.isContentEditable;
}

/** True while the viewer is typing into something, i.e. the soft keyboard is (about to be) on screen. */
export function isTyping(): boolean {
  return typeof document !== 'undefined' && isEditableElement(document.activeElement);
}

/**
 * Sets --pp-kb-inset to the height the soft keyboard covers (0 when it isn't up) and flags
 * html[data-keyboard='open'].
 *
 * Depending on the host the keyboard either shrinks the layout viewport (Android WebView, and Chrome with
 * interactive-widget=resizes-content, which index.html asks for) or only the visual viewport (older Chrome,
 * Safari). Either way the visible height drops, so the keyboard is measured as the drop from the visible height
 * seen the last time nothing was being typed into. The attribute lets chrome that has no business sitting above
 * the keyboard (the bottom dock) step aside; the variable is for surfaces that need to lift themselves. The focused
 * field is scrolled into view once the viewport has settled.
 */
export function installKeyboardInsets(): () => void {
  const root = document.documentElement;
  const vv = window.visualViewport;
  let settleTimer = 0;
  const visibleHeight = () => (vv ? vv.height + vv.offsetTop : window.innerHeight);
  let baseline = { width: window.innerWidth, height: visibleHeight() };

  const measure = () => {
    const typing = isTyping();
    // Rotating changes the width; that is a new baseline, not a keyboard.
    if (!typing || window.innerWidth !== baseline.width) {
      baseline = { width: window.innerWidth, height: visibleHeight() };
    }
    const covered = Math.max(0, Math.round(baseline.height - visibleHeight()));
    const open = typing && covered > 80;
    root.style.setProperty('--pp-kb-inset', `${open ? covered : 0}px`);
    if (open) root.dataset.keyboard = 'open';
    else delete root.dataset.keyboard;
  };

  const revealFocused = () => {
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      const el = document.activeElement;
      if (isEditableElement(el)) (el as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, 250);
  };

  const onViewportChange = () => {
    measure();
    if (isTyping()) revealFocused();
  };
  const onFocusChange = () => {
    // activeElement is only updated after the event, and focus moves between fields without the keyboard closing.
    window.setTimeout(measure, 0);
    if (isTyping()) revealFocused();
  };

  vv?.addEventListener('resize', onViewportChange);
  vv?.addEventListener('scroll', measure);
  window.addEventListener('resize', onViewportChange);
  document.addEventListener('focusin', onFocusChange);
  document.addEventListener('focusout', onFocusChange);
  measure();

  return () => {
    window.clearTimeout(settleTimer);
    vv?.removeEventListener('resize', onViewportChange);
    vv?.removeEventListener('scroll', measure);
    window.removeEventListener('resize', onViewportChange);
    document.removeEventListener('focusin', onFocusChange);
    document.removeEventListener('focusout', onFocusChange);
    root.style.removeProperty('--pp-kb-inset');
    delete root.dataset.keyboard;
  };
}
