import { useEffect, useState } from 'react';
import { heldKeyName, NO_KEYS_HELD, type HeldKeys } from '../../shared/keymap';
import { hoverDelay, TOOLTIP_SHOW_MS } from '../view-models/tooltip';
import { createLocalStore, useLocalStore } from './localStore';

/** A control whose tooltip shows: what it says, read from its attributes. */
export interface TooltipTarget {
  element: Element;
  /** `data-tooltip`: its name, or lines with keys in them (`{Enter} to send`). */
  text: string;
  /** `data-shortcut`: its command's keys, as a label (`⇧⌘C`). */
  shortcut?: string;
}

const shown = createLocalStore<TooltipTarget | null>(null);

/** The control a tooltip is for: the nearest with `data-tooltip`. */
function controlOf(node: EventTarget | null): Element | null {
  if (!(node instanceof Element)) return null;
  const control = node.closest('[data-tooltip]');
  if (!control?.getAttribute('data-tooltip')) return null;
  // Its menu is open: the menu says it all.
  if (
    control.hasAttribute('aria-haspopup') &&
    control.getAttribute('aria-expanded') === 'true'
  )
    return null;
  return control;
}

const read = (element: Element): TooltipTarget => ({
  element,
  text: element.getAttribute('data-tooltip') ?? '',
  shortcut: element.getAttribute('data-shortcut') || undefined,
});

const same = (a: TooltipTarget, b: TooltipTarget) =>
  a.element === b.element && a.text === b.text && a.shortcut === b.shortcut;

/**
 * The window's tooltips: a control with `data-tooltip` (and its keys in
 * `data-shortcut`) shows one after the pointer rests on it, or at once
 * while moving from one to the next (`hoverDelay`), and when it gets focus
 * from the keyboard. A press, Esc, a scroll or the window losing focus
 * hides it; it comes back only once the pointer or focus moves on. While
 * it shows, the keys held down are watched, so its caps light.
 */
export function useTooltip(): { target: TooltipTarget | null; held: HeldKeys } {
  const target = useLocalStore(shown);
  const [held, setHeld] = useState<HeldKeys>(NO_KEYS_HELD);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // What's waiting to show or showing; what the pointer and focus are on.
    let wanted: Element | null = null;
    let hovered: Element | null = null;
    let focused: Element | null = null;
    // Hidden by a press or Esc: not again until the pointer or focus leaves it.
    let quiet: Element | null = null;
    let hiddenAt: number | undefined;
    let frame = 0;
    const keys = new Set<string>();
    // The keys held, kept always; handed to the tooltip only while one shows,
    // so typing elsewhere renders nothing.
    let last: HeldKeys = NO_KEYS_HELD;
    const hold = (next: HeldKeys) => {
      last = next;
      if (shown.get()) setHeld(next);
    };

    const hide = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      wanted = null;
      if (shown.get()) {
        hiddenAt = performance.now();
        shown.set(null);
      }
    };
    // While it shows: its control gone from the page hides it, and a change
    // to what it says (a toggle's name) shows at once.
    const watch = () => {
      const now = shown.get();
      if (!now) return;
      if (!now.element.isConnected || !controlOf(now.element)) {
        hide();
        return;
      }
      const fresh = read(now.element);
      if (!same(fresh, now)) shown.set(fresh);
      frame = requestAnimationFrame(watch);
    };
    const show = (element: Element) => {
      setHeld(last);
      shown.set(read(element));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(watch);
    };
    const want = (element: Element | null) => {
      if (element === wanted) return;
      if (!element) {
        hide();
        return;
      }
      clearTimeout(timer);
      wanted = element;
      const delay = shown.get()
        ? 0
        : hoverDelay(performance.now(), hiddenAt, TOOLTIP_SHOW_MS);
      if (delay === 0) show(element);
      else timer = setTimeout(() => show(element), delay);
    };
    const settle = () => {
      const next = hovered ?? focused;
      want(next && next !== quiet ? next : null);
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      hovered = controlOf(event.target);
      if (quiet && hovered !== quiet && focused !== quiet) quiet = null;
      settle();
    };
    const onPointerLeave = () => {
      hovered = null;
      settle();
    };
    const onPointerDown = () => {
      quiet = wanted ?? hovered;
      hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const control = controlOf(event.target);
      focused =
        control && control === event.target && control.matches(':focus-visible')
          ? control
          : null;
      if (quiet && focused !== quiet && hovered !== quiet) quiet = null;
      settle();
    };
    const onFocusOut = () => {
      focused = null;
      settle();
    };
    const heldNow = (event: KeyboardEvent): HeldKeys => ({
      meta: event.metaKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      keys: [...keys],
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && shown.get()) {
        // Esc is the tooltip's first, as a popup's: what's under it waits.
        event.preventDefault();
        event.stopPropagation();
        quiet = wanted;
        hide();
        return;
      }
      if (!['Meta', 'Control', 'Alt', 'Shift'].includes(event.key))
        keys.add(heldKeyName(event));
      hold(heldNow(event));
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(heldKeyName(event));
      // macOS sends no keyup for a key released while ⌘ is held.
      if (!event.metaKey && event.key === 'Meta') keys.clear();
      hold(heldNow(event));
    };
    const onBlur = () => {
      keys.clear();
      hold(NO_KEYS_HELD);
      hovered = null;
      hide();
    };
    // A scroll that moves the control (a list it's in, the page) hides it;
    // one elsewhere (a thread scrolling to its end as it loads) doesn't.
    const onScroll = (event: Event) => {
      const control = shown.get()?.element ?? wanted;
      if (!control) return;
      const scroller = event.target;
      if (scroller instanceof Node && !scroller.contains(control)) return;
      hide();
    };
    // The wheel is the user scrolling: it hides it, wherever it turns.
    const onWheel = () => {
      if (shown.get() || wanted) hide();
    };

    const capture = { capture: true } as const;
    const passive = { capture: true, passive: true } as const;
    window.addEventListener('pointerover', onPointerOver, passive);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown, passive);
    window.addEventListener('focusin', onFocusIn, capture);
    window.addEventListener('focusout', onFocusOut, capture);
    window.addEventListener('keydown', onKeyDown, capture);
    window.addEventListener('keyup', onKeyUp, capture);
    window.addEventListener('blur', onBlur);
    window.addEventListener('scroll', onScroll, passive);
    window.addEventListener('wheel', onWheel, passive);
    return () => {
      hide();
      window.removeEventListener('pointerover', onPointerOver, passive);
      document.documentElement.removeEventListener(
        'pointerleave',
        onPointerLeave,
      );
      window.removeEventListener('pointerdown', onPointerDown, passive);
      window.removeEventListener('focusin', onFocusIn, capture);
      window.removeEventListener('focusout', onFocusOut, capture);
      window.removeEventListener('keydown', onKeyDown, capture);
      window.removeEventListener('keyup', onKeyUp, capture);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('scroll', onScroll, passive);
      window.removeEventListener('wheel', onWheel, passive);
    };
  }, []);

  return { target, held };
}
