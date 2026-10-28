import type { ReactNode } from 'react';
import { Icon, RailItem, Text } from '../primitives';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';

export interface MailExampleView {
  id: string;
  subject: string;
  /** `Ana Lee · INBOX · 3d`. */
  meta: string;
}

/**
 * An intake rule's Preview: what its dry run picks of the stored envelopes
 * ("Picks 42 of 1 310 messages from the last 30 days"), then the newest of
 * them as a (virtual) list of `MailExampleRowPresenter`s.
 */
export function MailIntakePreviewPresenter({
  summary,
  list,
}: {
  summary: string;
  list: ReactNode;
}) {
  return (
    <RuleEditorSectionPresenter title="Preview">
      <Text variant="detailMuted">{summary}</Text>
      {list}
    </RuleEditorSectionPresenter>
  );
}

/** One message the rule would pick: its subject, then who, where and when. */
export function MailExampleRowPresenter({
  example,
}: {
  example: MailExampleView;
}) {
  return (
    <RailItem
      lead={<Icon name="mail" size="sm" />}
      label={example.subject}
      meta={example.meta}
    />
  );
}
