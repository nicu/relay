import { useEffect, useRef, useState } from 'react';
import { useDismiss } from './useDismiss';

/**
 * Open state for a popover anchored to a button: closes on an outside click
 * or Escape (focus goes back to the button), and moves focus inside on open.
 */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useDismiss(open, [popoverRef, buttonRef], (reason) => {
    setOpen(false);
    if (reason === 'escape') buttonRef.current?.focus();
  });

  useEffect(() => {
    if (open) {
      popoverRef.current
        ?.querySelector<HTMLElement>('[aria-checked=true], button')
        ?.focus();
    }
  }, [open]);

  return {
    open,
    toggle: () => setOpen((value) => !value),
    buttonRef,
    popoverRef,
  };
}
