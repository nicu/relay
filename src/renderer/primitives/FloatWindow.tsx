import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { leaveCopy } from './presence';
import { testAttrs, type TestId } from './testId';
import styles from './FloatWindow.module.css';

/**
 * A window over the page (the floating chat): the popover's surface and
 * shadow, rounded, its content clipped. `className` places it (a Layout's).
 * It rises a little into place as it opens and sinks back out as it closes
 * (its copy, `leaveCopy`, since its caller unmounts it).
 */
export function FloatWindow({
  testId,
  label,
  className,
  children,
}: {
  testId?: TestId;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    // Pinned where it was: the copy goes on the page's body.
    return () => leaveCopy([element], styles.leaving, { pin: true });
  }, []);
  return (
    <section
      {...testAttrs(testId, 'float-window', label)}
      ref={ref}
      className={className ? `${styles.window} ${className}` : styles.window}
      aria-label={label}
    >
      {children}
    </section>
  );
}
