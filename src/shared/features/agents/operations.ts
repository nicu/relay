// Open in… (docs/open-in-apps.md): a chat's subject in an outside AI app,
// and the note of it in the subject's chat.

import { z } from 'zod';
import { command, typed } from '../../operations';
import { agentTarget, conversationScope } from '../assistant/operations';
import type { AgentHandoff } from '../../conversations';

export const AGENT_COMMANDS = {
  /**
   * Starts a conversation in an outside AI app with a chat's subject (an
   * issue, a scope, or nothing), a skill or the user's words, in the
   * subject's repository. `needsRepo`: several repositories fit, pick one.
   */
  'agents.open': command({
    host: 'main',
    title: 'Open in another app',
    input: z.object({
      target: agentTarget,
      /** What it's about: the chat's tags (an issue's key from its menu). */
      tags: z.array(z.string()).optional(),
      scope: conversationScope.optional(),
      skillId: z.string().optional(),
      text: z.string().optional(),
      repoId: z.string().optional(),
      /** The chat it goes from; none: a new one, noted with its tags. */
      conversationId: z.string().optional(),
    }),
    output: typed<
      /** `asked`: a CLI answers in that chat, in Relay (`claudeCodeIn: 'relay'`). */
      | { status: 'opened' | 'copied' | 'asked'; conversationId?: string }
      | { status: 'needsRepo'; repos: { id: string; name: string }[] }
    >(),
  }),
  /**
   * Notes a handoff in the subject's chat (a `system` message), making the
   * chat when it has none; its id. Not behind `needsAssistant`.
   */
  'agents.logHandoff': command({
    host: 'main',
    title: 'Note a handoff',
    input: z.object({
      conversationId: z.string().optional(),
      title: z.string().optional(),
      handoff: typed<AgentHandoff>(),
    }),
    output: typed<string>(),
  }),
};
