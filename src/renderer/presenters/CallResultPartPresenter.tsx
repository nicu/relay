import { Prose, ProseCodeBlock, Text } from '../primitives';
import type {
  CallPartView,
  CaptureActions,
} from '../view-models/conversationEntries';
import { CaptureTilePresenter } from './CaptureTilePresenter';
import styles from './CallResultPartPresenter.module.css';

/** What a tool returned, readable: values, a list's rows, text, a picture. */
export function CallResultPartPresenter({
  part,
  actions,
}: {
  part: CallPartView;
  actions: CaptureActions;
}) {
  switch (part.kind) {
    case 'capture':
      return <CaptureTilePresenter capture={part.tile} actions={actions} />;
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
