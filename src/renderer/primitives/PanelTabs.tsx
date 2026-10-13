import styles from './PanelTabs.module.css';

export interface PanelTab<V extends string> {
  value: V;
  label: string;
  /** Shown quietly after the label. */
  count?: number;
  /** Something new by someone else: a small accent dot. */
  dot?: boolean;
}

interface PanelTabsProps<V extends string> {
  tabs: readonly PanelTab<V>[];
  value: V;
  label: string;
  /** `segmented` pills (panels) or an `underline` switch (the issue page). */
  variant?: 'segmented' | 'underline';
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
  onChange,
}: PanelTabsProps<V>) {
  const bar =
    variant === 'underline' ? `${styles.bar} ${styles.line}` : styles.bar;
  return (
    <div className={bar} role="tablist" aria-label={label}>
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
            {tab.label}
            {tab.count !== undefined && (
              <span className={styles.count}>{tab.count}</span>
            )}
            {tab.dot && <span className={styles.dot} aria-label="New" />}
          </button>
        );
      })}
    </div>
  );
}
