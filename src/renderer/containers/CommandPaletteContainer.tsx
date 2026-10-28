import { isDraftIssueKey } from '../../shared/new-issue';
import { useState } from 'react';
import {
  COMMANDS,
  PALETTE_SECTIONS,
  type CommandId,
  type CommandSpec,
  type PaletteSection,
} from '../../shared/commands';
import {
  hasSearchOperators,
  searchFreeText,
  searchSuggestions,
} from '../../shared/issue-search';
import { statusKind } from '../../shared/workflow';
import { issueRecipes } from '../../shared/recipes';
import { scoreOf } from '../../shared/text-match';
import { matchExcerpt, SEARCH_NOTE } from '../view/issueSearchShape';
import { useIssueSearch } from '../data/useIssueSearch';
import { hasWaitingSuggestion } from '../hooks/useFieldTabRequest';
import { useRecipes } from '../data/useRecipes';
import { useSyncStatus } from '../data/useSyncStatus';
import {
  canRunCommand,
  runCommand,
  useCommandHandler,
} from '../hooks/useCommands';
import {
  currentPaletteSelection,
  type PaletteSelection,
} from '../hooks/usePaletteContext';
import { usePaletteRows, usePaletteSheet } from '../hooks/usePaletteSheet';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import {
  CommandPalettePresenter,
  type PaletteRowView,
  type PaletteSectionView,
} from '../presenters/CommandPalettePresenter';
import type { IconName } from '../primitives';
import { cleanIpcError } from '../view/ipcError';
import { issueTypeView } from '../view/issueShape';
import { recipeIcon } from '../view/assistantShape';

const LIST_ID = 'command-palette-list';
/** Where an issue matched, before its excerpt. */
/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_RUN = 5;
const MAX_RECENT = 3;

const HINTS = [
  { keys: ['↑', '↓'], label: 'Navigate' },
  { keys: ['↵'], label: 'Run' },
  { keys: ['Esc'], label: 'Close' },
];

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

