import type { WorklogDraft } from '../../shared/data/models';
import { generateParams } from '../../shared/timesheet';
import { draftsOn } from '../../shared/week-view';
import { acceptScope } from '../view-models/timesheetDraft';
import { useAcceptTime } from './useAcceptTime';
import { cleanIpcError } from '../lib/ipcError';
import { errorMessage } from '../../shared/errors';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDraftMenus } from './useDraftMenus';
import { useWeekCursor } from './useWeekCursor';

/**
 * The Timesheet's drafts and timers' entries: the Drafts menu, and
 * accepting or discarding the selected ones (A, ⌫), or (⇧A, ⇧⌫) the
 * selection when there is one, else all the range shows. Answers the menu
 * and what Accept would take (`scope`, the header's step).
 */
export function useWeekDrafts({
  drafts,
  dates,
  selection,
  title,
  weekStartsOn,
}: {
  drafts: WorklogDraft[];
  /** The days the range shows. */
  dates: string[];
  selection: ReadonlySet<string>;
  title: string;
  weekStartsOn: number;
}) {
  const [cursor] = useWeekCursor();
  const menu = useMenuButton();
  const { rangeEntries } = useDraftMenus();
  const acceptTime = useAcceptTime();
  // Accept and Discard apply to the selection, else to all in view
  // (`acceptScope`): accepting takes drafts and stopped timers' entries
  // (docs/plans/playbooks.md › Timers), discarding and pinning only drafts.
  const scope = acceptScope(draftsOn(drafts, dates), selection, title);
  const picked = drafts.filter((d) => !d.timer && selection.has(d.id));
  const pickedToAccept = drafts.filter(
    (d) => selection.has(d.id) && (!d.timer || d.timer.runningSince === null),
  );
  const idsOf = (list: WorklogDraft[]) => list.map((d) => d.id);

  useCommandHandler('timesheet.draftsMenu', () => {
    const generate = () =>
      void runCommand(
        'timesheet.generate',
        generateParams(cursor.range, cursor.date, weekStartsOn),
      );
    // Making them again replaces the unpinned ones: say so when there are some.
    const again = scope.discard.ids.length > 0 ? ' again' : '';
    void menu.show(
      rangeEntries(`Create drafts${again} for ${title}`, generate, scope),
    );
  });

  // A failure says so, in the toast.
  const report = (verb: string, done: Promise<unknown>) =>
    void done.catch((error: unknown) =>
      runCommand('app.toast', {
        message: `Couldn’t ${verb} drafts: ${cleanIpcError(errorMessage(error))}`,
      }),
    );
  // Rounded and checked against each day's hours first (`useAcceptTime`).
  const acceptIds = (ids: string[]) => void acceptTime({ ids });
  const discardIds = (ids: string[]) =>
    report('discard', runCommand('timesheet.discardDrafts', { ids }));

  // The selection's, resolved here; the `main` commands take the ids.
  useCommandHandler(
    'timesheet.acceptDraftsSelected',
    () => acceptIds(idsOf(pickedToAccept)),
    pickedToAccept.length > 0,
  );
  useCommandHandler(
    'timesheet.discardDraftsSelected',
    () => discardIds(idsOf(picked)),
    picked.length > 0,
  );
  useCommandHandler(
    'timesheet.pinDraftsSelected',
    () =>
      report('pin', runCommand('timesheet.pinDrafts', { ids: idsOf(picked) })),
    picked.some((d) => !d.pinned),
  );
  useCommandHandler(
    'timesheet.unpinDraftsSelected',
    () =>
      report(
        'unpin',
        runCommand('timesheet.unpinDrafts', { ids: idsOf(picked) }),
      ),
    picked.some((d) => d.pinned),
  );
  useCommandHandler(
    'timesheet.acceptAllDrafts',
    () => acceptIds(scope.accept.ids),
    scope.accept.ids.length > 0,
  );
  useCommandHandler(
    'timesheet.discardAllDrafts',
    () => discardIds(scope.discard.ids),
    scope.discard.ids.length > 0,
  );

  return { ...menu, scope };
}
