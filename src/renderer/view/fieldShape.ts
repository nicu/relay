// The issue's text fields as the Assistant shows them: each field's state,
// its last edit, and what a suggestion rests on.

import type { DraftBasis } from '../../shared/assistant';
import type { InboxEvent } from '../../shared/data/inbox';
import type { FieldTarget } from '../../shared/field-suggestions';
import { formatAge } from '../../shared/format';
import type { FieldState } from '../primitives';
import { basisSentence } from './assistantShape';

/** A field's dot: a waiting suggestion first, then whether Jira has text. */
export function fieldState(hasText: boolean, suggestion: boolean): FieldState {
  if (suggestion) return 'suggestion';
  return hasText ? 'full' : 'empty';
}

/** The field's newest change in the issue's history (oldest first), if any. */
export function lastFieldEdit(
  activity: readonly InboxEvent[],
  field: FieldTarget,
  fieldName: string,
): InboxEvent | null {
  const name = fieldName.toLowerCase();
  for (let i = activity.length - 1; i >= 0; i--) {
    const event = activity[i];
    if (event.type !== 'field') continue;
    if (field !== 'description' && event.fieldId === field) return event;
    if (event.field?.toLowerCase() === name) return event;
  }
  return null;
}

/**
 * The suggestion's header after "Suggested by Assistant": what it rests on,
 * as the answer's sources line says it, then its age ("based on 2 commits ·
 * 26m"). Never "based on 0 files".
 */
export function suggestionMeta(
  basis: DraftBasis | undefined,
  createdAt: number,
  now: number,
): string {
  const age = formatAge(createdAt, now);
  const based = basisSentence(basis);
  return based ? `${based} · ${age}` : age;
}
