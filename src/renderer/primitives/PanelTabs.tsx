import type { ReactNode } from 'react';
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
}

interface PanelTabsProps<V extends string> {
  testId?: TestId;
  tabs: readonly PanelTab<V>[];
  value: V;
  label: string;
  /** `segmented` pills (panels) or an `underline` switch (the issue page). */
  variant?: 'segmented' | 'underline';
  /**
   * In a box with no side padding of its own (the epic page, whose list runs
   * edge to edge): the bar keeps the `--panel-pad-x` inset without bleeding
   * out of it.
   */
  flush?: boolean;
  /** Controls at the bar's far end (a thread's sort order). */
  end?: ReactNode;
  onChange: (value: V) => void;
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
}: PanelTabsProps<V>) {
  const target = testId ?? deriveTestId('tabs', label);
  const bar = [
    styles.bar,
    variant === 'underline' && styles.line,
    flush && styles.flush,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(target)} className={bar}>
      <div className={styles.tabs} role="tablist" aria-label={label}>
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
            >
              {tab.lead}
              {tab.label}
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
