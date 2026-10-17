import { useEffect, useRef, type RefObject } from 'react';
import { floatingLayerOf } from '../primitives';

/**
 * Closes a popup on a click outside `inside` (the popup and the button that
 * opens it) or on Escape, before anything underneath sees the key. What
 * happens in another float over it (a menu it opened) is that float's.
 */
export function useDismiss(
  open: boolean,
  inside: RefObject<HTMLElement | null>[],
  onDismiss: (reason: 'outside' | 'escape') => void,
) {
  const latest = useRef(onDismiss);
  latest.current = onDismiss;
  const refs = useRef(inside);
  refs.current = inside;

  useEffect(() => {
    if (!open) return;
    // An event in a float that isn't (or doesn't hold) this popup.
    const elsewhere = (target: EventTarget | null) => {
      const layer = floatingLayerOf(target);
      return (
        !!layer &&
        !refs.current.some(
          (ref) =>
            ref.current &&
            (layer.contains(ref.current) || ref.current.contains(layer)),
        )
      );
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (refs.current.some((ref) => ref.current?.contains(target))) return;
      if (elsewhere(event.target)) return;
      latest.current('outside');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || elsewhere(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current('escape');
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);
}
