// Turns a coding CLI answers whatever the model provider is: Open in… ›
// Claude Code with "Claude Code opens in" set to Relay (docs/open-in-apps.md).
// By turn id, kept while the app runs: a turn resumed after a question
// keeps its id, so it keeps its CLI.

import type { CliTool } from '../../shared/assistant-cli';
import type { AgentSession } from './protocol';

const byTurn = new Map<string, CliTool>();
/** Enough to outlast any queue; the oldest go first. */
const KEPT = 200;

/** `turnId` is answered by `tool`, run headless. */
export function answerWithCli(turnId: string, tool: CliTool) {
  byTurn.set(turnId, tool);
  for (const old of byTurn.keys()) {
    if (byTurn.size <= KEPT) break;
    byTurn.delete(old);
  }
}

/** The CLI a turn is answered by, when it isn't the provider's model. */
export const cliForTurn = (turnId: string): CliTool | undefined =>
  byTurn.get(turnId);

/**
 * Each chat's coding agent session, by chat (kept while the app runs): the
 * agent that answered its last turn, the session it answered in, and that
 * answer. The chat's next turn goes on in it while that answer is still
 * the chat's last; an answer asked again, an earlier one edited, or another
 * agent starts a new one with the conversation so far.
 */
const sessions = new Map<
  string,
  { tool: CliTool; session: AgentSession; answerId: string }
>();

/** `conversationId`'s last answer, `answerId`, came from `tool`'s `session`. */
export function keepSession(
  conversationId: string,
  tool: CliTool,
  session: AgentSession,
  answerId: string,
) {
  sessions.delete(conversationId);
  sessions.set(conversationId, { tool, session, answerId });
  for (const old of sessions.keys()) {
    if (sessions.size <= KEPT) break;
    sessions.delete(old);
  }
}

/** The session the chat's next turn goes on in, when `lastAnswerId` is still its. */
export function sessionFor(
  conversationId: string,
  tool: CliTool,
  lastAnswerId: string | undefined,
): AgentSession | undefined {
  const kept = sessions.get(conversationId);
  return kept && kept.tool === tool && kept.answerId === lastAnswerId
    ? kept.session
    : undefined;
}
