import { useEffect, useRef, type ReactNode } from 'react';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './PanelTabs.module.css';

export interface PanelTab<V extends string> {
  value: V;
  /** Text, or an issue key in the key face (`Text` `issueKey`), which then
   * takes the tab's colour. */
  label: ReactNode;
  /** Shown quietly after the label. */
  count?: number;
  /** Something new by someone else: a small accent dot. */
  dot?: boolean;
  /** A mark before the label (an epic's swatch, an issue's status). */
  lead?: ReactNode;
  /** The whole name, when the label may be cut short (a status bar tab). */
  title?: string;
}

interface PanelTabsProps<V extends string> {
  testId?: TestId;
  tabs: readonly PanelTab<V>[];
  /** The tab on; none: no tab is (the status bar's while its chat is folded). */
  value: V | null;
  label: string;
  /**
   * `segmented` pills (panels), an `underline` switch (the issue page), or
   * the status bar's tabs (titles cut at `--status-tab-max-w`, no bar).
   */
  variant?: 'segmented' | 'underline' | 'status';
  /**
   * In a box with no side padding of its own (the epic page, whose list runs
   * edge to edge): the bar keeps the `--panel-pad-x` inset without bleeding
   * out of it.
   */
  flush?: boolean;
  /** Controls at the bar's far end (a thread's sort order). */
  end?: ReactNode;
  onChange: (value: V) => void;
  /** A tab's menu (right-click, ⇧F10). */
  onTabMenu?: (value: V, at: { x: number; y: number }) => void;
  /** A middle-click on a tab: closes it. */
  onTabClose?: (value: V) => void;
}

/**
 * A panel's segmented tab bar (`Changes 4 · Comments 5 · Activity 3 ●`),
 * stuck to the top of its scrolling panel, full bleed under a hairline.
 */
export function PanelTabs<V extends string>({
  testId,
  tabs,
  value,
  label,
  variant = 'segmented',
  flush,
  end,
  onChange,
  onTabMenu,
  onTabClose,
}: PanelTabsProps<V>) {
  const target = testId ?? deriveTestId('tabs', label);
  // The tab on, and one just added, scroll into view in a strip too narrow
  // for them all (a chat just started in the status bar).
  const list = useRef<HTMLDivElement>(null);
  const count = useRef(tabs.length);
  useEffect(() => {
    const added = tabs.length > count.current;
    count.current = tabs.length;
    const strip = list.current;
    if (!strip) return;
    const shown =
      strip.querySelector<HTMLElement>('[aria-selected="true"]') ??
      (added ? (strip.lastElementChild as HTMLElement | null) : null);
    if (!shown) return;
    // Sideways in the strip only: the page around it never moves.
    const start = shown.offsetLeft - strip.offsetLeft;
    const end = start + shown.offsetWidth;
    if (start < strip.scrollLeft) strip.scrollLeft = start;
    else if (end > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = end - strip.clientWidth;
    }
  }, [value, tabs.length]);
  const bar = [
    styles.bar,
    variant === 'underline' && styles.line,
    variant === 'status' && styles.status,
    flush && styles.flush,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(target)} className={bar}>
      <div ref={list} className={styles.tabs} role="tablist" aria-label={label}>
        {tabs.map((tab) => {
          const on = tab.value === value;
          return (
            <button
              {...testAttrs(testPart(target, tab.value))}
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={on}
              className={on ? `${styles.tab} ${styles.on}` : styles.tab}
              // A click switches tabs without taking focus (no ring);
              // the keyboard still reaches them.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChange(tab.value)}
              title={tab.title}
              onAuxClick={
                onTabClose
                  ? (event) => {
                      if (event.button === 1) onTabClose(tab.value);
                    }
                  : undefined
              }
              onContextMenu={
                onTabMenu
                  ? (event) => {
                      event.preventDefault();
                      onTabMenu(tab.value, {
                        x: event.clientX,
                        y: event.clientY,
                      });
                    }
                  : undefined
              }
              onKeyDown={
                onTabMenu
                  ? (event) => {
                      if (event.key !== 'F10' || !event.shiftKey) return;
                      event.preventDefault();
                      const box = event.currentTarget.getBoundingClientRect();
                      onTabMenu(tab.value, { x: box.left, y: box.top });
                    }
                  : undefined
              }
            >
              {tab.lead}
              <span className={styles.label}>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  {...testAttrs(testPart(target, `${tab.value}-count`))}
                  className={styles.count}
                >
                  {tab.count}
                </span>
              )}
              {tab.dot && <span className={styles.dot} aria-label="New" />}
            </button>
          );
        })}
      </div>
      {end && <div className={styles.end}>{end}</div>}
    </div>
  );
}
