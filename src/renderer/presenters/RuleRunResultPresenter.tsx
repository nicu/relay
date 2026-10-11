import type { ConditionTrace, RunResult } from '../../shared/rules/run';
import { summaryText } from '../../shared/rules/run';
import {
  Button,
  Dialog,
  Divider,
  IssueLink,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import { isIssueKey } from './LinkedTextPresenter';
import styles from './RuleRunResultPresenter.module.css';

const STATUS_LABELS = {
  would_run: 'would run',
  done: 'done',
  asks_first: 'asks first',
  skipped: 'skipped',
  failed: 'failed',
} as const;

interface RuleRunResultPresenterProps {
  title: string;
  /** Null while the run is in progress. */
  result: RunResult | null;
  error?: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onClose: () => void;
}

function Trace({ trace }: { trace: ConditionTrace }) {
  return (
    <div className={styles.traceGroup}>
      <span className={styles.trace}>
        <ToneIcon
          name={trace.ok ? 'check' : 'close'}
          tone={trace.ok ? 'ok' : 'bad'}
          size="sm"
        />
        <Text variant="detail">{trace.label}</Text>
        {trace.seen && <Text variant="code">{`saw ${trace.seen}`}</Text>}
      </span>
      {trace.rows && (
        <div className={styles.nested}>
          {trace.rows.map((row, index) => (
            <Trace key={index} trace={row} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A dry run's result: per subject, the rules that matched and why. */
export function RuleRunResultPresenter({
  title,
  result,
  error,
  linkFor,
  onClose,
}: RuleRunResultPresenterProps) {
  const subjects = result?.subjects.filter((s) => s.rules.length > 0) ?? [];
  return (
    <Dialog
      title={title}
      meta={result ? summaryText(result.summary) : undefined}
      onDismiss={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {error ? (
        <Text variant="error">{error}</Text>
      ) : !result ? (
        <Text variant="detailMuted">Running…</Text>
      ) : subjects.length === 0 ? (
        <Text variant="detailMuted">
          No rule matched anything. Nothing would change.
        </Text>
      ) : (
        subjects.map((subject, index) => (
          <section
            key={`${subject.subject}:${subject.eventId ?? ''}`}
            className={styles.subject}
          >
            {index > 0 && <Divider />}
            <span className={styles.subjectHead}>
              <Text variant="issueKey">
                {isIssueKey(subject.subject) ? (
                  <IssueLink
                    issueKey={subject.subject}
                    {...linkFor(subject.subject)}
                  />
                ) : (
                  subject.subject
                )}
              </Text>
              <Text variant="detail" truncate>
                {subject.title}
              </Text>
              {subject.level && (
                <span className={styles.level}>
                  <Text variant="status">
                    {subject.level === 'needs_me' ? 'Needs me' : 'Hidden'}
                  </Text>
                </span>
              )}
            </span>
            {subject.rules.map((rule) => (
              <div key={rule.ruleId} className={styles.rule}>
                <Text variant="groupTitle">{rule.ruleName}</Text>
                {rule.conditions.map((trace, index) => (
                  <Trace key={index} trace={trace} />
                ))}
                {rule.actions.map((action, index) => (
                  <span key={index} className={styles.action}>
                    <Text variant="detail">{action.label}</Text>
                    <Text variant="status">{STATUS_LABELS[action.status]}</Text>
                    {action.reason && (
                      <Text variant="detailMuted">{action.reason}</Text>
                    )}
                  </span>
                ))}
              </div>
            ))}
          </section>
        ))
      )}
    </Dialog>
  );
}
