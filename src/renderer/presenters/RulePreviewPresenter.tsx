import type { ReactNode } from 'react';
import {
  GhostButton,
  Loader,
  Text,
  type IssueLinkActions,
} from '../primitives';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';
import { RuleVerdictPresenter, type VerdictView } from './RuleVerdictPresenter';
import styles from './RulePreviewPresenter.module.css';

export interface PreviewExampleView {
  verdict: VerdictView;
  keyLink?: IssueLinkActions & { href: string };
}

/**
 * The rule editor's Preview (docs/rules.md › Preview), under Options: the
 * examples built from its conditions, what it caught in the last 30 days
 * (`recent`, a list of rows), and Test a change….
 */
export function RulePreviewPresenter({
  loading,
  error,
  examples,
  recentCount,
  recent,
  onTest,
}: {
  /** Nothing to show yet: the loader. */
  loading: boolean;
  /** Why the preview couldn't be worked out (it keeps the last one shown). */
  error?: string;
  examples: PreviewExampleView[];
  /** Matches in the last 30 days; absent until the preview is in. */
  recentCount?: number;
  recent: ReactNode;
  onTest: () => void;
}) {
  return (
    <RuleEditorSectionPresenter
      title="Preview"
      accessory={
        <GhostButton label="Test a change…" popup="dialog" onClick={onTest} />
      }
    >
      {loading && <Loader size="inline" label="Working it out" />}
      {error && (
        <Text variant="detailMuted">Couldn’t preview this rule: {error}</Text>
      )}
      {examples.length > 0 && (
        <div className={styles.examples}>
          {examples.map((example) => (
            <RuleVerdictPresenter
              key={example.verdict.key}
              verdict={example.verdict}
              keyLink={example.keyLink}
            />
          ))}
        </div>
      )}
      {recentCount !== undefined && (
        <div className={styles.recent}>
          <span className={styles.heading}>
            <Text variant="groupTitle">Last 30 days</Text>
            {recentCount > 0 && (
              <Text variant="age">
                {recentCount === 1
                  ? 'Would have caught 1 change'
                  : `Would have caught ${recentCount} changes`}
              </Text>
            )}
          </span>
          {recentCount > 0 ? (
            recent
          ) : (
            <Text variant="detailMuted">Nothing in the last 30 days</Text>
          )}
        </div>
      )}
    </RuleEditorSectionPresenter>
  );
}
