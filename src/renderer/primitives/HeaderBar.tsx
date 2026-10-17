import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { ToolButton } from './ToolButton';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `sheet`: a modal sheet's taller
 * title row. `barRef`: for a container that measures it.
 *
 * Three regions: the title (`children`), then `tabs` (a switch that scrolls
 * sideways once nothing else gives way), then `actions`, the row's trailing
 * cluster pushed to the end: tool buttons close together, or with
 * `controls` labelled buttons and switches spaced like the row's items.
 *
 * When the actions don't fit beside the title (its truncating text at its
 * shortest) and the tabs, they fold from the first one into a single » at
 * the end (not ⋯, an item's own menu), which shows the folded ones in a
 * strip under it; they come back one at a time as space allows. Each child of `actions` (fragments are opened) folds
 * as one.
 */
export function HeaderBar({
  dense,
  sheet,
  barRef,
  tabs,
  actions,
  controls,
  children,
}: {
  dense?: boolean;
  sheet?: boolean;
  barRef?: Ref<HTMLDivElement>;
  tabs?: ReactNode;
  actions?: ReactNode;
  controls?: boolean;
  /** The title; none when the tabs lead the row. */
  children?: ReactNode;
}) {
  const items = foldable(actions);
  const fold = useFold(
    items.map((item) => String(item.key)),
    Boolean(tabs),
  );
  const ownRef = useCallback(
    (element: HTMLDivElement | null) => {
      fold.barRef.current = element;
      if (typeof barRef === 'function') barRef(element);
      else if (barRef) barRef.current = element;
    },
    [barRef, fold.barRef],
  );
  const className = [
    styles.bar,
    dense && styles.dense,
    sheet && styles.sheet,
    fold.squeezed && styles.squeezed,
  ]
    .filter(Boolean)
    .join(' ');
  const rowClass = [styles.row, controls && styles.controls]
    .filter(Boolean)
    .join(' ');
  const folded = items.slice(0, fold.count);
  const shown = items.slice(fold.count);
  return (
    <div ref={ownRef} className={className}>
      {children && (
        <div ref={fold.leadRef} className={styles.lead}>
          {children}
        </div>
      )}
      {tabs && (
        <div ref={fold.tabsRef} className={styles.tabs}>
          {tabs}
        </div>
      )}
      {items.length > 0 && (
        <div className={styles.actions}>
          <div ref={fold.rowRef} className={rowClass}>
            {shown.map((item) => (
              <span
                key={item.key}
                className={styles.item}
                data-fold={String(item.key)}
              >
                {item}
              </span>
            ))}
            {folded.length > 0 && (
              <span ref={fold.moreRef} className={styles.item}>
                <ToolButton
                  size="header"
                  icon="overflow"
                  label={`${folded.length} more`}
                  popup
                  expanded={fold.open}
                  buttonRef={fold.moreButtonRef}
                  onClick={fold.toggle}
                />
              </span>
            )}
          </div>
          {fold.open && folded.length > 0 && (
            <div
              ref={fold.trayRef}
              className={`${rowClass} ${styles.tray}`}
              role="toolbar"
              aria-label="More"
              onKeyDown={fold.onTrayKeyDown}
            >
              {folded.map((item) => (
                <span key={item.key} className={styles.item}>
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The actions as separate items: fragments opened, nothing empty. */
function foldable(node: ReactNode, prefix = ''): ReactElement[] {
  const out: ReactElement[] = [];
  for (const child of Children.toArray(node)) {
    if (!isValidElement(child)) {
      if (typeof child === 'string' || typeof child === 'number') {
        out.push(<Fragment key={`${prefix}${out.length}`}>{child}</Fragment>);
      }
      continue;
    }
    const key = `${prefix}${String(child.key)}`;
    if (child.type === Fragment) {
      const props = child.props as { children?: ReactNode };
      out.push(...foldable(props.children, `${key}/`));
    } else {
      out.push(prefix ? cloneElement(child, { key }) : child);
    }
  }
  return out;
}

const SLACK = 0.5;

/**
 * How many leading actions are folded, kept so that the title's untruncated
 * part, the tabs and the shown actions fit the bar. Measured after every
 * render and whenever a region resizes; widths of items not shown are the
 * last ones measured, so a wrong guess corrects itself on the next pass.
 */
function useFold(keys: string[], hasTabs: boolean) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const leadRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const moreWidth = useRef(0);
  const [count, setCount] = useState(0);
  const [squeezed, setSqueezed] = useState(false);
  const [open, setOpen] = useState(false);
  const [, remeasure] = useReducer((n: number) => n + 1, 0);
  const total = keys.length;
  const shownCount = Math.min(count, total);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const lead = leadRef.current;
    const row = rowRef.current;
    if (!bar) return;
    if (!row) {
      if (squeezed) setSqueezed(false);
      return;
    }
    for (const element of row.querySelectorAll<HTMLElement>('[data-fold]')) {
      widths.current.set(element.dataset.fold ?? '', element.offsetWidth);
    }
    if (moreRef.current) moreWidth.current = moreRef.current.offsetWidth;

    const style = getComputedStyle(bar);
    const gap = parseFloat(style.columnGap) || 0;
    const rowGap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const tabs = tabsRef.current;
    const regions = (lead ? 1 : 0) + (tabs ? 1 : 0) + 1;
    const avail =
      bar.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight) -
      gap * (regions - 1);
    // The title's part that can't give way: its truncating text at zero.
    let leadMin = 0;
    if (lead) {
      const width = lead.style.width;
      lead.style.width = '0px';
      leadMin = lead.scrollWidth;
      lead.style.width = width;
    }
    const room = avail - leadMin - (tabs?.scrollWidth ?? 0) - row.offsetWidth;

    if (room < -SLACK) {
      if (shownCount < total) setCount(shownCount + 1);
      else if (!squeezed) setSqueezed(true);
      return;
    }
    if (squeezed) setSqueezed(false);
    if (shownCount > 0) {
      const next = widths.current.get(keys[shownCount - 1]) ?? 0;
      const grows = shownCount === 1 ? next - moreWidth.current : next + rowGap;
      if (room - grows >= -SLACK) setCount(shownCount - 1);
    }
  });

  // Regions resize with the window, the panel, or their own content.
  const hasActions = total > 0;
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => remeasure());
    for (const element of [
      barRef.current,
      tabsRef.current?.firstElementChild,
      rowRef.current,
    ]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [hasTabs, hasActions]);

  // The strip closes once nothing is folded, on Esc and on a click outside.
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (shownCount === 0) close();
  }, [shownCount, close]);
  useEffect(() => {
    if (!open) return;
    trayRef.current?.querySelector<HTMLElement>('button, [tabindex]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        trayRef.current?.contains(target) ||
        moreRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close]);

  return {
    barRef,
    leadRef,
    tabsRef,
    rowRef,
    moreRef,
    moreButtonRef,
    trayRef,
    count: shownCount,
    squeezed,
    open,
    toggle: () => setOpen((value) => !value),
    onTrayKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
      moreButtonRef.current?.focus();
    },
  };
}
