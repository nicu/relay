import type { ReactNode } from 'react';
import {
  Dot,
  RailField,
  RailHint,
  RailItem,
  RailSection,
  Text,
} from '../primitives';
import type { PluginSectionRowView } from '../view-models/plugins';

/**
 * A section a plugin fills (`issue.rail`, `today.section`), drawn as the
 * rail's own: its key/value pairs as fields, then its rows (`list`, a
 * `RailListContainer` of `PluginSectionRowPresenter`s), or what it says
 * when it has neither.
 */
export function PluginSectionPresenter({
  command,
  title,
  fields,
  list,
  hint,
}: {
  /** The plugin command that filled it: `issue-tools.age`. */
  command: string;
  title: string;
  fields: { label: string; value: string }[];
  list?: ReactNode;
  /** Loading, its failure, or what it says when empty. */
  hint?: string;
}) {
  return (
    <RailSection
      testId={{ id: 'plugin-section', 'data-command': command }}
      title={title}
    >
      {fields.map((field) => (
        <RailField
          testId={{ id: 'plugin-section-field', 'data-label': field.label }}
          key={field.label}
          label={field.label}
        >
          {field.value}
        </RailField>
      ))}
      {list}
      {hint && (
        <RailHint testId="plugin-section-hint">
          <Text variant="meta">{hint}</Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/** One row of a plugin's section: its tone as a dot, its title and detail. */
export function PluginSectionRowPresenter({
  row,
  focused,
}: {
  row: PluginSectionRowView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'plugin-section-row', 'data-issue-key': row.issueKey }}
      lead={row.tone && <Dot tone={row.tone} />}
      label={row.title}
      meta={row.detail}
      interactive={!!row.issueKey}
      focused={focused}
    />
  );
}
