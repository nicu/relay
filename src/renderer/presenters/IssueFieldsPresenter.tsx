import { StatusActionsPresenter } from './StatusActionsPresenter';
import { RailField, RailSection, ToolButton } from '../primitives';
import type { FieldRowView } from '../view-models/issueRail';
import { FieldEditorPresenter } from './FieldEditorPresenter';
import { FieldValuePresenter } from './FieldValuePresenter';

/** Details: the issue's fields, label and value. */
export function IssueFieldsPresenter({ fields }: { fields: FieldRowView[] }) {
  return (
    <RailSection testId="issue-details" title="Details">
      {fields.map((field) => (
        <RailField
          testId={field.testId}
          key={field.label}
          label={field.label}
          title={field.title}
          onPreview={field.editing ? undefined : field.onPreview}
          onClick={field.editing ? undefined : field.onChange}
          actions={
            field.editing ? null : field.actions ? (
              <StatusActionsPresenter actions={field.actions} size="pill" />
            ) : (
              field.opens?.map((open) => (
                <ToolButton
                  key={open.name}
                  testId={{
                    id: `${field.testId}-open`,
                    'data-value': open.name,
                  }}
                  icon="release"
                  label={`Open ${open.name}`}
                  size="sm"
                  onClick={open.onOpen}
                />
              ))
            )
          }
        >
          {field.editing ? (
            <FieldEditorPresenter
              field={field.label}
              testId={field.testId}
              editing={field.editing}
            />
          ) : (
            <FieldValuePresenter field={field} />
          )}
        </RailField>
      ))}
    </RailSection>
  );
}
