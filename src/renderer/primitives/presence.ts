// Motion's two ways out (docs/ui-structure.md › Motion): `usePresence` for
// a primitive told whether it's open, and `leaveCopy` for one its caller
// removes (a menu, a dialog, a toast).

import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** Where something that comes and goes is: arriving, there, leaving, gone. */
export type Presence = 'entering' | 'shown' | 'leaving' | 'gone';

/** The user asked for less motion: nothing waits to leave. */
export function motionReduced(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * When `element`'s CSS animations (its own, or with `subtree` its content's)
 * have run out; at once when it has none (jsdom, reduced motion, an
 * animation of `none`). Endless ones (a spinner) never count.
 */
function animationsDone(
  element: Element | null,
  subtree = false,
): Promise<void> {
  const animations = (element?.getAnimations?.({ subtree }) ?? []).filter(
    (animation) =>
      animation.effect?.getComputedTiming().iterations !== Infinity,
  );
  if (animations.length === 0) return Promise.resolve();
  return Promise.all(
    // Cancelled (its class taken away, the element removed): done too.
    animations.map((animation) => animation.finished.catch(() => undefined)),
  ).then(() => undefined);
}

/**
 * Keeps something mounted while it animates out. `open` is whether it should
 * show; the state says what to draw: nothing while `gone`, else the content,
 * with the arriving or leaving look (a class whose CSS animation runs) while
 * `entering` or `leaving`. Each lasts until the CSS animations on `ref`'s
 * element finish (so their length stays in the tokens), and ends at once
 * when there are none. Mounted open it's `shown` straight away: only a
 * change animates. With reduced motion nothing waits to leave.
 */
export function usePresence<T extends Element = HTMLDivElement>(open: boolean) {
  const ref = useRef<T>(null);
  const [state, setState] = useState<Presence>(open ? 'shown' : 'gone');
  const [wasOpen, setWasOpen] = useState(open);
  let current = state;
  if (open !== wasOpen) {
    current = open ? 'entering' : state === 'gone' ? 'gone' : 'leaving';
    setWasOpen(open);
    setState(current);
  }

  useLayoutEffect(() => {
    if (current !== 'entering' && current !== 'leaving') return;
    const next = current === 'entering' ? 'shown' : 'gone';
    if (current === 'leaving' && motionReduced()) {
      setState(next);
      return;
    }
    let live = true;
    void animationsDone(ref.current).then(() => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, [current]);

  return { state: current, mounted: current !== 'gone', ref };
}

/** What makes an element findable or focusable, taken off its copy. */
const NAMING = ['id', 'data-testid', 'data-autofocus', 'autofocus'];

/**
 * A copy of what's being removed that plays its way out (`className`, whose
 * CSS animation fades it) where it was, then goes. For a primitive its
 * caller unmounts when it closes: call it as it unmounts (a layout effect's
 * cleanup, while it's still on the page). The copy is inert and unnamed
 * (no ids, test ids or role reaches assistive tech), so nothing can find,
 * press or focus it: the real one is gone at once and nothing waits on the
 * animation. `topLayer`: the copy is a popover shown in the top layer, as
 * the original was. `pin`: it keeps its spot fixed in the window, its
 * place in the page leaving with it (a toast in its strip). None with
 * reduced motion or where nothing animates (jsdom), and none when it
 * didn't really leave (StrictMode's second run, a move).
 */
export function leaveCopy(
  elements: readonly (Element | null)[],
  className: string,
  { topLayer = false, pin = false }: { topLayer?: boolean; pin?: boolean } = {},
): void {
  // Nothing to play where there are no animations (jsdom) or no motion.
  if (typeof Element.prototype.getAnimations !== 'function') return;
  if (motionReduced()) return;
  const copies: { original: Element; copy: HTMLElement }[] = [];
  for (const original of elements) {
    if (!(original instanceof HTMLElement) || !original.isConnected) continue;
    const copy = original.cloneNode(true) as HTMLElement;
    const from = [original, ...original.querySelectorAll('*')];
    const to = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
    from.forEach((element, index) => {
      const twin = to[index];
      for (const name of NAMING) twin.removeAttribute(name);
      // Scrolled content stays where it was (a copy starts at the top).
      if (element.scrollTop || element.scrollLeft) {
        twin.dataset.scrollTop = String(element.scrollTop);
        twin.dataset.scrollLeft = String(element.scrollLeft);
      }
    });
    if (pin) {
      const rect = original.getBoundingClientRect();
      Object.assign(copy.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        margin: '0',
        zIndex: 'var(--z-toast)',
      });
    }
    copy.classList.add(className);
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    copy.style.pointerEvents = 'none';
    copies.push({ original, copy });
  }
  if (copies.length === 0) return;
  // After React's commit: by then a real unmount has taken the original
  // off the page; StrictMode's rehearsal and a move have not.
  queueMicrotask(() => {
    for (const { original, copy } of copies) {
      if (original.isConnected) continue;
      document.body.append(copy);
      try {
        if (topLayer && copy.hasAttribute('popover')) copy.showPopover();
      } catch {
        copy.remove();
        continue;
      }
      for (const scrolled of [
        copy,
        ...copy.querySelectorAll<HTMLElement>('[data-scroll-top]'),
      ]) {
        if (scrolled.dataset.scrollTop === undefined) continue;
        scrolled.scrollTop = Number(scrolled.dataset.scrollTop);
        scrolled.scrollLeft = Number(scrolled.dataset.scrollLeft);
      }
      void animationsDone(copy, true).then(() => copy.remove());
    }
  });
}

/**
 * Runs a state change as a View Transition (a tab switch: the page
 * cross-fades and the shown tab's pill slides, by their
 * `view-transition-name`s), the change flushed inside it. Reduced motion,
 * or no View Transitions: it just runs.
 */
export function crossFade(change: () => void) {
  const doc = document as Document & {
    startViewTransition?: (update: () => void) => unknown;
  };
  if (motionReduced() || typeof doc.startViewTransition !== 'function') {
    change();
    return;
  }
  doc.startViewTransition(() => flushSync(change));
}
