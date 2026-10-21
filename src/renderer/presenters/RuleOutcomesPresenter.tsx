import {
  OutcomeDetail,
  OutcomeLabel,
  OutcomeRow,
  OutcomeStatus,
  RuleActionIcon,
  SeenValue,
  Text,
  ToneIcon,
  type IconName,
  type RuleActionTone,
} from '../primitives';
import styles from './RuleOutcomesPresenter.module.css';

export interface TraceView {
  label: string;
  ok: boolean;
  seen: string;
  rows?: TraceView[];
}

export interface OutcomeActionView {
  icon: IconName;
  tone: RuleActionTone;
  label: string;
  /** "would run", "asks first", "skipped". */
  status: string;
  /** Why it's skipped or failed ("Already happened, no notification"). */
  reason?: string;
  statusTone: 'muted' | 'info' | 'ok' | 'bad';
}

export interface OutcomeView {
  ruleId: string;
  ruleName: string;
  matched: boolean;
  /** "all 4 conditions", "no match". */
  match: string;
  /** It matched and stops the rules below. */
  stop: boolean;
  conditions: TraceView[];
  actions: OutcomeActionView[];
}

function Trace({ trace, level }: { trace: TraceView; level: number }) {
  return (
    <>
      <OutcomeRow
        level={level}
        lead={
          <ToneIcon
            name={trace.ok ? 'check' : 'close'}
            tone={trace.ok ? 'ok' : 'bad'}
            size="sm"
          />
        }
        end={trace.seen ? <SeenValue>{trace.seen}</SeenValue> : undefined}
      >
        <OutcomeLabel>{trace.label}</OutcomeLabel>
      </OutcomeRow>
      {trace.rows?.map((row, index) => (
        <Trace key={index} trace={row} level={level + 1} />
      ))}
    </>
  );
}

/**
 * Every rule in list order: whether it matched, each condition ✓ / ✗ with
 * the value seen, Stop, and the actions it would take.
 */
export function RuleOutcomesPresenter({
  outcomes,
}: {
  outcomes: OutcomeView[];
}) {
  return (
    <div className={styles.rules}>
      {outcomes.map((outcome) => (
        <div key={outcome.ruleId} className={styles.rule}>
          <span className={styles.heading}>
            <Text variant="groupTitle">{outcome.ruleName}</Text>
            <Text variant="age">{outcome.match}</Text>
            {outcome.stop && (
              <span className={styles.stop}>
                <OutcomeStatus tone="muted">Stop</OutcomeStatus>
              </span>
            )}
          </span>
          {outcome.conditions.map((trace, index) => (
            <Trace key={index} trace={trace} level={0} />
          ))}
          {outcome.actions.map((action, index) => (
            <OutcomeRow
              key={index}
              lead={<RuleActionIcon tone={action.tone} icon={action.icon} />}
              end={
                <OutcomeStatus tone={action.statusTone}>
                  {action.status}
                </OutcomeStatus>
              }
            >
              <OutcomeDetail>{action.label}</OutcomeDetail>
              {action.reason && (
                <span className={styles.reason}>
                  <Text variant="age">{action.reason}</Text>
                </span>
              )}
            </OutcomeRow>
          ))}
        </div>
      ))}
    </div>
  );
}
