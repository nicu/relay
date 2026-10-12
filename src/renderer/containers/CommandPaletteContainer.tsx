import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  COMMANDS,
  PALETTE_SECTIONS,
  type CommandId,
  type CommandSpec,
  type PaletteSection,
} from '../../shared/commands';
import { statusKind } from '../../shared/workflow';
import { useIssueSearch } from '../data/useIssueSearch';
import { useSyncStatus } from '../data/useSyncStatus';
import {
  canRunCommand,
  runCommand,
  useCommandHandler,
} from '../hooks/useCommands';
import { useIssueCursor } from '../hooks/useIssueCursor';
import {
  currentPaletteSelection,
  type PaletteSelection,
} from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import {
  CommandPalettePresenter,
  type PaletteRowView,
  type PaletteSectionView,
} from '../presenters/CommandPalettePresenter';
import type { IconName } from '../primitives';

const LIST_ID = 'command-palette-list';
/** Where an issue matched, before its excerpt. */
const MATCH_LABELS = { description: 'Description', comments: 'Comments' };
/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_RUN = 5;
const MAX_RECENT = 3;

const HINTS = [
  { keys: ['↑', '↓'], label: 'Navigate' },
  { keys: ['↵'], label: 'Run' },
  { keys: ['Esc'], label: 'Close' },
];

const ICONS: Partial<Record<CommandId, IconName>> = {
  'inbox.done': 'check-circle',
  'inbox.dismiss': 'circle-slash',
  'inbox.snooze': 'snooze',
  'inbox.comment': 'comment',
  'inbox.toggleRead': 'dot-hollow',
  'issue.open': 'inbox',
  'issue.openInBrowser': 'external',
  'issue.copyKey': 'link',
  'issue.copyLink': 'link',
  'nav.back': 'back',
  'nav.forward': 'forward',
  'view.toggleSidebar': 'sidebar-left',
  'view.toggleInspector': 'sidebar-right',
  'issues.showList': 'list',
  'issues.showBoard': 'board',
  'issues.toggleDisplayOptions': 'sliders',
  'inbox.toggleDisplayOptions': 'sliders',
  'inbox.markAllRead': 'dot-hollow',
  'inbox.markAllUnread': 'dot-filled',
  'inbox.clearRead': 'inbox-clear',
  'inbox.clearAll': 'inbox-clear',
  'inbox.toggleSnoozed': 'clock',
  'week.toggleDisplayOptions': 'sliders',
  'issues.refresh': 'status-change',
  'app.setTheme': 'system',
  'app.undo': 'back',
  'app.redo': 'forward',
  'rules.new': 'plus',
  'rules.import': 'flow',
  'rules.export': 'flow',
  'rules.dryRunAll': 'rule',
  'rules.dryRun': 'rule',
  'rules.toggle': 'check-circle',
  'rules.duplicate': 'rule',
  'rules.delete': 'close',
  'rules.exportSelected': 'flow',
};
const PAGE_ICONS: Record<string, IconName> = {
  'needs-me': 'inbox',
  'my-work': 'my-work',
  week: 'calendar',
  flow: 'flow',
  notifications: 'bell',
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
}

/** A ⌘K lookup in Jira of what was typed, as a key, and how it went. */
interface Lookup {
  /** The query it was run for; a new query starts over. */
  query: string;
  state: 'running' | 'missing' | 'failed';
  key: string;
  error?: string;
}

interface Scored {
  score: number;
  match?: [number, number];
}

/**
 * How well `label` matches `query` (lower case): 0 prefix, 1 word start,
 * 2 substring, 3 via its section, 4 letters in order; null for no match.
 */
