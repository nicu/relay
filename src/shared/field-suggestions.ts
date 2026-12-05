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
import { formatAge } from './format';
import type { DraftTarget } from './skills';
import type { RichFieldId } from './rich-fields';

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
