import {
  Button,
  FoldButton,
  Prose,
  ProseCodeBlock,
  SpanBar,
  Text,
} from '../primitives';
import type { CallValueView, TurnCallView } from '../view/assistantShape';
import styles from './TurnCallsPresenter.module.css';

/** What a tool returned, readable: values, a list's rows, or text. */
function ResultPart({ part }: { part: CallValueView }) {
  switch (part.kind) {
    case 'fields':
      return (
        <dl className={styles.fields}>
          {part.fields.map((field) => (
            <div key={field.name} className={styles.field}>
              <dt>
                <Text variant="detailFaint">{field.name}</Text>
              </dt>
              <dd>
                <Text variant="detail">{field.value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      );
    case 'rows':
      return (
        <div className={styles.list}>
          <Text variant="detailFaint">{part.title}</Text>
          <ul className={styles.rows}>
            {part.rows.map((row, index) => (
              <li key={index} className={styles.row}>
                {row.lead && <Text variant="issueKey">{row.lead}</Text>}
                {row.text && (
                  <Text variant="detail" truncate>
                    {row.text}
                  </Text>
                )}
                {row.meta && (
                  <span className={styles.meta}>
                    <Text variant="age" truncate>
                      {row.meta}
                    </Text>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {part.more > 0 && (
            <Text variant="detailFaint">{`+${part.more} more`}</Text>
          )}
        </div>
      );
    case 'empty':
      return <Text variant="detailMuted">{part.text}</Text>;
    case 'text':
      return (
        <Prose>
          <ProseCodeBlock>{part.text || '(empty)'}</ProseCodeBlock>
        </Prose>
      );
  }
}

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
}: {
  calls: TurnCallView[];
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
          <div key={call.id} className={styles.call}>
            <div className={styles.head}>
              <FoldButton
                expanded={expanded}
                detail={call.detail || undefined}
                onToggle={() => onToggleCall(call.id)}
              >
                {call.label}
              </FoldButton>
              {call.span && (
                <SpanBar
                  from={call.span.from}
                  to={call.span.to}
                  tone={call.failed ? 'bad' : 'sel'}
                  label={`${call.label}: ${call.detail}`}
                />
              )}
            </div>
            {expanded && (
              <div className={styles.body}>
                {call.args && <Text variant="detailFaint">{call.args}</Text>}
                {raw ? (
                  <Prose>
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
                    <ResultPart key={index} part={part} />
                  ))
                )}
                {!call.running && (
                  <span className={styles.raw}>
                    <Button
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
