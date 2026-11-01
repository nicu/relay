// The Assistant page (docs/ui-structure.md › The Assistant): its history
// grouped Issues · Epics · General · Scheduled, the new chat's scope and
// starters, and what the context column says about the open chat.

import type { AssistantTurn, DraftBasis } from '../../shared/assistant';
import {
  CONVERSATION_GROUPS,
  type ConversationGroup,
  type ConversationMessage,
  type ConversationScope,
  type ConversationSummary,
} from '../../shared/conversations';
import type {
  FieldSuggestion,
  FieldTarget,
} from '../../shared/field-suggestions';
import type { InboxEvent } from '../../shared/data/inbox';
import { formatAge, plural } from '../../shared/format';
import { issueKeysIn } from '../../shared/issue-key';
import type { IssueRichField } from '../../shared/rich-fields';
import { groupKey } from '../../shared/tree';
import type { TreeNode } from '../containers/VirtualTreeContainer';
import type { PaletteSelection } from '../hooks/usePaletteContext';
import type { FieldState } from '../primitives';
import type { DevRowView } from '../presenters/IssueRailPresenter';
import {
  commonFolder,
  conversationRow,
  plainPreview,
  type ConversationRowView,
} from './assistantShape';
import { fieldState, lastFieldEdit } from './fieldShape';
import type { IconName } from '../primitives';
import { issueTypeView, type IssueTypeView } from './issueShape';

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

export type HistoryNode =
  | { kind: 'group'; group: ConversationGroup; title: string; count: number }
  | { kind: 'chat'; summary: ConversationSummary };

/** A group row's key in the tree (conversation ids are UUIDs). */
export const historyGroupKey = (group: ConversationGroup) => groupKey(group);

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

/** The list's chats in its order, for moving on from a deleted one. */
export const orderedChats = (roots: readonly TreeNode<HistoryNode>[]) =>
  roots.flatMap((root) =>
    (root.children ?? []).flatMap((node) =>
      node.item.kind === 'chat' ? [node.item.summary] : [],
    ),
  );

/** The newest chat, as the list orders it. */
export function newestChatId(summaries: readonly ConversationSummary[]) {
  const first = historyTree(summaries)[0]?.children?.[0]?.item;
  return first?.kind === 'chat' ? first.summary.conversation.id : null;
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
  return {
    kinds: ['issue'],
    count: 1,
    key,
    title: current.issueSummary ?? current.conversation.title,
    issueKeys: [key],
  };
}

/**
 * The history as a two-level tree: each group with its chats newest first,
 * and the groups in the order of their newest chat (`summaries` come newest
 * first), so a chat just started or answered is at the top.
 */
export function historyTree(
  summaries: readonly ConversationSummary[],
): TreeNode<HistoryNode>[] {
  const byGroup = new Map<ConversationGroup, ConversationSummary[]>();
  for (const summary of summaries) {
    const list = byGroup.get(summary.group) ?? [];
    list.push(summary);
    byGroup.set(summary.group, list);
  }
  return [...byGroup.keys()].flatMap((group) => {
    const list = byGroup.get(group);
    if (!list?.length) return [];
    return [
      {
        key: historyGroupKey(group),
        item: {
          kind: 'group',
          group,
          title: CONVERSATION_GROUPS[group],
          count: list.length,
        },
        children: list.map((summary) => ({
          key: summary.conversation.id,
          item: { kind: 'chat', summary },
        })),
      },
    ];
  });
}

// ── New chat: what it's about ───────────────────────────────────────────

/** What the new chat's box is about: My work, or an issue or epic picked with #. */
export type NewChatAbout =
  | { kind: 'myWork' }
  | { kind: 'issue'; key: string }
  | { kind: 'epic'; key: string };

/**
 * The scope a new chat starts with: This week narrows My work or an epic to
 * what was updated since the week began; an issue is itself.
 */
export function newChatScope(
  about: NewChatAbout,
  week: boolean,
): ConversationScope {
  const since = week ? { since: 'week' as const } : {};
  switch (about.kind) {
    case 'myWork':
      return { kind: 'myWork', ...since };
    case 'epic':
      return { kind: 'epic', key: about.key, ...since };
    case 'issue':
      return { kind: 'issues', keys: [about.key] };
  }
}

/** This week applies to a list (My work, an epic), not to one issue. */
export const weekApplies = (about: NewChatAbout) => about.kind !== 'issue';

/** The scope's epic, when it is about one (to show its progress). */
export function scopeEpic(scope: ConversationScope | undefined) {
  return scope?.kind === 'epic' ? scope.key : undefined;
}

