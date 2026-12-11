import { useCallback } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { plural } from '../../shared/format';
import type { WorklogDraft } from '../../shared/data/models';
import type { AcceptScope } from '../view-models/timesheetDraft';
import { useAcceptTime } from './useAcceptTime';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * The timesheet drafts' menus, each entry its command: the Timesheet's
 * Drafts menu (generate for what it shows, accept or discard all of it) and
 * a draft's own (it, then its day's).
 */
export function useDraftMenus() {
  const { acceleratorFor } = usePlatform();
  const { autoFitDrafts } = useStore('app.preferences');
  const acceptTime = useAcceptTime();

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
      commandEntry(
        'timesheet.acceptAllDrafts',
        () => void runCommand('timesheet.acceptAllDrafts', undefined),
        {
          label: scope.accept.label,
          accelerator: acceleratorFor('timesheet.acceptAllDrafts'),
          enabled: scope.accept.ids.length > 0,
        },
      ),
      commandEntry(
        'timesheet.discardAllDrafts',
        () => void runCommand('timesheet.discardAllDrafts', undefined),
        {
          label: scope.discard.label,
          accelerator: acceleratorFor('timesheet.discardAllDrafts'),
          enabled: scope.discard.ids.length > 0,
        },
      ),
      { separator: true },
      commandEntry(
        'timesheet.toggleAutoFit',
        () => void runCommand('timesheet.toggleAutoFit', undefined),
        {
          accelerator: acceleratorFor('timesheet.toggleAutoFit'),
          checked: autoFitDrafts,
        },
      ),
    ],
    [acceleratorFor, autoFitDrafts],
  );

  /**
   * A draft's right-click menu: Accept, Edit…, Pin | Discard | the same for
   * every draft on its day.
   */
  const draftEntries = useCallback(
    (draft: WorklogDraft, dayDrafts: readonly WorklogDraft[]): MenuEntry[] => {
      const day = { ids: dayDrafts.map((d) => d.id) };
      return [
        { header: draft.issueKey },
        commandEntry(
          'timesheet.acceptDrafts',
          () => void acceptTime({ ids: [draft.id] }),
          {
            label: 'Accept',
            accelerator: acceleratorFor('timesheet.acceptDraftsSelected'),
          },
        ),
        commandEntry(
          'timesheet.editDraft',
          () => void runCommand('timesheet.editDraft', { id: draft.id }),
          { label: 'Edit…' },
        ),
        draft.pinned
          ? commandEntry(
              'timesheet.unpinDrafts',
              () =>
                void runCommand('timesheet.unpinDrafts', { ids: [draft.id] }),
              {
                label: 'Unpin',
                accelerator: acceleratorFor('timesheet.unpinDraftsSelected'),
              },
            )
          : commandEntry(
              'timesheet.pinDrafts',
              () => void runCommand('timesheet.pinDrafts', { ids: [draft.id] }),
              {
                label: 'Pin',
                accelerator: acceleratorFor('timesheet.pinDraftsSelected'),
              },
            ),
        { separator: true },
        commandEntry(
          'timesheet.discardDrafts',
          () => void runCommand('timesheet.discardDrafts', { ids: [draft.id] }),
          { label: 'Discard', accelerator: acceleratorFor('worklogs.delete') },
        ),
        { separator: true },
        commandEntry('timesheet.acceptDrafts', () => void acceptTime(day), {
          label: `Accept the day’s ${plural(dayDrafts.length, 'draft')}`,
        }),
        commandEntry(
          'timesheet.discardDrafts',
          () => void runCommand('timesheet.discardDrafts', day),
          { label: `Discard the day’s ${plural(dayDrafts.length, 'draft')}` },
        ),
      ];
    },
    [acceleratorFor, acceptTime],
  );

  return { rangeEntries, draftEntries };
}
