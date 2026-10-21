// Query `issueFieldAssistant`: the Assistant's work on an issue's text
// fields, read from its conversations' drafts (shared/field-suggestions.ts).
// Local only, so `syncedAt` is null. See docs/assistant.md › Field
// suggestions.

import {
  fieldOfTarget,
  type FieldAssistantEvent,
  type FieldSuggestion,
  type IssueFieldAssistant,
} from '../../shared/field-suggestions';
import { createConversationsRepository } from '../db/conversations';
import type { Database } from '../db/database';
import type { Queries } from './queries';

export type FieldSuggestionQueries = Pick<Queries, 'issueFieldAssistant'>;

export function createFieldSuggestionQueries(deps: {
  db: Database;
}): FieldSuggestionQueries {
  const repo = createConversationsRepository(deps.db);
  return {
    issueFieldAssistant: ({ key }) => ({
      data: fieldAssistant(repo, key),
      syncedAt: null,
    }),
  };
}

/** Every draft for one of the issue's fields, newest first. */
function fieldAssistant(
  repo: ReturnType<typeof createConversationsRepository>,
  key: string,
): IssueFieldAssistant {
  const suggestions = new Map<string, FieldSuggestion>();
  const events: FieldAssistantEvent[] = [];
  const origins: IssueFieldAssistant['origins'] = {};
  const accepted = new Map<string, number>();
  for (const conversation of repo.all()) {
    if (conversation.issueKey !== key) continue;
    for (const message of repo.messages(conversation.id)) {
      const draft = message.draft;
      if (message.role !== 'assistant' || !draft) continue;
      const field = fieldOfTarget(draft.target);
      if (!field) continue;
      const fieldName =
        draft.target.kind === 'field' ? draft.target.fieldName : 'Description';
      const base = { messageId: message.id, issueKey: key, field, fieldName };
      const waiting = draft.state === 'draft';
      events.push({
        ...base,
        id: `${message.id}:suggested`,
        kind: 'suggested',
        waiting,
        at: message.createdAt,
      });
      if (draft.state === 'saved') {
        const at = draft.appliedAt ?? message.createdAt;
        events.push({
          ...base,
          id: `${message.id}:accepted`,
          kind: 'accepted',
          waiting: false,
          at,
        });
        if (at > (accepted.get(field) ?? 0)) accepted.set(field, at);
      }
      const newer = suggestions.get(field);
      if (waiting && (!newer || newer.createdAt < message.createdAt)) {
        suggestions.set(field, {
          ...base,
          conversationId: conversation.id,
          text: draft.text,
          ...(message.basis ? { basis: message.basis } : {}),
          createdAt: message.createdAt,
        });
      }
    }
  }
  for (const [field, at] of accepted) {
    origins[field as keyof typeof origins] = { kind: 'accepted', at };
  }
  // A waiting suggestion says so, whatever came before it.
  for (const field of suggestions.keys()) {
    origins[field as keyof typeof origins] = { kind: 'waiting' };
  }
  events.sort((a, b) => b.at - a.at);
  return {
    suggestions: [...suggestions.values()],
    events,
    origins,
  };
}
