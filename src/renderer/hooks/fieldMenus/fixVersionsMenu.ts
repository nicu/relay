import { listTally } from '../../../shared/batch';
import { plural } from '../../../shared/format';
import {
  noChoices,
  toggledId,
  versionIds,
} from '../../../shared/field-choices';
import { readIssueFields } from '../../data/useIssueDetails';
import { runCommand } from '../useCommands';
import { changeMany } from './batch';
import { note, noneRow, type FieldMenu, type SetField } from './fieldMenu';

/**
 * The project's versions as a checklist (unreleased ones, and any its issues
 * have): a pick adds or removes one.
 */
export async function fixVersionsMenu(
  key: string,
  setField: SetField,
): Promise<FieldMenu | null> {
  const [details, choices] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.versionChoices', { key }),
  ]);
  if (!details) return null;
  const known = choices?.versions ?? [];
  const ids = versionIds(details.fixVersions, known);
  return {
    entries: [
      ...known.map((version) => ({
        label: version.name,
        checked: ids.includes(version.id),
        run: () =>
          void setField({
            key,
            field: 'fixVersions',
            value: toggledId(ids, version.id),
          }),
      })),
      ...(known.length === 0
        ? [note(noChoices('versions', navigator.onLine))]
        : []),
      { separator: true },
      noneRow(
        'None',
        ids.length === 0,
        () => void setField({ key, field: 'fixVersions', value: [] }),
      ),
    ],
    options: { label: `Fix versions of ${key}` },
  };
}

/**
 * A selection's fix versions: the first one's project's versions as a
 * checklist, checked when all of them have it (else how many); a pick
 * takes it off all, or adds it to those without, each in its own project's
 * version of that name.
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
    void changeMany('issue.editListMany', {
      keys: [...keys],
      field: 'fixVersions',
      ...change,
    });
  return {
    entries: [
      ...known.map((version) => {
        const count = countOf(version.name);
        const all = count === lists.length;
        return {
          label: version.name,
          checked: all,
          meta: count > 0 && !all ? `${count} of ${lists.length}` : undefined,
          run: () =>
            edit(all ? { remove: [version.name] } : { add: [version.name] }),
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
    options: { label: `Fix versions of ${plural(keys.length, 'issue')}` },
  };
}
