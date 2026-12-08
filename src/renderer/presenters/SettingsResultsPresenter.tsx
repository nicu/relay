import { NavRow, Text } from '../primitives';
import type { SettingsResult } from '../view-models/settingsPage';
import styles from './SettingsResultsPresenter.module.css';

/**
 * The settings sidebar while searching (Linear's): each section found,
 * with its matching groups and rows under its label; one picked goes
 * there. `activeKey`: the result picked, or under the search's arrows.
 */
export function SettingsResultsPresenter({
  results,
  activeKey,
  empty,
  onPick,
}: {
  results: SettingsResult[];
  activeKey?: string;
  /** Shown when nothing matched. */
  empty: string;
  onPick: (result: SettingsResult) => void;
}) {
  if (results.length === 0) {
    return (
      <div className={styles.empty}>
        <Text testId="settings-results-empty" variant="detailMuted">
          {empty}
        </Text>
      </div>
    );
  }
  return (
    <div data-testid="settings-results" className={styles.results}>
      {results.map((result) => (
        <div
          key={result.key}
          className={result.kind === 'section' ? styles.section : undefined}
        >
          <NavRow
            testId={{
              id: 'settings-result',
              'data-result-kind': result.kind,
              'data-section-id': result.section,
              ...(result.row ? { 'data-row-id': result.row } : {}),
            }}
            icon={result.icon}
            label={result.label}
            active={result.key === activeKey}
            onSelect={() => onPick(result)}
          />
        </div>
      ))}
    </div>
  );
}
