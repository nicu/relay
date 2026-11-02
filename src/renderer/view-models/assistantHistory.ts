// The Assistant page (docs/ui-structure.md › The Assistant): its history
// rows grouped Issues · Epics · General · Scheduled, and ⌘K's selection.

import type { AssistantTurn } from '../../shared/assistant';
import type {
  ConversationGroup,
  ConversationSummary,
  HistoryNode,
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
import { issueTypeView, type IssueTypeView } from './issueRow';

// ── History ─────────────────────────────────────────────────────────────

export interface HistoryRowView extends ConversationRowView {
  group: ConversationGroup;
  /** The issue's type, for its icon (an issue's or an epic's chat). */
  type?: IssueTypeView;
  /** What leads the row: the issue's type, else a quiet mark. */
  lead: { type: IssueTypeView } | { icon: IconName };
  /** It needs you: the title reads bold. */
  needsYou: boolean;
}

/**
 * A chat as its history row draws it: an issue's or epic's chat leads with
 * its key and the issue's summary; a rule's is the rule's name; a general
 * one its title.
 */
export function historyRow(
  summary: ConversationSummary,
  now: number,
  turns?: Record<string, AssistantTurn>,
): HistoryRowView {
  const row = conversationRow(summary, now, turns);
  const scope = summary.conversation.scope;
  const key =
    summary.conversation.issueKey ??
    (scope?.kind === 'epic' ? scope.key : undefined);
  const titled = !!summary.conversation.issueKey && !!summary.issueSummary;
  const type =
    summary.group === 'epics'
      ? ({ kind: 'epic', name: 'Epic' } as const)
      : issueTypeView(summary.issueType);
  return {
    ...row,
    issueKey: key,
    title: titled
      ? summary.issueSummary!
      : summary.group === 'rules' && summary.ruleName
        ? summary.ruleName
        : row.title,
    group: summary.group,
    type,
    lead: historyLead(summary.group, type),
    needsYou: row.state === 'needsYou',
  };
}

function historyLead(
  group: ConversationGroup,
  type: IssueTypeView | undefined,
): HistoryRowView['lead'] {
  if (group === 'scheduled') return { icon: 'calendar' };
  if (group === 'rules') return { icon: 'rule' };
  return type ? { type } : { icon: 'sparkle' };
}

/** A history row's name, for its list's type-to-find. */
export const historyNodeLabel = (node: HistoryNode) =>
  node.kind === 'group'
    ? node.title
    : (node.summary.issueSummary ?? node.summary.conversation.title);

/** What an empty history says. */
export const historyEmpty = (anyChats: boolean) =>
  anyChats
    ? { title: 'None here', detail: 'Nothing matches the search.' }
    : {
        title: 'No chats yet',
        detail: 'Ask about an issue in its side panel, or start a chat here.',
      };

/** The open chat as ⌘K's selection: an issue's only. */
export function chatPaletteSelection(
  current: ConversationSummary | undefined,
): PaletteSelection | null {
  const key = current?.conversation.issueKey;
  if (!current || !key) return null;
  return issuesPaletteSelection([
    { key, title: current.issueSummary ?? current.conversation.title },
  ]);
}
