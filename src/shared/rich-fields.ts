// Rich-text custom fields (Jira "Paragraph" fields such as Testing
// Instructions): shown as quiet rows under the description, read by skills and
// written by their drafts. The site's fields and each issue's values come
// from main (queries `richTextFields`, `issueRichFields`); edits go through
// `issueSetField` with the field's id, like the description.

import type { SyncMarkers } from './data/outbox';

/** A Jira custom field id: `customfield_10050`. */
export type RichFieldId = `customfield_${string}`;

export const isRichFieldId = (value: unknown): value is RichFieldId =>
  typeof value === 'string' && /^customfield_\d+$/.test(value);

/** A rich-text field, as the issue or a skill target names it. */
export interface RichTextField {
  id: RichFieldId;
  name: string;
}

/** One rich-text field on one issue's edit screen, with its value. */
/** With an edit not in Jira yet, or refused: its `SyncMarkers`. */
export interface IssueRichField extends RichTextField, SyncMarkers {
  /** Markdown; null when empty or not read yet. */
  text: string | null;
  /** Jira's rich text (ADF) for the editor; null when empty or not read yet. */
  adf: unknown;
}
