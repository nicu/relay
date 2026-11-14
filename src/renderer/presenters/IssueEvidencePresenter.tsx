import type { ReactNode } from 'react';
import { Button, Notice, RailHint, RailSection, Text } from '../primitives';
import styles from './IssueRailPresenter.module.css';

/**
 * Evidence on an issue's code (docs/plans/product-knowledge.md › 10), in
 * the rail, or under the description in the issue panel (`panel`, as Code
 * is there): a section with its rows and, under them, what to do.
 */
function EvidenceSection({
  testId,
  title,
  count,
  panel,
  children,
}: {
  testId: string;
  title: string;
  count?: number;
  panel?: boolean;
  children: ReactNode;
}) {
  if (panel) {
    return (
      <section data-testid={testId} className={styles.related}>
        <span className={styles.relatedHeading}>
          <Text testId={`${testId}-title`} variant="heading">
            {title}
          </Text>
          {count !== undefined && (
            <Text testId={`${testId}-count`} variant="count">
              {count}
            </Text>
          )}
        </span>
        {children}
      </section>
    );
  }
  return (
    <RailSection testId={testId} title={title} count={count}>
      {children}
    </RailSection>
  );
}

/**
 * A possible regression: the closed issue it may be a regression of, why
 * (same component and files, shipped just before), Link and Not related.
 */
export function PossibleRegressionPresenter({
  row,
  text,
  linkLabel,
  onLink,
  onDismiss,
  panel,
}: {
  /** The closed issue, as a row (opens it). */
  row: ReactNode;
  /** The evidence, as one sentence. */
  text: string;
  linkLabel: string;
  onLink: () => void;
  onDismiss: () => void;
  panel?: boolean;
}) {
  return (
    <EvidenceSection
      testId="issue-regression"
      title="Possible regression"
      panel={panel}
    >
      {row}
      <Notice
        testId="issue-regression-evidence"
        icon="warning"
        tone="warning"
        actions={
          <>
            <Button
              testId="issue-regression-link"
              size="xs"
              variant="primary"
              onClick={onLink}
            >
              {linkLabel}
            </Button>
            <Button
              testId="issue-regression-dismiss"
              size="xs"
              variant="flat"
              onClick={onDismiss}
            >
              Not related
            </Button>
          </>
        }
      >
        {text}
      </Notice>
    </EvidenceSection>
  );
}

/**
 * The closed work an issue's commits may affect: the closed issues that
 * changed the same files, newest first; Copy retest list, Comment for QA….
 */
export function ClosedWorkPresenter({
  count,
  commits,
  list,
  onCopy,
  onComment,
  panel,
}: {
  count: number;
  /** Its commits, as the hint names them: `commit 4c9a1e0`. */
  commits: string;
  list: ReactNode;
  onCopy: () => void;
  onComment: () => void;
  panel?: boolean;
}) {
  return (
    <EvidenceSection
      testId="issue-closed-work"
      title="May affect closed work"
      count={count}
      panel={panel}
    >
      <RailHint testId="issue-closed-work-hint">
        <Text variant="meta">
          {`Closed issues that changed the same files as its ${commits}, newest first.`}
        </Text>
      </RailHint>
      {list}
      <span className={styles.relatedHeading}>
        <Button testId="issue-closed-work-copy" size="xs" onClick={onCopy}>
          Copy retest list
        </Button>
        <Button
          testId="issue-closed-work-comment"
          size="xs"
          variant="flat"
          onClick={onComment}
        >
          Comment for QA…
        </Button>
      </span>
    </EvidenceSection>
  );
}
