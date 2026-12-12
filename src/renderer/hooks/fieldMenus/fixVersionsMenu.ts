import { iconLead } from '../../view-models/menuLeads';
import { listTally } from '../../../shared/batch';
import { plural } from '../../../shared/format';
import { noChoices } from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { changeMany } from './batch';
import { note, noneRow, type FieldMenu } from './fieldMenu';

/**
 * The project's versions as a checklist (unreleased ones, and any its issues
 * have): a box adds or removes one and keeps the menu open.
 */
export function fixVersionsMenu(key: string): Promise<FieldMenu | null> {
  return fixVersionsMenuMany([key]);
}

/**
 * A selection's fix versions: the first one's project's versions as a
 * checklist, checked when all of them have it (else how many); a pick
 * takes it off all, or adds it to those without, each in its own project's
 * version of that name. Each pick adds or removes that one version, so
 * quick toggles never undo each other. One issue's menu is this, for one.
 */
export async function fixVersionsMenuMany(
  keys: readonly string[],
): Promise<FieldMenu | null> {
  const [read, choices] = await Promise.all([
    Promise.all(keys.map((key) => readIssueFields(key))),
    runCommand('issues.versionChoices', { key: keys[0] }),
  ]);
  const lists = read.flatMap((details) =>
    details ? [details.fixVersions] : [],
  );
  if (lists.length === 0) return null;
  const known = choices?.versions ?? [];
  const tally = listTally(lists);
  const countOf = (name: string) =>
    tally.find(({ value }) => value === name)?.count ?? 0;
  const edit = (change: { add?: string[]; remove?: string[] }) =>
    void changeMany('issues.editListMany', {
      keys: [...keys],
      field: 'fixVersions',
      ...change,
    });
  return {
    entries: [
      ...known.map((version) => {
        const count = countOf(version.name);
        const all = count === lists.length;
        const change = () =>
          edit(all ? { remove: [version.name] } : { add: [version.name] });
        return {
          label: version.name,
          lead: iconLead('release'),
          checked: all,
          meta: count > 0 && !all ? `${count} of ${lists.length}` : undefined,
          toggle: change,
          run: change,
        };
      }),
      ...(known.length === 0
        ? [note(noChoices('versions', navigator.onLine))]
        : []),
      { separator: true },
      noneRow('None', tally.length === 0, () =>
        edit({ remove: tally.map(({ value }) => value) }),
      ),
    ],
    options: {
      label:
        keys.length === 1
          ? `Fix versions of ${keys[0]}`
          : `Fix versions of ${plural(keys.length, 'issue')}`,
      live: async () => (await fixVersionsMenuMany(keys))?.entries ?? [],
    },
  };
}
