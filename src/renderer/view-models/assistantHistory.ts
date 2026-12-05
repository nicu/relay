// The Assistant page (docs/ui-structure.md › The Assistant): a chat's title
// as its header shows it, and ⌘K's selection.

import type { AssistantTurn } from '../../shared/assistant';
import {
  chatTarget,
  type ConversationGroup,
  type ConversationSummary,
} from '../../shared/conversations';
import {
  issuesPaletteSelection,
  type PaletteSelection,
} from '../../shared/palette';
import type { IconName } from '../primitives';
import {
  conversationRow,
  type ConversationRowView,
} from './conversationEntries';

// ── History ─────────────────────────────────────────────────────────────

export interface HistoryRowView extends ConversationRowView {
  group: ConversationGroup;
  /** What leads the row: a quiet mark (✦ a chat, a rule's, a calendar). */
  lead: { icon: IconName };
  /** It needs you: the title reads bold. */
  needsYou: boolean;
}

/**
 * A chat as its history row draws it: the issues it tags, then its title
 * (a rule's chat: the rule's name).
 */
export function historyRow(
  summary: ConversationSummary,
  now: number,
  turns?: Record<string, AssistantTurn>,
): HistoryRowView {
  const row = conversationRow(summary, now, turns);
  const ofRule = summary.conversation.scope?.kind === 'rule';
  return {
    ...row,
    title: ofRule && summary.ruleName ? summary.ruleName : row.title,
    group: summary.group,
    lead: {
      icon:
        summary.group === 'scheduled'
          ? 'calendar'
          : ofRule
            ? 'rule'
            : 'sparkle',
    },
    needsYou: row.state === 'needsYou',
  };
}

/** The open chat as ⌘K's selection: the one issue it is for, if any. */
export function chatPaletteSelection(
  current: ConversationSummary | undefined,
): PaletteSelection | null {
  const key = current ? chatTarget(current.conversation) : null;
  if (!current || !key) return null;
  return issuesPaletteSelection([{ key, title: current.conversation.title }]);
}
