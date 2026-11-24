import { InlineInput, testPart } from '../primitives';
import type { FieldView } from '../view-models/issueRail';

/** A field edited in place: Enter saves, Esc puts it back, leaving saves. */
export function FieldEditorPresenter({
  field,
  testId,
  editing,
}: {
  field: string;
  /** The field's row's test id: the input's is `<it>-input`. */
  testId: string;
  editing: NonNullable<FieldView['editing']>;
}) {
  return (
    <InlineInput
      testId={testPart(testId, 'input')}
      label={field}
      value={editing.value}
      type={editing.type}
      placeholder={editing.placeholder}
      autoFocus
      onChange={editing.onChange}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          editing.onCommit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          editing.onCancel();
        }
      }}
      onBlur={editing.onCommit}
    />
  );
}
