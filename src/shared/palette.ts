// What the ⌘K palette offers and how a query ranks it, with no window in
// sight: the renderer draws the result, and anything else could list it.

import {
  PALETTE_SECTIONS,
  type CommandId,
  type PaletteSection,
  type PaletteSpec,
  type SelectionKind,
} from './commands';
import { hasSearchOperators, searchFreeText } from './issue-search';
import { isDraftIssueKey } from './new-issue';
import { scoreOf, type Scored } from './text-match';
import type { UndoState } from './undo';

/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_RUN = 5;
export const MAX_RECENT = 3;

/** A command to run with its params, as a palette's row names it. */
export interface PaletteCall {
  id: CommandId;
  params?: unknown;
}

/** What a palette needs of the page's selection. */
export interface PaletteTarget {
  kinds: SelectionKind[];
  count: number;
  key?: string;
  title?: string;
  issueKeys: string[];
  page?: boolean;
}

// Shown only while a selected issue is a draft.
const DRAFT_COMMANDS = new Set<CommandId>([
  'issue.publishDraft',
  'issue.discardDraft',
]);

// Already where they'd take you on the issue's own page.
const LIST_ONLY_COMMANDS = new Set<CommandId>(['issue.open', 'issue.peek']);

// Shown for the selected issue only while a suggestion waits for it.
const SUGGESTION_COMMANDS = new Set<CommandId>([
  'issue.acceptSuggestion',
  'issue.editSuggestion',
  'issue.discardSuggestion',
  'issue.showSuggestion',
]);

/** What was typed into ⌘K, as the palette reads it. */
export interface PaletteQuery {
  /** A leading `>`: commands only, as VS Code's. */
  commandsOnly: boolean;
  /** Lower case, without the `>`: what rows are matched by. */
  needle: string;
  /** Operators (`comment:`, `is:open`) make it an issue search only. */
  operators: boolean;
  /** What an issue's summary is highlighted by: the words, not operators. */
  words: string;
}

export function readPaletteQuery(query: string): PaletteQuery {
  const commandsOnly = query.trimStart().startsWith('>');
  const typed = commandsOnly ? query.trimStart().slice(1) : query;
  const needle = typed.trim().toLowerCase();
  const operators = !commandsOnly && hasSearchOperators(query);
  return {
    commandsOnly,
    needle,
    operators,
    words: operators ? searchFreeText(query).toLowerCase() : needle,
  };
}

/** The operator or value being typed, which then leads the palette. */
export const isCompletingOperator = (query: string) => /\S*:\S*$/.test(query);

/** Whether a selection command is offered for what's selected now. */
export function appliesToSelection<K extends CommandId>(
  id: K,
  palette: PaletteSpec<K>,
  selection: PaletteTarget | null,
  hasSuggestion: (key: string) => boolean,
) {
  if (!palette.appliesTo || !selection?.kinds.includes(palette.appliesTo))
    return false;
  if (palette.single && selection.count !== 1) return false;
  if (selection.page && LIST_ONLY_COMMANDS.has(id)) return false;
  if (
    SUGGESTION_COMMANDS.has(id) &&
    !hasSuggestion(selection.issueKeys[0] ?? '')
  )
    return false;
  return !DRAFT_COMMANDS.has(id) || selection.issueKeys.some(isDraftIssueKey);
}

/** The issues a selection command runs on, one call each. */
export function selectionIssueKeys(id: CommandId, selection: PaletteTarget) {
  return selection.issueKeys
    .filter((key) => !DRAFT_COMMANDS.has(id) || isDraftIssueKey(key))
    .slice(0, MAX_RUN);
}

/** A selection command's row: `{key}` names one issue, several take the title. */
export function selectionRowLabel(
  label: string,
  title: string,
  issueKeys: string[],
) {
  if (!label.includes('{key}')) return label;
  return issueKeys.length === 1 ? label.replace('{key}', issueKeys[0]) : title;
}

/** Undo and Redo name what they would do; null hides what they can't. */
export function undoRowLabels(
  undo: UndoState,
): Partial<Record<CommandId, string | null>> {
  const label = (verb: string, can: boolean, what?: string) =>
    can ? (what ? `${verb} ${what}` : verb) : null;
  return {
    'app.undo': label('Undo', undo.canUndo, undo.undoLabel),
    'app.redo': label('Redo', undo.canRedo, undo.redoLabel),
  };
}

