import type { StatusKind } from '../../shared/workflow';
import { testAttrs, type TestId } from './testId';
import styles from './StatusIcon.module.css';

const LABEL: Record<StatusKind, string> = {
  todo: 'To do',
  inProgress: 'In progress',
  inReview: 'In review',
  inQA: 'In QA',
  ready: 'Ready',
  changesRequested: 'Changes requested',
  failedQA: 'Failed QA',
};

/** 14px status glyph; its colour follows the status meaning. */
export function StatusIcon({
  testId,
  kind,
  label,
}: {
  testId?: TestId;
  kind: StatusKind;
  /** The status's own name (Jira's "Ready to test - DEV"), as its tooltip. */
  label?: string;
}) {
  const ring = <circle cx="7" cy="7" r="5.5" className={styles.ring} />;
  return (
    <svg
      {...testAttrs(testId, 'status-icon')}
      data-status={kind}
      viewBox="0 0 14 14"
      role="img"
      aria-label={label ?? LABEL[kind]}
      className={`${styles.icon} ${styles[kind]}`}
    >
      {label && <title>{label}</title>}
      {kind === 'todo' && ring}
      {kind === 'inProgress' && (
        <>
          {ring}
          <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" className={styles.fill} />
        </>
      )}
      {(kind === 'inReview' || kind === 'inQA') && (
        <>
          {ring}
          <path d="M7 3.5a3.5 3.5 0 1 1-3.5 3.5H7z" className={styles.fill} />
        </>
      )}
      {kind === 'ready' && (
        <>
          <circle cx="7" cy="7" r="6.25" className={styles.fill} />
          <path d="m4.3 7.2 1.8 1.8 3.6-3.8" className={styles.check} />
        </>
      )}
      {(kind === 'changesRequested' || kind === 'failedQA') && (
        <>
          <circle cx="7" cy="7" r="6.25" className={styles.fill} />
          <path d="M7 3.8v3.6" className={styles.bang} />
          <circle cx="7" cy="9.9" r=".95" className={styles.dot} />
        </>
      )}
    </svg>
  );
}
