import { useLayoutEffect, useRef } from 'react';
import { Kbd } from './Kbd';
import { tooltipSpot } from './floatingPlace';
import { testAttrs, type TestId } from './testId';
import styles from './Tooltip.module.css';

export interface TooltipCap {
  key: string;
  /** Its key is held down now. */
  lit: boolean;
}

/** Words, or a shortcut's caps. */
export type TooltipPart = { text: string } | { caps: TooltipCap[] };

/** One line: a label and its keys (`Copy link ⇧⌘,`), or `↵ to submit`. */
export type TooltipRow = TooltipPart[];

/** Space between the tooltip and its control, and kept from the window's edges. */
const GAP = 6;
const EDGE = 8;

/**
 * A control's name and keys, in the window's top layer (an HTML popover):
 * centred under the control, over it when there's no room below, inside
 * the window. It never takes focus or the pointer: what's under it still
 * gets the clicks. Each cap lights while its key is held.
 */
export function Tooltip({
  testId = 'tooltip',
  anchor,
  rows,
}: {
  testId?: TestId;
  anchor: Element;
  rows: TooltipRow[];
}) {
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = layer.current;
    if (!element) return;
    element.showPopover();
    return () => {
      if (element.matches(':popover-open')) element.hidePopover();
    };
  }, []);

  // Placed by its control, again whenever its size changes (a cap's row).
  useLayoutEffect(() => {
    const element = layer.current;
    if (!element) return;
    const place = () => {
      const spot = tooltipSpot(
        anchor.getBoundingClientRect(),
        { width: element.offsetWidth, height: element.offsetHeight },
        { w: window.innerWidth, h: window.innerHeight },
        GAP,
        EDGE,
      );
      element.style.left = `${spot.left}px`;
      element.style.top = `${spot.top}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  }, [anchor]);

  return (
    <div
      {...testAttrs(testId)}
      ref={layer}
      popover="manual"
      role="tooltip"
      className={styles.tooltip}
    >
      {rows.map((row, index) => (
        <div key={index} className={styles.row}>
          {row.map((part, at) =>
            'text' in part ? (
              <span key={at}>{part.text}</span>
            ) : (
              <span key={at} className={styles.keys}>
                {part.caps.map((cap, capAt) => (
                  <Kbd
                    key={capAt}
                    testId={{ id: 'tooltip-key', 'data-key': cap.key }}
                    variant="cap"
                    lit={cap.lit}
                  >
                    {cap.key}
                  </Kbd>
                ))}
              </span>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
