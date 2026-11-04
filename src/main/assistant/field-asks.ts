// ✦ Generate for a field: which recipe writes it, or a plain request whose
// answer drafts for it, in a chat that tags the issue (its target).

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
    issueKey?: string,
  ) => string;
}) {
  const { repo, queries, chats, runner } = deps;

  /**
   * The chat ✦ Generate runs in, the issue tagged and its target: named,
   * else a new one.
   */
  const fieldChat = (
    issueKey: string,
    name: string,
    conversationId?: string,
  ) => {
    if (!conversationId) {
      return chats.create({
        target: issueKey,
        title: `${name} for ${issueKey}`,
      });
    }
    const conversation = repo.get(conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    return chats.aim(conversation, issueKey);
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
    // The same field of the same issue already asked (in the chat named,
    // else in any): that turn.
    const active = runner.activeTurn(
      (job) =>
        job.issueKey === issueKey &&
        (!conversationId || job.conversationId === conversationId) &&
        writesTo(
          (job.recipe
            ? resolveTarget(job.recipe.target, fields)
            : job.target) ?? { kind: 'note' },
          field,
        ),
    );
    if (active) return active;
    const name = target.kind === 'field' ? target.fieldName : 'description';
    const conversation = fieldChat(issueKey, name, conversationId);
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
        turnId: deps.askRecipe(conversation, recipe, origin, issueKey),
      };
    }
    const request = chats.post(conversation.id, {
      role: 'user',
      text: `Write the ${name} for #${issueKey}`,
    });
    return {
      conversationId: conversation.id,
      turnId: runner.enqueue({
        conversation: repo.get(conversation.id) ?? conversation,
        request,
        recipe: null,
        origin,
        target,
      }),
    };
  };
}
