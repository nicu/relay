import { Fragment } from 'react';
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
import styles from './DryRunOutcomesPresenter.module.css';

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
  /** Shown above its rows when several rules matched. */
  ruleName?: string;
  /** "all 4 conditions". */
  match?: string;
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

/** "Why it matched" (each condition, ✓/✗ and the value seen) and "What it would do". */
export function DryRunOutcomesPresenter({
  outcomes,
}: {
  outcomes: OutcomeView[];
}) {
  const many = outcomes.length > 1;
  return (
    <>
      <div className={styles.section}>
        <span className={styles.heading}>
          <Text variant="sideHeading">Why it matched</Text>
          {!many && outcomes[0]?.match && (
            <Text variant="age">{outcomes[0].match}</Text>
          )}
        </span>
        {outcomes.map((outcome) => (
          <Fragment key={outcome.ruleId}>
            {many && (
              <span className={styles.rule}>
                <Text variant="groupTitle">{outcome.ruleName}</Text>
                {outcome.match && <Text variant="age">{outcome.match}</Text>}
              </span>
            )}
            {outcome.conditions.map((trace, index) => (
              <Trace key={index} trace={trace} level={0} />
            ))}
          </Fragment>
        ))}
      </div>
      <div className={styles.section}>
        <span className={styles.heading}>
          <Text variant="sideHeading">What it would do</Text>
        </span>
        {outcomes.flatMap((outcome) =>
          outcome.actions.map((action, index) => (
            <OutcomeRow
              key={`${outcome.ruleId}:${index}`}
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
          )),
        )}
      </div>
    </>
  );
}
