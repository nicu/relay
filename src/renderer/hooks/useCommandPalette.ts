import { useUpcomingReleases } from '../data/useUpcomingReleases';
import { useEffect, useState } from 'react';
import {
  paletteGroups,
  readPaletteQuery,
  rememberRecent,
  selectionHeading,
} from '../../shared/palette';
import { renamedId } from '../../shared/renamed';
import { useIssueSearch } from '../data/useIssueSearch';
import { useSkills } from '../data/useSkills';
import { useSyncStatus } from '../data/useSyncStatus';
import {
  commandPaletteRows,
  selectionChip,
  type CommandPaletteRow,
  type PaletteAction,
} from '../view-models/commandPaletteRows';
import { SEARCH_NOTE } from '../view-models/issueSearchMatch';
import {
  pluginPaletteEntries,
  pluginSettingsEntries,
} from '../view-models/plugins';
import { runPaletteCalls } from './paletteCalls';
import { canRunCommand, useCommandHandler } from './useCommands';
import { hasWaitingSuggestion } from './useFieldTabRequest';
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

/**
 * ⌘K's state, rows and keys. The rows come from the catalog and the page's
 * selection (`commandPaletteRows`), a query ranks them (`paletteGroups`), and
 * each runs after the palette closes.
 */
export function useCommandPalette() {
  const prefs = useStore('app.preferences');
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
  const skills = useSkills().data;
  const playbooks = useStore('playbooks');
  const offline = useSyncStatus().state === 'offline';
  const undo = useStore('app.undo');
  const plugins = useStore('plugins.list');
  const accounts = useStore('accounts');
  const releases = useUpcomingReleases().data;
  const slots = useShownSlots();
  const { lookup, runLookup, clearLookup } = usePaletteLookup(close);

  const show = (typed = '') => {
    setSelection(currentPaletteSelection());
    clearLookup();
    // From ⌘P: what was typed there.
    const handed = sheet.show();
    setQuery(typed || handed || '');
  };
  useEffect(() => sheet.track(query), [sheet, query]);
  useCommandHandler('view.focusSearch', (params) =>
    open && !params?.query ? close() : show(params?.query),
  );

  const rows = open
    ? commandPaletteRows({
        query,
        read,
        selection,
        undo,
        skills: skills ?? [],
        playbooks,
        plugins: pluginPaletteEntries(plugins, slots),
        pluginSettings: pluginSettingsEntries(plugins),
        accounts,
        releases: releases ?? [],
        hasRepositories: (prefs?.repositories.length ?? 0) > 0,
        issues: search.data ?? [],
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
    // Rows picked before a command was renamed keep their place.
    recent: recent.map((id) =>
      id.startsWith('palette:')
        ? `palette:${renamedId('command', id.slice('palette:'.length))}`
        : id,
    ),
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

  const { active, onKeyDown, hover } = usePaletteRows(sheet, flat, {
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
    note: read.needle && !read.commandsOnly ? SEARCH_NOTE : undefined,
    onQueryChange: (next: string) => {
      setQuery(next);
      setActiveId(undefined);
    },
    onKeyDown,
    onHover: hover,
    onRun: (id: string) => {
      const row = flat.find((candidate) => candidate.id === id);
      if (row) runRow(row);
    },
    onDismiss: close,
  };
}
