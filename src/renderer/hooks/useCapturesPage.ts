import { useMemo } from 'react';
import { revealLabel } from '../../shared/window-frame';
import { usePlatform } from './usePlatform';
import type { Capture } from '../../shared/captures';
import { useCaptures } from '../data/useCaptures';
import { useMutation } from '../data/useMutation';
import {
  CAPTURE_KINDS,
  captureSubject,
  capturesOfKind,
  type CapturesFilter,
} from '../view-models/capturesPage';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useEntityListPage } from './useEntityListPage';
import { useListFilter } from './useListFilter';

const idOf = (capture: Capture) => capture.id;

/** What each action on a capture runs: always a command, by name. */
export const captureCommands = {
  open: (capture: Capture) =>
    void runCommand('browser.openCapture', { id: capture.id }),
  reveal: (capture: Capture) =>
    void runCommand('browser.revealCapture', { id: capture.id }),
  copy: (capture: Capture) => {
    if (capture.kind === 'screenshot')
      void runCommand('browser.copyCapture', { id: capture.id });
  },
};

/**
 * The Captures page's state and handlers (docs/plans/browser-bridge.md ›
 * Captures), on the list pages' hook (`useEntityListPage`) as the Errors
 * page's: the list by kind, the open capture (the panel's), several
 * selected, ⌘C copying a screenshot, the capture commands (⌘K), the row
 * menu. Deleting is an undo step.
 */
export function useCapturesPage() {
  const entry = useCommandEntry();
  const { platform } = usePlatform();
  const [filter, setFilter] = useListFilter<CapturesFilter>('captures');
  const captures = useCaptures();
  const remove = useMutation('captureDelete');

  const all = useMemo(
    () => capturesOfKind(captures.data ?? [], filter),
    [captures.data, filter],
  );

  const page = useEntityListPage<Capture>({
    page: 'captures',
    all,
    shown: all,
    idOf,
    status: captures.status,
    multiple: true,
    activate: captureCommands.open,
    keys: { 'captures.copySelected': captureCommands.copy },
    palette: (current, picked) => ({
      kinds: ['capture'],
      count: picked.length,
      title:
        picked.length > 1
          ? `${picked.length} captures`
          : `${CAPTURE_KINDS[current.kind]} · ${captureSubject(current)}`,
      issueKeys: [],
    }),
    header: (target) => CAPTURE_KINDS[target.kind],
    menu: (target) => [
      entry('captures.openSelected', undefined, { label: 'Open' }),
      entry('captures.revealSelected', undefined, {
        label: revealLabel(platform),
      }),
      ...(target.kind === 'screenshot' ? [entry('captures.copySelected')] : []),
    ],
    remove: {
      command: 'captures.deleteSelected',
      run: (targets) => void remove.run({ ids: targets.map(idOf) }),
      many: (count) => `Delete ${count} captures`,
    },
  });
  const { current } = page;

  const on = (run: (c: Capture) => void) => () => {
    if (current) run(current);
  };
  useCommandHandler(
    'captures.openSelected',
    on(captureCommands.open),
    !!current,
  );
  useCommandHandler(
    'captures.revealSelected',
    on(captureCommands.reveal),
    !!current,
  );
  useCommandHandler(
    'captures.copySelected',
    on(captureCommands.copy),
    current?.kind === 'screenshot',
  );

  return {
    ...page,
    captures,
    all,
    total: captures.data?.length ?? 0,
    filter,
    setFilter,
  };
}

export type CapturesPage = ReturnType<typeof useCapturesPage>;
