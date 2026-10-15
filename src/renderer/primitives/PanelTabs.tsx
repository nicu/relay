import type { ReactNode } from 'react';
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
  tabs: readonly PanelTab<V>[];
  value: V;
  label: string;
  /** `segmented` pills (panels) or an `underline` switch (the issue page). */
  variant?: 'segmented' | 'underline';
  /**
   * Inside a header bar, among its buttons (the epic page's `Epic | KEY`
   * switch): the pills alone, not a bar of their own.
   */
  inline?: boolean;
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
  tabs,
  value,
  label,
  variant = 'segmented',
  flush,
  inline,
  end,
  onChange,
}: PanelTabsProps<V>) {
  const bar = [
    styles.bar,
    variant === 'underline' && styles.line,
    flush && styles.flush,
    inline && styles.inline,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={bar}>
      <div className={styles.tabs} role="tablist" aria-label={label}>
        {tabs.map((tab) => {
          const on = tab.value === value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={on}
              className={on ? `${styles.tab} ${styles.on}` : styles.tab}
              onClick={() => onChange(tab.value)}
            >
              {tab.lead}
              {tab.label}
              {tab.count !== undefined && (
                <span className={styles.count}>{tab.count}</span>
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
