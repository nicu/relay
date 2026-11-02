// ✦ Generate for a field: which recipe writes it, or a plain request whose
// answer drafts for it.

import type { TurnOrigin } from '../../shared/assistant';
import {
  fieldTarget,
  withoutCode,
  writesTo,
} from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import type { Conversation } from '../../shared/conversations';
import { resolveTarget, type Recipe } from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import { codeDefaults, type ChatLog } from './chat-log';
import type { TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';

export function createFieldAsks(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  runner: TurnRunner;
  prefs: () => Preferences;
  askRecipe: (
    conversation: Conversation,
    recipe: Recipe,
    origin: TurnOrigin,
  ) => string;
}) {
  const { repo, queries, chats, runner } = deps;

  /** The chat ✦ Generate runs in: named, else the issue's latest, else a new one. */
  const fieldChat = (issueKey: string, conversationId?: string) => {
    const conversation = conversationId
      ? repo.get(conversationId)
      : repo.latestForIssue(issueKey);
    if (conversationId && !conversation) {
      throw new Error('That conversation was deleted.');
    }
    if (conversation && conversation.issueKey !== issueKey) {
      throw new Error(`That conversation isn't about ${issueKey}.`);
    }
    return conversation ?? chats.create({ issueKey });
  };

  /**
   * ✦ Generate on a field's tab: the first recipe that writes that field
   * (and can run: one that needs code only with a repository linked), else
   * a plain request whose answer drafts for the field. Either way the
   * answer waits in the tab as a suggestion.
   */
  return ({
    issueKey,
    field,
    conversationId,
  }: CommandParams<'assistant.generateField'>) => {
    const fields = queries.issueRichFields({ key: issueKey }).data;
    const target = fieldTarget(field, fields);
    if (!target) throw new Error(`${issueKey} has no such field.`);
    const name = target.kind === 'field' ? target.fieldName : 'description';
    const conversation = fieldChat(issueKey, conversationId);
    const [useCode, hasRepos] = codeDefaults(deps.prefs());
    // A recipe that needs code only where the chat reads code.
    const readsCode = hasRepos && useCode && !withoutCode(conversation.repos);
    const recipe = queries
      .recipes({})
      .data.find(
        (r) =>
          r.scope === 'issue' &&
          (readsCode || !r.needsCode) &&
          writesTo(resolveTarget(r.target, fields), field),
      );
    const origin: TurnOrigin = { kind: 'app' };
    if (recipe) {
      return {
        conversationId: conversation.id,
        turnId: deps.askRecipe(conversation, recipe, origin),
      };
    }
    // The same request already queued or running is that turn.
    const active = runner.activeFieldTurn(conversation.id, field);
    if (active) return { conversationId: conversation.id, turnId: active };
    const request = chats.post(conversation.id, {
      role: 'user',
      text: `Write the ${name}`,
    });
    return {
      conversationId: conversation.id,
      turnId: runner.enqueue({
        conversation,
        request,
        recipe: null,
        origin,
        target,
      }),
    };
  };
}