/** The one issue a selection's recipes run on, if there is just one. */
export function recipeIssueKey(selection: PaletteTarget | null) {
  return selection?.kinds.includes('issue') && selection.count === 1
    ? selection.issueKeys[0]
    : undefined;
}

/** A selection's name, heading its commands. */
export function selectionHeading(selection: PaletteTarget | null) {
  if (!selection) return '';
  return selection.count > 1
    ? `${selection.count} selected`
    : (selection.key ?? selection.title ?? '');
}

/** The list of recently run ids, `id` first, kept to what could ever lead. */
export function rememberRecent(ids: string[], id: string) {
  return [id, ...ids.filter((other) => other !== id)].slice(0, MAX_RECENT * 2);
}

/** What ranking needs of a row. */
export interface RankedRow {
  id: string;
  /** Section id: `selection`, `issues`, `operators` or a `PaletteSection`. */
  section: string;
  /** Text matched besides the label (the section title). */
  context: string;
  label: string;
  issueKey?: string;
  /** Global commands are remembered as recent. */
  global: boolean;
  /** Ranks above every match (an operator being completed). */
  first?: boolean;
  match?: [number, number];
}

export interface PaletteGroup<Row> {
  id: string;
  title: string;
  rows: Row[];
}

/** What a query ranks rows by. */
export interface PaletteRanking {
  needle: string;
  words: string;
  /** Recently run ids, newest first. */
  recent: string[];
  /** The selection's heading (`selectionHeading`). */
  selectionTitle: string;
}

const ORDER = [
  'selection',
  'issues',
  'recent',
  ...(Object.keys(PALETTE_SECTIONS) as PaletteSection[]),
  'operators',
];

/** A row's score by its kind, before its issue key counts. */
function kindScore(
  row: RankedRow,
  needle: string,
  words: string,
): Scored | null {
  if (row.first) return { score: -1 };
  if (row.section === 'operators') return { score: 3 };
  if (row.section === 'issues') {
    return (words && scoreOf(row.label, row.context, words)) || { score: 5 };
  }
  return scoreOf(row.label, row.context, needle);
}

/** How well a row matches, lower is better; null leaves it out. */
function scoreRow(
  row: RankedRow,
  needle: string,
  words: string,
): Scored | null {
  const hit = kindScore(row, needle, words);
  // An issue's key matching counts as a prefix match.
  return hit && row.issueKey?.toLowerCase().startsWith(needle)
    ? { ...hit, score: 0 }
    : hit;
}

/**
 * Rows into what the palette lists. With nothing typed: in section order,
 * recently run global commands leading out of their own sections. Typed:
 * only the matches, each section by its best and the best section first.
 */
export function paletteGroups<Row extends RankedRow>(
  rows: Row[],
  { needle, words, recent, selectionTitle }: PaletteRanking,
): PaletteGroup<Row>[] {
  const titles: Record<string, string> = {
    selection: selectionTitle,
    issues: 'Issues',
    recent: 'Recent',
    operators: 'Search operators',
    ...PALETTE_SECTIONS,
  };
  let groups: PaletteGroup<Row>[];
  if (!needle) {
    const recentRows = recent
      .map((id) => rows.find((row) => row.global && row.id === id))
      .filter((row): row is Row => !!row)
      .slice(0, MAX_RECENT);
    const grouped = (id: string) =>
      id === 'recent'
        ? recentRows
        : rows.filter((row) => row.section === id && !recentRows.includes(row));
    groups = ORDER.map((id) => ({ id, title: titles[id], rows: grouped(id) }));
  } else {
    const scored = rows.flatMap((row) => {
      const hit = scoreRow(row, needle, words);
      return hit ? [{ row, ...hit }] : [];
    });
    groups = ORDER.map((id) => {
      const hits = scored
        .filter((hit) => hit.row.section === id)
        .sort((a, b) => a.score - b.score);
      return {
        id,
        best: hits[0]?.score ?? Infinity,
        title: titles[id],
        rows: hits.map((hit) => ({ ...hit.row, match: hit.match })),
      };
    }).sort((a, b) => a.best - b.best);
  }
  return groups.filter((group) => group.rows.length > 0);
}