/** The new chat's recipe cards: what each one does, in a line. */
const STARTER_DETAILS: Record<string, string> = {
  'weekly-summary': 'What moved in my issues and epics, grouped by epic.',
  'standup-notes': 'Yesterday, today, blockers, from activity and commits.',
  'whats-blocked': 'Issues waiting on someone else, oldest first.',
  'timesheet-gaps': 'Days under 6h with the issues you touched.',
};

/** A starter's line: its own, else its prompt's first sentence. */
export function starterDetail(id: string, prompt: string): string {
  const own = STARTER_DETAILS[id];
  if (own) return own;
  const flat = plainPreview(prompt);
  const sentence = /^.*?[.!?](\s|$)/.exec(flat)?.[0].trim() ?? flat;
  return sentence.length > 90 ? `${sentence.slice(0, 89)}…` : sentence;
}

// ── Context column ──────────────────────────────────────────────────────

/**
 * Every issue the answers name, once each: the newest answer's first (in
 * the order it names them), then the one before, and so on.
 */
export function mentionedKeys(
  messages: readonly ConversationMessage[],
): string[] {
  const keys = new Set<string>();
  for (let at = messages.length - 1; at >= 0; at--) {
    const message = messages[at];
    if (message.role !== 'assistant' || message.error) continue;
    for (const key of issueKeysIn(message.text)) keys.add(key);
  }
  return [...keys];
}

/**
 * What the chat's answers read from code: each branch, its commits, then the files (one
 * row, by the folder they share). Empty when nothing was read: the section
 * then stays away ("Based on 0 files" never shows).
 */
export function usedInChat(
  messages: readonly ConversationMessage[],
): DevRowView[] {
  const branches = new Map<string, string | undefined>();
  const files = new Set<string>();
  const commits = new Set<string>();
  for (const message of messages) {
    const basis: DraftBasis | undefined = message.basis;
    if (!basis) continue;
    if (basis.branch) branches.set(basis.branch, undefined);
    for (const repo of basis.repos ?? []) {
      if (repo.branch) branches.set(repo.branch, repo.name);
    }
    for (const commit of basis.commits ?? []) commits.add(commit);
    for (const file of basis.changed ?? basis.files) files.add(file);
  }
  const rows: DevRowView[] = [...branches].map(([branch, repo]) => ({
    id: `branch:${branch}`,
    kind: 'branch',
    label: branch,
    mono: true,
    meta: repo,
  }));
  for (const commit of commits) {
    rows.push({
      id: `commit:${commit}`,
      kind: 'commits',
      label: commit,
      mono: true,
    });
  }
  if (files.size > 0) {
    const list = [...files];
    const folder = commonFolder(list);
    rows.push({
      id: 'files',
      kind: 'file',
      label:
        list.length === 1
          ? list[0]
          : folder
            ? `${plural(list.length, 'file')} in ${folder}`
            : plural(list.length, 'file'),
      mono: list.length === 1,
    });
  }
  return rows;
}

/** A text field's line in the context column: its name and where it stands. */
export interface FieldStateView {
  field: FieldTarget;
  name: string;
  state: FieldState;
  /**
   * Where it stands, quiet at the row's end: who edited it last and when
   * ("Andrei · 2d"), else "has text" or "empty". None while a suggestion
   * waits (the row shows its Suggestion tag instead).
   */
  note?: string;
}

/**
 * The issue's text fields (the description, then its rich-text fields):
 * has text (with its last editor and age when history says), empty, or a
 * suggestion waiting for review.
 */
export function fieldStates({
  description,
  fields,
  suggestions,
  activity,
  now,
}: {
  description: string | null | undefined;
  fields: readonly IssueRichField[];
  suggestions: readonly FieldSuggestion[];
  activity: readonly InboxEvent[];
  now: number;
}): FieldStateView[] {
  const waiting = new Set<FieldTarget>(suggestions.map((s) => s.field));
  const line = (
    field: FieldTarget,
    name: string,
    text: string | null | undefined,
  ): FieldStateView => {
    const hasText = !!text?.trim();
    const state = fieldState(hasText, waiting.has(field));
    if (state === 'suggestion') return { field, name, state };
    if (!hasText) return { field, name, state, note: 'empty' };
    const edit = lastFieldEdit(activity, field, name);
    const age = edit ? formatAge(edit.at, now) : undefined;
    const who = edit?.actor?.name;
    return {
      field,
      name,
      state,
      note: age ? (who ? `${who} · ${age}` : age) : 'has text',
    };
  };
  return [
    line('description', 'Description', description),
    ...fields.map((field) => line(field.id, field.name, field.text)),
  ];
}