function scoreOf(label: string, context: string, query: string): Scored | null {
  const text = label.toLowerCase();
  let at = text.indexOf(query);
  if (at === 0) return { score: 0, match: [0, query.length] };
  let first: number | undefined;
  while (at > 0) {
    first ??= at;
    if (/[\s\-–—:/(]/.test(text[at - 1])) {
      return { score: 1, match: [at, at + query.length] };
    }
    at = text.indexOf(query, at + 1);
  }
  if (first !== undefined) {
    return { score: 2, match: [first, first + query.length] };
  }
  if (`${context} ${text}`.toLowerCase().includes(query)) return { score: 3 };
  let from = 0;
  for (const char of query.replace(/\s+/g, '')) {
    from = text.indexOf(char, from) + 1;
    if (from === 0) return null;
  }
  return { score: 4 };
}

/**
 * The ⌘K command menu. Lists the commands that apply to the shown page's
 * selection (published with `usePaletteContext`), then global commands from
 * the catalog's `palette` fields, then local issues matching the query.
 * Every row runs a command by id after the palette closes.
 */
export function CommandPaletteContainer() {
  const { keysFor } = usePlatform();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<PaletteSelection | null>(null);
  const [activeId, setActiveId] = useState<string>();
  const [recent, setRecent] = usePersistentState<string[]>(
    'jiraAssistant.palette.recent',
    [],
  );
  const returnFocus = useRef<Element | null>(null);
  const search = useIssueSearch(open ? query : '');
  const offline = useSyncStatus().state === 'offline';
  const [, setIssueCursor] = useIssueCursor();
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

  const show = () => {
    returnFocus.current = document.activeElement;
    setSelection(currentPaletteSelection());
    setQuery('');
    setActiveId(undefined);
    setLookup(null);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  };
  useCommandHandler('view.focusSearch', () => (open ? close() : show()));

  // Every row the palette could show right now, before filtering.
  const rows: Row[] = [];
  if (open) {
    const catalog = Object.entries(COMMANDS) as [CommandId, CommandSpec][];
    for (const [id, spec] of catalog) {
      const palette = spec.palette;
      if (!palette || !canRunCommand(id)) continue;
      const label = palette.title ?? spec.title;
      const run = (params: unknown) => () =>
        void runCommand(id, params as never);

      if (palette.appliesTo) {
        if (!selection?.kinds.includes(palette.appliesTo)) continue;
        if (palette.single && selection.count !== 1) continue;
        const keys = selection.issueKeys.slice(0, MAX_RUN);
        rows.push({
          id: `palette:${id}`,
          section: 'selection',
          context: '',
          icon: ICONS[id] ?? 'chevron',
          label,
          keys: keysFor(id),
          global: false,
          run:
            palette.appliesTo === 'issue'
              ? () => keys.forEach((key) => run({ key })())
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
        const page = (entry.params as { page?: string } | undefined)?.page;
        rows.push({
          id: several ? `palette:${id}#${index}` : `palette:${id}`,
          section,
          context: PALETTE_SECTIONS[section],
          icon: (page && PAGE_ICONS[page]) || ICONS[id] || 'chevron',
          label: entry.title,
          keys: several ? [] : keysFor(id),
          global: true,
          run: run(entry.params),
        });
      });
    }
    if (query.trim()) {
      for (const issue of search.data ?? []) {
        rows.push({
          id: `palette:issue:${issue.key}`,
          section: 'issues',
          context: issue.key,
          status: statusKind(issue.status),
          issueKey: issue.key,
          label: issue.summary,
          excerpt: issue.match && {
            label: MATCH_LABELS[issue.match.field],
            runs: issue.match.excerpt,
          },
          meta: issue.status.name,
          keys: [],
          global: false,
          run: () => void runCommand('issue.open', { key: issue.key }),
        });
      }
      // Nothing stored matches: offer to look it up in Jira, as a key
      // (free-text Jira search is intentionally off for now).
      if (search.status === 'ready' && search.data?.length === 0) {
        rows.push(lookupRow(query.trim()));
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
    ...PALETTE_SECTIONS,
  };
  const order = [
    'selection',
    'issues',
    'recent',
    ...(Object.keys(PALETTE_SECTIONS) as PaletteSection[]),
  ];

  const needle = query.trim().toLowerCase();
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
      const hit =
        row.section === 'issues'
          ? (scoreOf(row.label, row.context, needle) ?? { score: 5 })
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
  const active = flat.find((row) => row.id === activeId) ?? flat[0];

  useEffect(() => {
    if (active)
      document.getElementById(active.id)?.scrollIntoView({ block: 'nearest' });
  }, [active?.id]);

  // Found: Searched for, with the issue open; otherwise the row says why.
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
      void runCommand('nav.open', { page: 'searched' });
      setIssueCursor({ view: 'searched', key: result.key });
      void runCommand('view.showInspector', undefined);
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
        meta: current.error?.replace(
          /^Error invoking remote method '[^']*': (?:\w*Error: )?/,
          '',
        ),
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

  const move = (step: 1 | -1) => {
    if (flat.length === 0) return;
    const index = active ? flat.indexOf(active) : -1;
    const next = Math.max(0, Math.min(flat.length - 1, index + step));
    setActiveId(flat[next].id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const plain = !event.metaKey && !event.altKey && !event.shiftKey;
    const ctrl = plain && event.ctrlKey;
    if (
      (event.key === 'ArrowDown' && plain && !ctrl) ||
      (ctrl && event.key === 'n')
    ) {
      event.preventDefault();
      move(1);
    } else if (
      (event.key === 'ArrowUp' && plain && !ctrl) ||
      (ctrl && event.key === 'p')
    ) {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) runRow(active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      event.preventDefault();
    } else if (event.key === 'Backspace' && query === '' && selection) {
      // Drop the selection: only global commands are left.
      event.preventDefault();
      setSelection(null);
      setActiveId(undefined);
    }
  };

  if (!open) return null;

  const chip = selection
    ? selection.count > 1
      ? { text: `${selection.count} selected` }
      : { issueKey: selection.key, text: selection.title ?? '' }
    : undefined;

  return (
    <CommandPalettePresenter
      chip={chip}
      query={query}
      placeholder="Type a command or search…"
      listId={LIST_ID}
      sections={sections}
      activeId={active?.id}
      hints={HINTS}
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
