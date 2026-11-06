import { useState } from 'react';
import {
  paletteGroups,
  readPaletteQuery,
  rememberRecent,
  selectionHeading,
} from '../../shared/palette';
import type { SearchHit } from '../../shared/knowledge/api';
import { useIssueSearch } from '../data/useIssueSearch';
import { useKnowledgeSearch } from '../data/useKnowledge';
import { useRecipes } from '../data/useRecipes';
import { useSyncStatus } from '../data/useSyncStatus';
import {
  commandPaletteRows,
  selectionChip,
  type CommandPaletteRow,
  type PaletteAction,
} from '../view-models/commandPaletteRows';
import { SEARCH_NOTE } from '../view-models/issueSearchMatch';
import { pluginPaletteEntries, selectionSlots } from '../view-models/plugins';
import { runPaletteCalls } from './paletteCalls';
import { canRunCommand, useCommandHandler } from './useCommands';
import { useDebouncedValue } from './useDebouncedValue';
import { hasWaitingSuggestion } from './useFieldTabRequest';
import { useKeyHintsShown } from './useKeyHintsShown';
import {
  currentPaletteSelection,
  type PaletteSelection,
} from './usePaletteContext';
import { usePaletteLookup } from './usePaletteLookup';
import { useShownSlots } from './usePluginSlot';
import { usePaletteRows, usePaletteSheet } from './usePaletteSheet';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/** How long typing pauses before ⌘K searches commits, docs and files (ms). */
const FOUND_PAUSE = 150;
/** What ⌘K finds beyond issues: their text is the Issues section's already. */
const FOUND_KINDS: SearchHit['kind'][] = ['commit', 'doc'];

const HINTS = [
  { keys: ['↑', '↓'], label: 'Navigate' },
  { keys: ['↵'], label: 'Run' },
  { keys: ['Esc'], label: 'Close' },
];

/**
 * ⌘K's state, rows and keys. The rows come from the catalog and the page's
 * selection (`commandPaletteRows`), a query ranks them (`paletteGroups`), and
 * each runs after the palette closes.
 */
export function useCommandPalette() {
  const prefs = useStore('app.preferences');
  const keyHintsShown = useKeyHintsShown();
  const { keysFor } = usePlatform();
  const sheet = usePaletteSheet();
  const { open, close, setActiveId } = sheet;
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<PaletteSelection | null>(null);
  const [recent, setRecent] = usePersistentState<string[]>(
    'relay.palette.recent',
    [],
  );
  const read = readPaletteQuery(query);
  const search = useIssueSearch(open && !read.commandsOnly ? query : '');
  // Commits, docs and file paths: asked of the index's process after a pause.
  const foundText = useDebouncedValue(
    open && !read.commandsOnly && !read.operators && query.trim().length >= 3
      ? query.trim()
      : '',
    FOUND_PAUSE,
  );
  const found = useKnowledgeSearch(foundText, FOUND_KINDS);
  const recipes = useRecipes().data;
  const offline = useSyncStatus().state === 'offline';
  const undo = useStore('app.undo');
  const plugins = useStore('plugins.list');
  const slots = useShownSlots();
  const { lookup, runLookup, clearLookup } = usePaletteLookup(close);

  const show = (typed = '') => {
    setSelection(currentPaletteSelection());
    setQuery(typed);
    clearLookup();
    sheet.show();
  };
  useCommandHandler('view.focusSearch', (params) =>
    open && !params?.query ? close() : show(params?.query),
  );

  const rows = open
    ? commandPaletteRows({
        query,
        read,
        selection,
        undo,
        recipes: recipes ?? [],
        plugins: pluginPaletteEntries(plugins, {
          ...slots,
          ...selectionSlots(selection?.issueKeys ?? []),
        }),
        hasRepositories: (prefs?.repositories.length ?? 0) > 0,
        issues: search.data ?? [],
        found: foundText && foundText === query.trim() ? found.data : undefined,
        done: search.status === 'ready',
        lookup,
        offline,
        keysFor,
        canRun: canRunCommand,
        hasSuggestion: hasWaitingSuggestion,
      })
    : [];
  const sections = paletteGroups(rows, {
    needle: read.needle,
    words: read.words,
    recent,
    selectionTitle: selectionHeading(selection),
  });
  const flat = sections.flatMap((section) => section.rows);

  const perform = (action: PaletteAction) => {
    if (action.kind === 'run') runPaletteCalls(action.calls);
    else if (action.kind === 'lookup') void runLookup(action.typed);
    else if (action.kind === 'complete') {
      setQuery(action.query);
      setActiveId(undefined);
    }
  };
  const runRow = (row: CommandPaletteRow) => {
    if (row.global) setRecent((ids) => rememberRecent(ids, row.id));
    if (!row.stay) close();
    perform(row.action);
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

  return {
    open,
    chip: selectionChip(selection),
    query,
    sections,
    activeId: active?.id,
    hints: keyHintsShown ? HINTS : undefined,
    note: read.needle && !read.commandsOnly ? SEARCH_NOTE : undefined,
    onQueryChange: (next: string) => {
      setQuery(next);
      setActiveId(undefined);
    },
    onKeyDown,
    onHover: setActiveId,
    onRun: (id: string) => {
      const row = flat.find((candidate) => candidate.id === id);
      if (row) runRow(row);
    },
    onDismiss: close,
  };
}
