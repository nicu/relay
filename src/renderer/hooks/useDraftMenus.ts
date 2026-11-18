import { useCallback } from 'react';
import type { WorklogDraft } from '../../shared/data/models';
import type { AcceptScope } from '../view-models/timesheetDraft';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

const counted = (n: number) => `${n} ${n === 1 ? 'Draft' : 'Drafts'}`;

/**
 * The timesheet drafts' menus, each entry its command: the Timesheet's
 * Drafts menu (generate for what it shows, accept or discard all of it) and
 * a draft's own (it, then its day's).
 */
export function useDraftMenus() {
  const { acceleratorFor } = usePlatform();
  const { autoFitDrafts } = useStore('app.preferences');

  /** The header's Drafts menu: `generateLabel` names what it generates for. */
  const rangeEntries = useCallback(
    (
      generateLabel: string,
      generate: () => void,
      scope: AcceptScope,
    ): MenuEntry[] => [
      {
        label: generateLabel,
        accelerator: acceleratorFor('timesheet.generate'),
        run: generate,
      },
      { separator: true },
      // The selection's when something is selected, else all in view; the
      // rows say which.
      {
        label: scope.accept.label,
        accelerator: acceleratorFor('timesheet.acceptAllDrafts'),
        enabled: scope.accept.ids.length > 0,
        run: () => void runCommand('timesheet.acceptAllDrafts', undefined),
      },
      {
        label: scope.discard.label,
        accelerator: acceleratorFor('timesheet.discardAllDrafts'),
        enabled: scope.discard.ids.length > 0,
        run: () => void runCommand('timesheet.discardAllDrafts', undefined),
      },
      { separator: true },
      {
        label: 'Auto-fit Drafts',
        accelerator: acceleratorFor('timesheet.toggleAutoFit'),
        checked: autoFitDrafts,
        run: () => void runCommand('timesheet.toggleAutoFit', undefined),
      },
    ],
    [acceleratorFor, autoFitDrafts],
  );

  /** A draft's right-click menu: it, then every draft on its day. */
  const draftEntries = useCallback(
    (draft: WorklogDraft, dayDrafts: readonly WorklogDraft[]): MenuEntry[] => {
      const day = { ids: dayDrafts.map((d) => d.id) };
      return [
        { header: draft.issueKey },
        {
          label: 'Accept',
          accelerator: acceleratorFor('timesheet.acceptDrafts'),
          run: () =>
            void runCommand('timesheet.acceptDrafts', { ids: [draft.id] }),
        },
        {
          label: 'Edit…',
          run: () => void runCommand('timesheet.editDraft', { draft }),
        },
        draft.pinned
          ? {
              label: 'Unpin',
              accelerator: acceleratorFor('timesheet.unpinDrafts'),
              run: () =>
                void runCommand('timesheet.unpinDrafts', { ids: [draft.id] }),
            }
          : {
              label: 'Pin',
              accelerator: acceleratorFor('timesheet.pinDrafts'),
              run: () =>
                void runCommand('timesheet.pinDrafts', { ids: [draft.id] }),
            },
        {
          label: 'Discard',
          accelerator: acceleratorFor('worklog.delete'),
          run: () =>
            void runCommand('timesheet.discardDrafts', { ids: [draft.id] }),
        },
        { separator: true },
        {
          label: `Accept the Day’s ${counted(dayDrafts.length)}`,
          run: () => void runCommand('timesheet.acceptDrafts', day),
        },
        {
          label: `Discard the Day’s ${counted(dayDrafts.length)}`,
          run: () => void runCommand('timesheet.discardDrafts', day),
        },
      ];
    },
    [acceleratorFor],
  );

  return { rangeEntries, draftEntries };
}
