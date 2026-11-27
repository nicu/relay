// What starts a turn: a question, a skill, or an answer asked again. Each
// writes the request and returns where it runs. A chat is about what it
// tags; a skill run on an issue tags it and makes it the chat's target.

import type { TurnOrigin } from '../../shared/assistant';
import { sameOrigin, titleFrom } from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import {
  chatSubject,
  tagsText,
  type Conversation,
  type ConversationMessage,
} from '../../shared/conversations';
import { askWithText } from '../../shared/change-sets/skill';
import type { Skill } from '../../shared/skills';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import type { ChatLog } from './chat-log';
import type { TargetQuestions } from './target-questions';
import { findSkill, type TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';
import { isActive, type TurnStore } from './turn-store';
import { isEqual } from '../../shared/equal';

/** A skill's request as the chat shows it: its name, and the issues it's on. */
export const skillAsk = (skill: Skill, keys: readonly string[]) =>
  keys.length > 0 ? `${skill.name} for ${tagsText(keys)}` : skill.name;

export function createConversationAsks(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  runner: TurnRunner;
  targets: TargetQuestions;
  prefs: () => Preferences;
}) {
  const { repo, queries, chats, turns, runner, targets } = deps;

  const needSkill = (id: string) => {
    const skill = findSkill(queries, id);
    if (!skill) throw new Error('That skill no longer exists.');
    return skill;
  };

  /** The chat as stored now (a message just posted changed its tags). */
  const fresh = (conversation: Conversation) =>
    repo.get(conversation.id) ?? conversation;

  /**
   * Asks a skill in a conversation, on `issueKey` when given (tagged, and
   * the chat's target); `about`: the issues the request names besides (a
   * rule's). The same skill already queued or running for the same origin
   * is reused.
   */
  const askSkill = (
    conversation: Conversation,
    skill: Skill,
    origin: TurnOrigin,
    issueKey?: string,
    about: readonly string[] = [],
    /** The text it runs on (a selection): quoted in the request. */
    text?: string,
  ) => {
    const active = Object.values(turns.all()).find(
      (turn) =>
        // A run on a text of its own is never folded into another.
        !text?.trim() &&
        turn.conversationId === conversation.id &&
        turn.skillId === skill.id &&
        (!issueKey || turn.issueKey === issueKey) &&
        // A rule's ask isn't folded into the user's turn: it needs its own review.
        sameOrigin(turn.origin, origin) &&
        isActive(turn),
    );
    if (active) return active.id;
    if (origin.kind === 'app') targets.dropOpen(conversation.id);
    if (issueKey) chats.aim(conversation, issueKey);
    const request = chats.post(conversation.id, {
      role: 'user',
      text: askWithText(skillAsk(skill, issueKey ? [issueKey] : about), text),
      skillId: skill.id,
    });
    return runner.enqueue({
      conversation: fresh(conversation),
      request,
      skill,
      origin,
    });
  };

  /**
   * Words asked. One tag alone answers the chat's open "Which issue?" (its
   * turn runs); anything else is a turn of its own, and drops it.
   */
  const askText = (conversation: Conversation, text: string): string => {
    const request = chats.post(conversation.id, { role: 'user', text });
    const resumed = targets.answerWithMessage(conversation.id, request);
    if (resumed) return resumed;
    targets.dropOpen(conversation.id);
    return runner.enqueue({
      conversation: fresh(conversation),
      request,
      skill: null,
      origin: { kind: 'app' },
    });
  };

  const start = (params: CommandParams<'assistant.startChat'>) => {
    const skill = params.skillId ? needSkill(params.skillId) : null;
    const text = params.text?.trim();
    const conversation = chats.create({
      scope: params.scope,
      tags: params.tags,
      title:
        params.title ?? skill?.name ?? (text ? titleFrom(text) : undefined),
      repos: params.repos,
      origin: params.origin,
    });
    const origin = params.origin ?? { kind: 'app' };
    const turnId = skill
      ? askSkill(conversation, skill, origin)
      : text
        ? askText(conversation, text)
        : undefined;
    if (!turnId) chats.chatsChanged();
    return { conversationId: conversation.id, ...(turnId ? { turnId } : {}) };
  };

  const send = ({ conversationId, text }: CommandParams<'assistant.send'>) => {
    const conversation = repo.get(conversationId);
    if (!conversation) throw new Error('That chat was deleted.');
    const words = text.trim();
    if (!words) throw new Error('Ask something first.');
    return { turnId: askText(conversation, words) };
  };

  /** The chat a skill runs in: named, or a new one with its scope's tags. */
  const skillChat = (
    params: CommandParams<'assistant.runSkill'>,
    skill: Skill,
    origin: TurnOrigin,
  ): Conversation => {
    // A skill that runs beside the chat (Reproduce) gets a chat of its own,
    // so the one it was started from stays free.
    if (!params.conversationId || skill.beside) {
      const { scope, tags } = chatSubject(params.scope);
      return chats.create({
        scope,
        tags,
        title: skill.name,
        repos: params.repos,
        origin,
      });
    }
    const conversation = repo.get(params.conversationId);
    if (!conversation) throw new Error('That chat was deleted.');
    if (
      params.repos === undefined ||
      isEqual(params.repos, conversation.repos)
    ) {
      return conversation;
    }
    const picked = { ...conversation, repos: params.repos };
    repo.save(picked);
    return picked;
  };

  const runSkill = (params: CommandParams<'assistant.runSkill'>) => {
    const skill = needSkill(params.skillId);
    const origin = params.origin ?? { kind: 'app' };
    const conversation = skillChat(params, skill, origin);
    const turnId = askSkill(
      conversation,
      skill,
      origin,
      params.issueKey,
      params.conversationId && !skill.beside ? [] : conversation.tags,
      params.text,
    );
    return { conversationId: conversation.id, turnId };
  };

  const regenerate = ({ messageId }: CommandParams<'assistant.regenerate'>) => {
    const answered = repo.message(messageId);
    if (!answered || answered.role !== 'assistant') {
      throw new Error('That answer was deleted.');
    }
    const conversation = repo.get(answered.conversationId);
    if (!conversation) throw new Error('That chat was deleted.');
    const messages = repo.messages(conversation.id);
    const at = messages.findIndex((m) => m.id === messageId);
    const request = messages
      .slice(0, at)
      .reverse()
      .find((m): m is ConversationMessage => m.role === 'user');
    if (!request) throw new Error('There’s no question to ask again.');
    const skill = findSkill(queries, request.skillId);
    if (request.skillId && !skill) {
      throw new Error('That skill no longer exists.');
    }
    // A draft goes to the issue it went to before.
    const issueKey = answered.draft?.issueKey;
    const turnId = runner.enqueue({
      conversation: issueKey ? chats.aim(conversation, issueKey) : conversation,
      request,
      skill,
      origin: { kind: 'app' },
      regenerate: true,
      // A field's text asked without a skill drafts for that field again.
      target: skill ? undefined : answered.draft?.target,
    });
    return { turnId };
  };

  return { askSkill, start, send, runSkill, regenerate };
}
