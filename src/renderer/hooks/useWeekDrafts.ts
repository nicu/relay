import type { WorklogDraft } from '../../shared/data/models';
import { generateParams } from '../../shared/timesheet';
import { draftsOn } from '../../shared/week-view';
import { useMutation } from '../data/useMutation';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useDraftMenus } from './useDraftMenus';
import { useWeekCursor } from './useWeekCursor';

/**
 * The Timesheet's drafts: the Drafts menu, and accepting or discarding the
 * selected ones (A, ⌫) or all the range shows (⇧A, ⇧⌫).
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
  const accept = useMutation('worklogDraftsAccept');
  const discard = useMutation('worklogDraftsDiscard');
  const pin = useMutation('worklogDraftsPin');
  const picked = drafts.filter((d) => selection.has(d.id));
  const shown = draftsOn(drafts, dates);
  const idsOf = (list: WorklogDraft[]) => list.map((d) => d.id);

  useCommandHandler('timesheet.draftsMenu', () => {
    const generate = () =>
      void runCommand(
        'timesheet.generate',
        generateParams(cursor.range, cursor.date, weekStartsOn),
      );
    void menu.show(
      rangeEntries(`Generate Drafts for ${title}`, generate, shown.length),
    );
  });

  // A failure says so, in the toast.
  const report = async (verb: string, done: Promise<string | undefined>) => {
    const error = await done;
    if (error)
      void runCommand('app.toast', {
        message: `Couldn’t ${verb} drafts: ${cleanIpcError(error)}`,
      });
  };
  const acceptIds = (ids: string[]) =>
    void report('accept', accept.run({ ids }));
  const discardIds = (ids: string[]) =>
    void report('discard', discard.run({ ids }));

  useCommandHandler(
    'timesheet.acceptDrafts',
    (params) => acceptIds(params?.ids ?? idsOf(picked)),
    picked.length > 0,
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
    () => acceptIds(idsOf(shown)),
    shown.length > 0,
  );
  useCommandHandler(
    'timesheet.discardAllDrafts',
    () => discardIds(idsOf(shown)),
    shown.length > 0,
  );

  return menu;
}
