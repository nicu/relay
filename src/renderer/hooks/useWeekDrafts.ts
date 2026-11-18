import type { WorklogDraft } from '../../shared/data/models';
import { generateParams } from '../../shared/timesheet';
import { draftsOn } from '../../shared/week-view';
import { useMutation } from '../data/useMutation';
import { acceptScope } from '../view-models/timesheetDraft';
import { useAcceptTime } from './useAcceptTime';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDraftMenus } from './useDraftMenus';
import { useWeekCursor } from './useWeekCursor';

/**
 * The Timesheet's drafts and timers' entries: the Drafts menu, and
 * accepting or discarding the selected ones (A, ⌫), or (⇧A, ⇧⌫) the
 * selection when there is one, else all the range shows.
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
  const discard = useMutation('worklogDraftsDiscard');
  const pin = useMutation('worklogDraftsPin');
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
    void menu.show(rangeEntries(`Create Drafts for ${title}`, generate, scope));
  });

  // A failure says so, in the toast.
  const report = async (verb: string, done: Promise<string | undefined>) => {
    const error = await done;
    if (error)
      void runCommand('app.toast', {
        message: `Couldn’t ${verb} drafts: ${cleanIpcError(error)}`,
      });
  };
  // Rounded and checked against each day's hours first (`useAcceptTime`).
  const acceptIds = (ids: string[]) => void acceptTime({ ids });
  const discardIds = (ids: string[]) =>
    void report('discard', discard.run({ ids }));

  useCommandHandler(
    'timesheet.acceptDrafts',
    (params) => acceptIds(params?.ids ?? idsOf(pickedToAccept)),
    pickedToAccept.length > 0,
  );
  useCommandHandler(
    'timesheet.discardDrafts',
    (params) => discardIds(params?.ids ?? idsOf(picked)),
    picked.length > 0,
  );
  const pinIds = (ids: string[], pinned: boolean) =>
    void report(pinned ? 'pin' : 'unpin', pin.run({ ids, pinned }));
  useCommandHandler(
    'timesheet.pinDrafts',
    (params) => pinIds(params?.ids ?? idsOf(picked), true),
    picked.some((d) => !d.pinned),
  );
  useCommandHandler(
    'timesheet.unpinDrafts',
    (params) => pinIds(params?.ids ?? idsOf(picked), false),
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

  return menu;
}
