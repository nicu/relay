import {
  AttachmentTile,
  Button,
  FoldButton,
  Prose,
  ProseCodeBlock,
  SpanBar,
  Text,
} from '../primitives';
import type { CallValue } from '../../shared/assistant-turns';
import { captureUrl } from '../../shared/captures';
import type {
  CaptureTileView,
  TurnCallView,
} from '../view-models/conversationEntries';
import styles from './TurnCallsPresenter.module.css';

/** What a capture does: open it, and its menu (copy, show the file). */
export interface CaptureActions {
  onOpenCapture: (capture: CaptureTileView) => void;
  onCaptureMenu: (
    capture: CaptureTileView,
    at?: { x: number; y: number },
  ) => void;
}

/**
 * A capture Relay kept, as the attachments' tile: a screenshot's picture,
 * or a recording's or a video's file and its line.
 */
function CaptureTile({
  capture,
  actions,
}: {
  capture: CaptureTileView;
  actions: CaptureActions;
}) {
  return (
    <AttachmentTile
      testId="turn-call-capture"
      name={
        capture.video
          ? 'Video'
          : capture.recording
            ? 'Network log'
            : 'Screenshot'
      }
      meta={capture.video ?? capture.recording ?? 'On this computer'}
      {...(capture.recording || capture.video
        ? {}
        : { src: captureUrl(capture.id) })}
      video={!!capture.video}
      title={
        capture.video
          ? 'Open the video'
          : capture.recording
            ? 'Open the HAR'
            : 'Open the screenshot'
      }
      onOpen={() => actions.onOpenCapture(capture)}
      onMenu={(at) => actions.onCaptureMenu(capture, at)}
    />
  );
}

/** What a tool returned, readable: values, a list's rows, text, a picture. */
function ResultPart({
  part,
  actions,
}: {
  part: CallValue;
  actions: CaptureActions;
}) {
  switch (part.kind) {
    case 'capture':
      return (
        <CaptureTile
          capture={{
            id: part.id,
            ...(part.recording ? { recording: part.recording } : {}),
            ...(part.video ? { video: part.video } : {}),
          }}
          actions={actions}
        />
      );
    case 'fields':
      return (
        <dl className={styles.fields}>
          {part.fields.map((field) => (
            <div
              data-testid="turn-call-field"
              data-field-name={field.name}
              key={field.name}
              className={styles.field}
            >
              <dt>
                <Text testId="turn-call-field-name" variant="detailFaint">
                  {field.name}
                </Text>
              </dt>
              <dd>
                <Text testId="turn-call-field-value" variant="detail">
                  {field.value}
                </Text>
              </dd>
            </div>
          ))}
        </dl>
      );
    case 'rows':
      return (
        <div className={styles.list}>
          <Text testId="turn-call-rows-title" variant="detailFaint">
            {part.title}
          </Text>
          <ul className={styles.rows}>
            {part.rows.map((row, index) => (
              <li
                data-testid="turn-call-row"
                key={index}
                className={styles.row}
              >
                {row.lead && (
                  <Text testId="turn-call-row-lead" variant="issueKey">
                    {row.lead}
                  </Text>
                )}
                {row.text && (
                  <Text testId="turn-call-row-text" variant="detail" truncate>
                    {row.text}
                  </Text>
                )}
                {row.meta && (
                  <span className={styles.meta}>
                    <Text testId="turn-call-row-meta" variant="age" truncate>
                      {row.meta}
                    </Text>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {part.more > 0 && (
            <Text
              testId="turn-call-rows-more"
              variant="detailFaint"
            >{`+${part.more} more`}</Text>
          )}
        </div>
      );
    case 'empty':
      return (
        <Text testId="turn-call-empty" variant="detailMuted">
          {part.text}
        </Text>
      );
    case 'text':
      return (
        <Prose testId="turn-call-text">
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
                    <ResultPart key={index} part={part} actions={actions} />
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
            <CaptureTile key={capture.id} capture={capture} actions={actions} />
          ))}
        </div>
      )}
    </div>
  );
}