const ICONS: Partial<Record<CommandId, IconName>> = {
  'settings.open': 'gear',
  'issue.peek': 'sidebar-right',
  'tabs.open': 'plus',
  'issue.openInTab': 'plus',
  'tabs.setPinned': 'star',
  'tabs.ungroup': 'minus',
  'tabs.dissolveGroup': 'minus',
  'tabs.closeGroup': 'close',
  'tabs.toggleGroupByEpic': 'list',
  'tabs.reveal': 'list',
  'tabs.newInGroup': 'plus',
  'tabs.openGroupLinks': 'external',
  'tabs.move': 'grip',
  'issue.openLinks': 'external',
  'issue.addLink': 'link',
  'issues.jqlSearch': 'search',
  'issue.comment': 'comment',
  'comment.edit': 'pencil',
  'issue.editDescription': 'pencil',
  'issue.changePriority': 'sliders',
  'issue.changeEpic': 'branch',
  'issue.addRelation': 'link',
  'issues.addFilter': 'filter',
  'issues.clearFilters': 'filter',
  'issue.addBlocker': 'ban',
  'issue.removeRelation': 'link',
  'issue.attachFile': 'paperclip',
  'issue.removeAttachment': 'trash',
  'issue.changeSprint': 'clock',
  'issue.changeFixVersions': 'release',
  'issue.changeReporter': 'person',
  'issue.changePoints': 'diamond-hollow',
  'issue.changeLabels': 'list',
  'issue.changeDueDate': 'calendar',
  'issue.changeStartDate': 'calendar',
  'issue.showFields': 'more',
  'issue.assignToMe': 'person',
  'issue.unassign': 'person',
  'outbox.retry': 'sync',
  'outbox.discard': 'close',
  'outbox.keepMine': 'check',
  'sync.retry': 'sync',
  'sync.retryFailed': 'sync',
  'sync.dismiss': 'close',
  'worklog.edit': 'clock',
  'week.setDisplay': 'sliders',
  'week.previous': 'back',
  'week.next': 'forward',
  'week.today': 'calendar',
  'week.showDay': 'calendar',
  'week.showWeek': 'calendar',
  'week.showMonth': 'calendar',
  'inbox.snoozeWith': 'snooze',
  'inbox.wake': 'bell',
  'epic.choosePeople': 'person',
  'epic.onlyMine': 'person',
  'epic.clearPeople': 'filter',
  'panel.showIssue': 'sidebar-right',
  'issue.toggleThreadOrder': 'sort-desc',
  'issues.toggleSortDirection': 'sort-desc',
  'attachments.clearAll': 'database',
  'rules.readImport': 'file',
  'rules.edit': 'rule',
  'rules.resort': 'rule',
  'rules.save': 'check',
  'recipes.save': 'check',
  'rules.restore': 'back',
  'view.focusSearch': 'search',
  'inbox.done': 'check-circle',
  'inbox.dismiss': 'circle-slash',
  'inbox.snooze': 'snooze',
  'inbox.comment': 'comment',
  'inbox.toggleRead': 'dot-hollow',
  'issue.open': 'arrow-up-right',
  'view.quickOpen': 'search',
  'tabs.closeAll': 'close',
  'tabs.closeActive': 'close',
  'tabs.next': 'forward',
  'tabs.previous': 'back',
  'tabs.togglePin': 'star',
  'issue.openInBrowser': 'external',
  'issue.copyKey': 'link',
  'issue.copyLink': 'link',
  'nav.back': 'back',
  'nav.forward': 'forward',
  'nav.inbox': 'inbox',
  'nav.myWork': 'my-work',
  'nav.timesheet': 'calendar',
  'nav.rules': 'flow',
  'view.toggleSidebar': 'sidebar-left',
  'view.toggleInspector': 'sidebar-right',
  'view.toggleKeyHints': 'keyboard',
  'issues.showList': 'list',
  'issues.showBoard': 'board',
  'issues.showTimeline': 'timeline',
  'issues.toggleDisplayOptions': 'sliders',
  'inbox.toggleDisplayOptions': 'sliders',
  'inbox.markAllRead': 'dot-hollow',
  'inbox.markAllUnread': 'dot-filled',
  'inbox.clearRead': 'inbox-clear',
  'inbox.clearAll': 'inbox-clear',
  'inbox.toggleSnoozed': 'clock',
  'week.toggleDisplayOptions': 'sliders',
  'issues.refresh': 'status-change',
  'view.refresh': 'sync',
  'timeline.zoomIn': 'timeline',
  'timeline.zoomOut': 'timeline',
  'timeline.zoomFit': 'timeline',
  'issue.refresh': 'status-change',
  'issue.changeStatus': 'status-change',
  'issues.fetchEverything': 'sync',
  'app.setTheme': 'system',
  'app.undo': 'back',
  'app.redo': 'forward',
  'rules.new': 'plus',
  'rules.import': 'flow',
  'rules.export': 'flow',
  'rules.toggle': 'check-circle',
  'rules.duplicate': 'rule',
  'rules.delete': 'close',
  'rules.exportSelected': 'flow',
  'nav.assistant': 'sparkle',
  'nav.recipes': 'recipe',
  'nav.mail': 'mail',
  'mail.sync': 'mail',
  'mail.confirmLink': 'link',
  'mail.dismissLink': 'close',
  'mail.createIssue': 'plus',
  'mail.comment': 'comment',
  'mail.link': 'link',
  'mail.markDone': 'check-circle',
  'mail.openInGmail': 'arrow-up-right',
  'mail.openInMail': 'mail',
  'issue.openConversation': 'sparkle',
  'issue.askAssistant': 'sparkle',
  'issue.runRecipe': 'sparkle',
  'assistant.applyShownDraft': 'comment',
  'assistant.editShownDraft': 'pencil',
  'assistant.discardShownDraft': 'close',
  'assistant.regenerateShown': 'back',
  'assistant.stopShown': 'stop',
  'assistant.newConversation': 'plus',
  'assistant.deleteConversation': 'close',
  'assistant.find': 'search',
  'assistant.toggleHistory': 'sidebar-left',
  'assistant.addRepository': 'branch',
  'assistant.toggleSidebar': 'sidebar-right',
  'assistant.openInMain': 'arrow-up-right',
  'assistant.moveToSidebar': 'dock',
  'assistant.history': 'history',
  'assistant.newSidebarChat': 'plus',
  'assistant.deleteSidebarChat': 'close',
  'assistant.addAsComment': 'comment',
  'issue.generateField': 'sparkle',
  'issue.acceptSuggestion': 'check-circle',
  'issue.editSuggestion': 'pencil',
  'issue.discardSuggestion': 'close',
  'issue.showSuggestion': 'sparkle',
  'recipes.new': 'plus',
  'recipes.import': 'file',
  'recipes.export': 'file',
  'recipes.exportSelected': 'file',
  'recipes.duplicate': 'sparkle',
  'recipes.delete': 'close',
  'recipes.restoreDefaults': 'back',
  'recipes.startClean': 'close',
};

