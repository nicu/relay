import type { FieldStatus } from '../../shared/field-suggestions';
import { RailItem, StatePill } from '../primitives';

/**
 * A text field's line: its name, then `has text`, `Andrei · 2d`, `empty`,
 * or a `✦ Suggestion` tag while one waits for review.
 */
export function FieldStateRowPresenter({
  field,
  focused,
}: {
  field: FieldStatus;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'field-state-row', 'data-field': field.field }}
      label={field.name}
      meta={field.note}
      pill={
        field.state === 'suggestion' && (
          <StatePill
            testId="field-state-row-suggestion"
            tone="sel"
            icon="sparkle"
          >
            Suggestion
          </StatePill>
        )
      }
      interactive
      focused={focused}
    />
  );
}
