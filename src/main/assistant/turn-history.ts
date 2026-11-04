// The conversation so far, as a turn's model reads it again.

import type { ConversationMessage } from '../../shared/conversations';
import type { HistoryMessage } from './protocol';

/**
 * Earlier tool results replayed to the model, newest kept: each is re-read
 * on every step of every later turn, which a local model pays for.
 */
const HISTORY_TOOLS = 4;

/** Earlier messages replayed to the model, newest kept. */
const HISTORY_MAX = 40;

/**
 * What came before `turn`'s request. `queued`: the requests of turns still
 * in the queue. `requestText`: a user message as the model reads it.
 */
export function turnHistory(
  messages: ConversationMessage[],
  turn: { requestId: string; regenerate: boolean },
  queued: readonly string[],
  requestText: (message: ConversationMessage) => string,
): HistoryMessage[] {
  const at = messages.findIndex((m) => m.id === turn.requestId);
  // Requests of other turns still waiting (queued, or on a repository or a
  // target question) aren't history yet.
  const waiting = new Set(queued);
  for (const m of messages) {
    const paused = m.repoQuestion?.paused ?? m.targetQuestion?.paused;
    if (paused) waiting.add(paused.requestId);
  }
  const pool = turn.regenerate
    ? messages.slice(0, Math.max(at, 0))
    : messages.filter((m) => m.id !== turn.requestId && !waiting.has(m.id));
  const kept = pool
    .filter((m) => !(m.role === 'assistant' && (m.error || !m.text.trim())))
    .slice(-HISTORY_MAX);
  // Only the newest few tool results: they're long.
  const tools = kept.filter((m) => m.role === 'tool');
  const dropped = new Set(
    tools.slice(0, Math.max(0, tools.length - HISTORY_TOOLS)).map((m) => m.id),
  );
  return kept.flatMap((m): HistoryMessage[] => {
    if (m.role === 'system') return [];
    if (m.role === 'tool') {
      return dropped.has(m.id) || !m.tool
        ? []
        : [
            {
              role: 'tool',
              name: m.tool.name,
              input: m.tool.input,
              output: m.text,
            },
          ];
    }
    if (m.role === 'user') return [{ role: 'user', text: requestText(m) }];
    return [{ role: 'assistant', text: m.draft?.text ?? m.text }];
  });
}
