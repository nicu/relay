import {
  Avatar,
  PropDotMark,
  RailFieldText,
  SyncMark,
  testPart,
} from '../primitives';
import type { FieldRowView } from '../view-models/issueRail';

/** A field's value: its avatar or dot, the text, and its sync mark. */
export function FieldValuePresenter({ field }: { field: FieldRowView }) {
  return (
    <>
      {field.person ? (
        <Avatar
          testId={testPart(field.testId, 'avatar')}
          name={field.person.name}
          src={field.person.avatarUrl}
          size="xs"
        />
      ) : (
        field.dot && <PropDotMark dot={field.dot} />
      )}
      <RailFieldText>{field.value}</RailFieldText>
      {field.mark && (
        <SyncMark testId={testPart(field.testId, 'mark')} {...field.mark} />
      )}
    </>
  );
}
