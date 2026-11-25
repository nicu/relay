// What the Assistant wrote for an issue's text fields (the description and
// its rich-text fields): suggestions waiting in their field, and what became
// of them. A suggestion is not stored apart: it is an answer's waiting
// draft (`MessageDraft`, state `draft`) whose target is the description or
// a field, in any of the issue's conversations, so the chat's short card
// and the field's suggestion block are the same thing. Accept is
// `assistant.applyReplyDraft`, Edit first saves the edited text with it,
// Discard is `messageDraftState`. Query `issueFieldAssistant` (topic
// `conversations`) gathers them per issue.

import { basisSentence, type DraftBasis } from './assistant';
import type { InboxEvent } from './data/inbox';
import { formatAge } from './format';
import type { DraftTarget } from './skills';
import type { IssueRichField, RichFieldId } from './rich-fields';

/** One of an issue's text fields. */
export type FieldTarget = 'description' | RichFieldId;

/** The field a draft writes to; null for a comment or a note. */
export function fieldOfTarget(target: DraftTarget): FieldTarget | null {
  switch (target.kind) {
    case 'description':
      return 'description';
    case 'field':
      return target.fieldId;
    default:
      return null;
  }
}

/** A suggestion waiting in a field: the newest waiting draft for it. */
export interface FieldSuggestion {
  /** The answer carrying the draft: what Accept, Edit first and Discard act on. */
  messageId: string;
  conversationId: string;
  issueKey: string;
  field: FieldTarget;
  /** "Description", "Testing instructions". */
  fieldName: string;
  /** Markdown, with the user's edit if any. */
  text: string;
  /** What it rests on ("based on 2 commits"); absent when nothing was read. */
  basis?: DraftBasis;
  /** When the answer was written. */
  createdAt: number;
}

/** An entry the issue's Activity shows for the Assistant's work on a field. */
export interface FieldAssistantEvent {
  /** `${messageId}:${kind}`: stable for the thread's rows. */
  id: string;
  messageId: string;
  issueKey: string;
  field: FieldTarget;
  fieldName: string;
  /**
   * `suggested`: "✦ Assistant suggested Testing instructions · waiting for
   * you" (`waiting` while still a draft); `accepted`: "You accepted Testing
   * instructions from Assistant".
   */
  kind: 'suggested' | 'accepted';
  waiting: boolean;
  at: number;
}

/** How a field's current text came to be, for the card's footer. */
export type FieldOrigin =
  /** "Accepted from Assistant by you · 12m". */
  | { kind: 'accepted'; at: number }
  /** "Empty in Jira · suggestion waiting". */
  | { kind: 'waiting' };

/** Everything the Assistant did for one issue's fields. */
export interface IssueFieldAssistant {
  /** At most one per field: its newest waiting draft. */
  suggestions: FieldSuggestion[];
  /** Newest first. */
  events: FieldAssistantEvent[];
  /** Per field, when the Assistant explains its text; absent: Jira's own. */
  origins: Partial<Record<FieldTarget, FieldOrigin>>;
}

export const NO_FIELD_ASSISTANT: IssueFieldAssistant = {
  suggestions: [],
  events: [],
  origins: {},
};

// ── Where a field stands ────────────────────────────────────────────────

/** A text field's state: has text, empty, or a suggestion waiting. */
export type FieldState = 'full' | 'empty' | 'suggestion';

/** A field's state: a waiting suggestion first, then whether Jira has text. */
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

/** A text field and where it stands (the Assistant's context column). */
export interface FieldStatus {
  field: FieldTarget;
  name: string;
  state: FieldState;
  /**
   * Where it stands, quiet at the row's end: who edited it last and when
   * ("Andrei · 2d"), else "has text" or "empty". None while a suggestion
   * waits (the row shows its Suggestion tag instead).
   */
  note?: string;
}

/** Who changed a field last and when ("Andrei · 2d"), else "has text". */
function editNote(edit: InboxEvent | null, now: number) {
  if (!edit) return 'has text';
  const age = formatAge(edit.at, now);
  const who = edit.actor?.name;
  return who ? `${who} · ${age}` : age;
}

/**
 * The issue's text fields (the description, then its rich-text fields):
 * has text (with its last editor and age when history says), empty, or a
 * suggestion waiting for review.
 */
export function fieldStates({
  description,
  fields,
  suggestions,
  activity,
  now,
}: {
  description: string | null | undefined;
  fields: readonly IssueRichField[];
  suggestions: readonly FieldSuggestion[];
  activity: readonly InboxEvent[];
  now: number;
}): FieldStatus[] {
  const waiting = new Set<FieldTarget>(suggestions.map((s) => s.field));
  const line = (
    field: FieldTarget,
    name: string,
    text: string | null | undefined,
  ): FieldStatus => {
    const hasText = !!text?.trim();
    const state = fieldState(hasText, waiting.has(field));
    if (state === 'suggestion') return { field, name, state };
    if (!hasText) return { field, name, state, note: 'empty' };
    const note = editNote(lastFieldEdit(activity, field, name), now);
    return { field, name, state, note };
  };
  return [
    line('description', 'Description', description),
    ...fields.map((field) => line(field.id, field.name, field.text)),
  ];
}
