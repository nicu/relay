// Giving focus back when a layer closes (⌘K, ⌘P, a dialog, the viewer).
// Shared by the primitives that take focus and by the hooks that do.

/**
 * Remembers what has focus now and returns a function that gives it back,
 * if it is still on the page. The ring comes back only if it showed: a tab
 * clicked, then ⌘K and Esc, gets focus back without one (script focus after
 * typing would otherwise draw it); one reached with Tab keeps it.
 */
export function holdFocus(): () => void {
  const back = document.activeElement;
  const visible = back instanceof HTMLElement && back.matches(':focus-visible');
  return () => {
    if (back instanceof HTMLElement && back.isConnected)
      // It was where it is: giving focus back never scrolls the view (a
      // board card under a page's head would pull the head out of sight).
      back.focus({ focusVisible: visible, preventScroll: true });
  };
}
