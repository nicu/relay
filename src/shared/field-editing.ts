// An issue's text fields being edited: what the editor opens with, what it
// says, and which waiting suggestion a command means.

import type { FieldSuggestion, FieldTarget } from './field-suggestions';
import { markdownAdf } from './markdown-adf';
import { adfToEditor, type AdfDoc } from './rich-text';

/** A field's text as the editor opens it: Jira's rich text, else its Markdown. */
export const fieldEditorDoc = (adf: unknown, text: string | null | undefined) =>
  adfToEditor((adf as AdfDoc | null) ?? (text ? markdownAdf(text) : null));

/** What the editor of a field says while it's empty. */
export function fieldPlaceholder(field: FieldTarget, name: string) {
  return field === 'description'
    ? 'Describe the issue. Type @ to mention someone.'
    : `${name}. Type @ to mention someone.`;
}

/** The suggestion a command means: its field's, else the newest. */
export function suggestionPicked(
  suggestions: readonly FieldSuggestion[],
  field?: FieldTarget,
): FieldSuggestion | undefined {
  return field
    ? suggestions.find((suggestion) => suggestion.field === field)
    : [...suggestions].sort((a, b) => b.createdAt - a.createdAt)[0];
}
