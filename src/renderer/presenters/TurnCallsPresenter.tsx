import {
  Button,
  FoldButton,
  Prose,
  ProseCodeBlock,
  SpanBar,
  Text,
} from '../primitives';
import type {
  CaptureActions,
  CaptureTileView,
  TurnCallView,
} from '../view-models/conversationEntries';
import { CallResultPartPresenter } from './CallResultPartPresenter';
import { CaptureTilePresenter } from './CaptureTilePresenter';
import styles from './TurnCallsPresenter.module.css';

/**
 * The tools an answer called, a folding row each (`› Searching issues for
 * blocked · 0.3s`): open, its input in a line, then what it returned
 * readable (values, rows, text), or with Raw the JSON; once answered, a
 * bar beside each shows when it ran in the answer's time (a waterfall:
 * what ran long, what ran together). `summary` folds
 * the whole list behind one row (a finished answer's `› 3 tool calls ·
 * 12s`); without it the rows show (the turn running).
 */
export function TurnCallsPresenter({
  calls,
  summary,
  open,
  openIds,
  rawIds,
  onToggle,
  onToggleCall,
  onToggleRaw,
  captures,
  ...actions
}: CaptureActions & {
  calls: TurnCallView[];
  /** The captures the calls kept: shown under the folded row too. */
  captures: CaptureTileView[];
  summary?: { label: string; detail?: string };
  /** The list is unfolded (with `summary`). */
  open: boolean;
  openIds: ReadonlySet<string>;
  /** Calls shown as raw JSON. */
  rawIds: ReadonlySet<string>;
  onToggle: () => void;
  onToggleCall: (id: string) => void;
  onToggleRaw: (id: string) => void;
}) {
  const list = (
    <div className={styles.calls}>
      {calls.map((call) => {
        const expanded = openIds.has(call.id);
        const raw = rawIds.has(call.id);
        return (
          <div
            data-testid="turn-call"
            data-call-id={call.id}
            key={call.id}
            className={styles.call}
          >
            <div className={styles.head}>
              <FoldButton
                testId="turn-call-fold"
                expanded={expanded}
                detail={call.detail || undefined}
                onToggle={() => onToggleCall(call.id)}
              >
                {call.label}
              </FoldButton>
              {call.span && (
                <SpanBar
                  testId="turn-call-span"
                  from={call.span.from}
                  to={call.span.to}
                  tone={call.span.tone}
                  label={call.span.label}
                />
              )}
            </div>
            {expanded && (
              <div className={styles.body}>
                {call.args && (
                  <Text testId="turn-call-args" variant="detailFaint">
                    {call.args}
                  </Text>
                )}
                {raw ? (
                  <Prose testId="turn-call-raw-output">
                    <ProseCodeBlock language="json">
                      {call.input}
                    </ProseCodeBlock>
                    {call.output !== undefined && (
                      <ProseCodeBlock>
                        {call.output || '(empty)'}
                      </ProseCodeBlock>
                    )}
                  </Prose>
                ) : (
                  call.result?.map((part, index) => (
                    <CallResultPartPresenter
                      key={index}
                      part={part}
                      actions={actions}
                    />
                  ))
                )}
                {!call.running && (
                  <span className={styles.raw}>
                    <Button
                      testId="turn-call-raw"
                      size="xs"
                      variant="flat"
                      onClick={() => onToggleRaw(call.id)}
                    >
                      {raw ? 'Readable' : 'Raw'}
                    </Button>
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
  if (!summary) return list;
  // Nothing called: only how long it took.
  if (calls.length === 0)
    return (
      <Text testId="turn-calls-summary-detail" variant="age">
        {summary.detail}
      </Text>
    );
  return (
    <div className={styles.calls}>
      <FoldButton
        testId="turn-calls-summary"
        expanded={open}
        detail={summary.detail}
        onToggle={onToggle}
      >
        {summary.label}
      </FoldButton>
      {open && <div className={styles.nested}>{list}</div>}
      {!open && captures.length > 0 && (
        <div className={styles.captures}>
          {captures.map((capture) => (
            <CaptureTilePresenter
              key={capture.id}
              capture={capture}
              actions={actions}
            />
          ))}
        </div>
      )}
    </div>
  );
}