interface Row extends PaletteRowView {
  /** Section id: `selection`, `issues`, or a `PaletteSection`. */
  section: string;
  /** Text matched besides the label (the section title). */
  context: string;
  run: () => void;
  /** Global commands are remembered as recent. */
  global: boolean;
  /** Runs with the palette still open (the Jira lookup reports back in it). */
  stay?: boolean;
  /** Ranks above every match (an operator being completed). */
  first?: boolean;
}

/** A ⌘K lookup in Jira of what was typed, as a key, and how it went. */
interface Lookup {
  /** The query it was run for; a new query starts over. */
  query: string;
  state: 'running' | 'missing' | 'failed';
  key: string;
  error?: string;
}

/**
 * The ⌘K command menu. Lists the commands that apply to the shown page's
 * selection (published with `usePaletteContext`), then global commands from
 * the catalog's `palette` fields, then local issues matching the query.
 * Every row runs a command by id after the palette closes.
 */
export function CommandPaletteContainer() {
  // The key bar follows Show key hints (⌘/), as every list's does.
  const prefs = useStore('app.preferences');
  const keyHintsShown = prefs?.keyHints !== false;
  const { keysFor } = usePlatform();
  const sheet = usePaletteSheet();
  const { open, close, setActiveId } = sheet;
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<PaletteSelection | null>(null);
  const [recent, setRecent] = usePersistentState<string[]>(
    'relay.palette.recent',
    [],
  );
  // A leading `>` searches commands only, as VS Code's: no issues,
  // operators or Jira lookup; the text after it is what's matched.
  const commandsOnly = query.trimStart().startsWith('>');
  const typed = commandsOnly ? query.trimStart().slice(1) : query;
  const search = useIssueSearch(open && !commandsOnly ? query : '');
  // Operators (`comment:`, `is:open`) make the query an issue search only.
  const operators = !commandsOnly && hasSearchOperators(query);
  const recipes = useRecipes().data;
  const offline = useSyncStatus().state === 'offline';
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const undo = useStore('app.undo');
  // Undo and Redo name what they would do, and hide when they can't.
  const undoRows: Partial<Record<CommandId, string | null>> = {
    'app.undo': undo.canUndo
      ? undo.undoLabel
        ? `Undo ${undo.undoLabel}`
        : 'Undo'
      : null,
    'app.redo': undo.canRedo
      ? undo.redoLabel
        ? `Redo ${undo.redoLabel}`
        : 'Redo'
      : null,
  };

  const show = (typed = '') => {
    setSelection(currentPaletteSelection());
    setQuery(typed);
    setLookup(null);
    sheet.show();
  };
  useCommandHandler('view.focusSearch', (params) =>
    open && !params?.query ? close() : show(params?.query),
  );

  // Every row the palette could show right now, before filtering.
  const rows: Row[] = [];
  if (open) {
    const catalog = Object.entries(COMMANDS) as [CommandId, CommandSpec][];
    for (const [id, spec] of catalog) {
      const palette = spec.palette;
      if (!palette || operators || !canRunCommand(id)) continue;
      const label = palette.title ?? spec.title;
      const keys = keysFor(palette.keysOf ?? id);
      const run = (params: unknown) => () =>
        void runCommand(id, params as never);

      if (palette.appliesTo) {
        if (!selection?.kinds.includes(palette.appliesTo)) continue;
        if (palette.single && selection.count !== 1) continue;
        if (selection.page && LIST_ONLY_COMMANDS.has(id)) continue;
        // A suggestion's commands: only while one waits for the issue.
        if (
          SUGGESTION_COMMANDS.has(id) &&
          !hasWaitingSuggestion(selection.issueKeys[0] ?? '')
        )
          continue;
        if (
          DRAFT_COMMANDS.has(id) &&
          !selection.issueKeys.some(isDraftIssueKey)
        )
          continue;
        const issueKeys = selection.issueKeys
          .filter((key) => !DRAFT_COMMANDS.has(id) || isDraftIssueKey(key))
          .slice(0, MAX_RUN);
        rows.push({
          id: `palette:${id}`,
          section: 'selection',
          context: palette.keywords ?? '',
          icon: ICONS[id] ?? 'chevron',
          label: label.includes('{key}')
            ? issueKeys.length === 1
              ? label.replace('{key}', issueKeys[0])
              : spec.title
            : label,
          keys,
          global: false,
          run:
            palette.appliesTo === 'issue'
              ? () => issueKeys.forEach((key) => run({ key })())
              : run(undefined),
        });
        continue;
      }

      const section = palette.section;
      if (!section) continue;
      const undoLabel = undoRows[id];
      if (undoLabel === null) continue;
      const entries = (
        palette.entries ?? [{ title: label, params: undefined }]
      ).map((entry) => (undoLabel ? { ...entry, title: undoLabel } : entry));
      const several = entries.length > 1;
      entries.forEach((entry, index) => {
        rows.push({
          id: several ? `palette:${id}#${index}` : `palette:${id}`,
          section,
          context: palette.keywords
            ? `${PALETTE_SECTIONS[section]} ${palette.keywords}`
            : PALETTE_SECTIONS[section],
          icon: ICONS[id] || 'chevron',
          label: entry.title,
          keys: several ? [] : keys,
          global: true,
          run: run(entry.params),
        });
      });
    }
    // One issue selected: each of its recipes runs on it (`issue.runRecipe`).
    const recipeKey =
      selection?.kinds.includes('issue') && selection.count === 1
        ? selection.issueKeys[0]
        : undefined;
    if (recipeKey && !operators && canRunCommand('issue.runRecipe')) {
      const hasRepos = (prefs?.repositories.length ?? 0) > 0;
      for (const recipe of issueRecipes(recipes ?? []).filter(
        (recipe) => hasRepos || !recipe.needsCode,
      )) {
        rows.push({
          id: `palette:recipe:${recipe.id}`,
          section: 'selection',
          context: 'assistant ai recipe draft',
          icon: recipeIcon(recipe.icon),
          label: `${recipe.name} for ${recipeKey}`,
          keys: [],
          global: false,
          run: () =>
            void runCommand('issue.runRecipe', {
              key: recipeKey,
              recipeId: recipe.id,
            }),
        });
      }
    }
    if (query.trim() && !commandsOnly) {
      for (const issue of search.data ?? []) {
        rows.push({
          id: `palette:issue:${issue.key}`,
          section: 'issues',
          context: issue.key,
          status: statusKind(issue.status),
          issueKey: issue.key,
          type: issueTypeView(issue.type),
          label: issue.summary,
          excerpt: matchExcerpt(issue),
          meta: issue.status.name,
          keys: [],
          global: false,
          run: () => void runCommand('issue.open', { key: issue.key }),
        });
      }
      // Nothing stored matches: offer to look it up in Jira, as a key
      // (⌘P also searches Jira's text).
      if (
        search.status === 'ready' &&
        search.data?.length === 0 &&
        !operators
      ) {
        rows.push(lookupRow(query.trim()));
      }
      // The operator or value being typed, completed in place.
      const completing = /\S*:\S*$/.test(query);
      const suggestions = searchSuggestions(query);
      for (const suggestion of suggestions) {
        rows.push({
          id: `palette:operator:${suggestion.label}`,
          section: 'operators',
          context: '',
          icon: 'filter',
          label: suggestion.label,
          meta: suggestion.hint,
          keys: [],
          global: false,
          stay: true,
          first: completing,
          run: () => {
            setQuery(suggestion.query);
            setActiveId(undefined);
          },
        });
      }
      // Every operator, explained, in Settings › Search.
      if (suggestions.length > 0 || operators) {
        rows.push({
          id: 'palette:operators',
          section: 'operators',
          context: '',
          icon: 'info',
          label: 'All search operators…',
          keys: [],
          global: false,
          first: completing,
          run: () => void runCommand('settings.open', { section: 'search' }),
        });
      }
    }
  }

  const titles: Record<string, string> = {
    selection: !selection
      ? ''
      : selection.count > 1
        ? `${selection.count} selected`
        : (selection.key ?? selection.title ?? ''),
    issues: 'Issues',
    recent: 'Recent',
    operators: 'Search operators',
    ...PALETTE_SECTIONS,
  };
  const order = [
    'selection',
    'issues',
    'recent',
    ...(Object.keys(PALETTE_SECTIONS) as PaletteSection[]),
    'operators',
  ];

  const needle = typed.trim().toLowerCase();
  // What an issue's summary is highlighted by: the words, not operators.
  const words = operators ? searchFreeText(query).toLowerCase() : needle;
  let sections: PaletteSectionView[];
  if (!needle) {
    // Recently run global commands first, out of their own sections.
    const recentRows = recent
      .map((id) => rows.find((row) => row.global && row.id === id))
      .filter((row): row is Row => !!row)
      .slice(0, MAX_RECENT);
    const grouped = (id: string) =>
      id === 'recent'
        ? recentRows
        : rows.filter((row) => row.section === id && !recentRows.includes(row));
    sections = order.map((id) => ({
      id,
      title: titles[id],
      rows: grouped(id),
    }));
  } else {
    const scored = rows.flatMap((row) => {
      const hit = row.first
        ? { score: -1 }
        : row.section === 'operators'
          ? { score: 3 }
          : row.section === 'issues'
            ? (words && scoreOf(row.label, row.context, words)) || {
                score: 5,
              }
            : scoreOf(row.label, row.context, needle);
      // An issue's key matching counts as a prefix match.
      const keyHit =
        row.issueKey?.toLowerCase().startsWith(needle) &&
        ({ score: 0 } as const);
      return hit ? [{ row, ...hit, ...keyHit }] : [];
    });
    sections = order
      .map((id) => {
        const hits = scored
          .filter((hit) => hit.row.section === id)
          .sort((a, b) => a.score - b.score);
        return {
          id,
          best: hits[0]?.score ?? Infinity,
          title: titles[id],
          rows: hits.map((hit) => ({ ...hit.row, match: hit.match })),
        };
      })
      .sort((a, b) => a.best - b.best);
  }
  sections = sections.filter((section) => section.rows.length > 0);

  const flat = sections.flatMap((section) => section.rows as Row[]);

  // Found: the issue opens; otherwise the row says why.
  const runLookup = async (typed: string) => {
    const key = typed.toUpperCase();
    setLookup({ query: typed, state: 'running', key });
    try {
      const result = await runCommand('issues.lookup', { key: typed });
      if (!result?.found) {
        setLookup({ query: typed, state: 'missing', key });
        return;
      }
      close();
      void runCommand('issue.open', { key: result.key });
    } catch (error) {
      setLookup({
        query: typed,
        state: 'failed',
        key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  function lookupRow(typed: string): Row {
    const current = lookup?.query === typed ? lookup : null;
    const base = {
      id: 'palette:lookup',
      section: 'issues',
      context: '',
      icon: 'search' as const,
      keys: [],
      global: false,
      stay: true,
    };
    if (current?.state === 'running') {
      return {
        ...base,
        label: `Looking up ${current.key}…`,
        run: () => undefined,
      };
    }
    if (current?.state === 'missing') {
      return {
        ...base,
        label: `${current.key} isn’t in Jira, or you can’t see it`,
        run: () => void runLookup(typed),
      };
    }
    if (current?.state === 'failed') {
      return {
        ...base,
        label: `Couldn’t look up ${current.key}`,
        meta: current.error && cleanIpcError(current.error),
        run: () => void runLookup(typed),
      };
    }
    return {
      ...base,
      label: `Look up “${typed}” in Jira`,
      meta: offline ? 'Jira is offline' : undefined,
      run: offline ? () => undefined : () => void runLookup(typed),
    };
  }

  const runRow = (row: Row) => {
    if (row.global) {
      setRecent((ids) =>
        [row.id, ...ids.filter((id) => id !== row.id)].slice(0, MAX_RECENT * 2),
      );
    }
    if (!row.stay) close();
    row.run();
  };

  const { active, onKeyDown } = usePaletteRows(sheet, flat, {
    exactModifiers: true,
    onEnter: runRow,
    onKey: (event) => {
      if (event.key !== 'Backspace' || query !== '' || !selection) {
        return false;
      }
      // Drop the selection: only global commands are left.
      event.preventDefault();
      setSelection(null);
      setActiveId(undefined);
      return true;
    },
  });

  if (!open) return null;

  const chip = selection
    ? selection.count > 1
      ? { text: `${selection.count} selected` }
      : {
          issueKey: selection.key,
          type: selection.type ? issueTypeView(selection.type) : undefined,
          text: selection.title ?? '',
        }
    : undefined;

  return (
    <CommandPalettePresenter
      chip={chip}
      query={query}
      placeholder="Search, or type > for commands…"
      listId={LIST_ID}
      sections={sections}
      activeId={active?.id}
      hints={keyHintsShown ? HINTS : undefined}
      note={needle && !commandsOnly ? SEARCH_NOTE : undefined}
      onQueryChange={(next) => {
        setQuery(next);
        setActiveId(undefined);
      }}
      onKeyDown={onKeyDown}
      onHover={setActiveId}
      onRun={(id) => {
        const row = flat.find((candidate) => candidate.id === id);
        if (row) runRow(row);
      }}
      onDismiss={close}
    />
  );
}
