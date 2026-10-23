import { FoldButton, Prose, ProseCodeBlock, Text } from '../primitives';
import type { TurnCallView } from '../view/assistantShape';
import styles from './TurnCallsPresenter.module.css';

/**
 * The tools an answer called, a folding row each (`› Searching issues for
 * blocked · 0.3s`): open, the tool with its input, then what it returned.
 * `summary` folds the whole list behind one row (a finished answer's
 * `› 3 tool calls · 12s`); without it the rows show (the turn running).
 */
export function TurnCallsPresenter({
  calls,
  summary,
  open,
  openIds,
  onToggle,
  onToggleCall,
}: {
  calls: TurnCallView[];
  summary?: { label: string; detail?: string };
  /** The list is unfolded (with `summary`). */
  open: boolean;
  openIds: ReadonlySet<string>;
  onToggle: () => void;
  onToggleCall: (id: string) => void;
}) {
  const list = (
    <div className={styles.calls}>
      {calls.map((call) => {
        const expanded = openIds.has(call.id);
        return (
          <div key={call.id} className={styles.call}>
            <FoldButton
              expanded={expanded}
              detail={call.detail || undefined}
              onToggle={() => onToggleCall(call.id)}
            >
              {call.label}
            </FoldButton>
            {expanded && (
              <div className={styles.body}>
                <Prose>
                  <ProseCodeBlock language="json">{call.input}</ProseCodeBlock>
                  {call.output !== undefined && (
                    <ProseCodeBlock>{call.output || '(empty)'}</ProseCodeBlock>
                  )}
                </Prose>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
  if (!summary) return list;
  // Nothing called: only how long it took.
  if (calls.length === 0) return <Text variant="age">{summary.detail}</Text>;
  return (
    <div className={styles.calls}>
      <FoldButton expanded={open} detail={summary.detail} onToggle={onToggle}>
        {summary.label}
      </FoldButton>
      {open && <div className={styles.nested}>{list}</div>}
    </div>
  );
}
