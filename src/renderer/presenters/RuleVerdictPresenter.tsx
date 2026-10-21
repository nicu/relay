import {
  OutcomeRow,
  RuleActionIcon,
  Text,
  ToneIcon,
  type IconName,
  type IssueLinkActions,
  type RuleActionTone,
} from '../primitives';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './RuleVerdictPresenter.module.css';

/** An action's coloured square: where a change lands, or Notify. */
export interface VerdictMark {
  icon: IconName;
  tone: RuleActionTone;
}

export interface VerdictView {
  key: string;
  /** The rule matched it. */
  matched: boolean;
  /** The change as Inbox words it, or the state or day. */
  text: string;
  issueKey?: string;
  /** ISO day, for day rules. */
  day?: string;
  /** On the made-up example issue. */
  madeUp: boolean;
  /** The condition that decided ("Changed by is not me"). */
  decidedBy?: string;
  /** Where it lands with every rule ("Inbox"); absent for states and days. */
  level?: string;
  levelMark?: VerdictMark;
  /** The rule that set the level. */
  levelRule?: string;
  notifies: boolean;
  notifyMark: VerdictMark;
  /** What other rules did ("Also reaches Inbox via …"). */
  notes: string[];
}

/**
 * One change and what the rules make of it: ✓ / ✗ for this rule with the
 * condition that decided, then where it lands across every rule (the level,
 * the rule that set it, Notify) and what else touched it. The editor's
 * Preview lists its examples with it; Test a change… heads its verdict.
 */
export function RuleVerdictPresenter({
  verdict,
  keyLink,
}: {
  verdict: VerdictView;
  /** The stored issue's key as a link (not for the example issue). */
  keyLink?: IssueLinkActions & { href: string };
}) {
  const marks = (verdict.levelMark || verdict.notifies) && (
    <span className={styles.marks}>
      {verdict.levelMark && <RuleActionIcon {...verdict.levelMark} />}
      {verdict.notifies && <RuleActionIcon {...verdict.notifyMark} />}
    </span>
  );
  return (
    <OutcomeRow
      lead={
        <ToneIcon
          name={verdict.matched ? 'check' : 'close'}
          tone={verdict.matched ? 'ok' : 'bad'}
          size="sm"
        />
      }
      end={marks || undefined}
    >
      <span className={styles.lines}>
        {(verdict.issueKey || verdict.day) && (
          <span className={styles.subject}>
            {verdict.issueKey && (
              <IssueKeyPresenter
                issueKey={verdict.issueKey}
                keyLink={verdict.madeUp ? undefined : keyLink}
              />
            )}
            {verdict.madeUp && <Text variant="detailFaint">Example issue</Text>}
            {verdict.day && <Text variant="detailFaint">{verdict.day}</Text>}
          </span>
        )}
        <Text variant="detail">{verdict.text}</Text>
        {verdict.decidedBy && (
          <Text variant="detailMuted">{verdict.decidedBy}</Text>
        )}
        {verdict.level && (
          <Text variant="detailMuted">
            {[
              verdict.level,
              verdict.levelRule,
              verdict.notifies ? 'Notify' : undefined,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}
        {verdict.notes.map((note) => (
          <Text key={note} variant="detailFaint">
            {note}
          </Text>
        ))}
      </span>
    </OutcomeRow>
  );
}
