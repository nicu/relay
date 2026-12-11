import type { IssueStatus } from '../../shared/data/models';
import {
  DAY_FIELD,
  LABELS_FIELD,
  POINTS_FIELD,
} from '../../shared/field-choices';
import { plural } from '../../shared/format';
import { isOffScreen } from '../../shared/off-screen';
import { readIssueFields } from '../data/useIssueDetails';
import { changeMany, setFieldOfAll } from './fieldMenus/batch';
import { useMutation } from '../data/useMutation';
import { dateMenu } from './fieldMenus/dateMenu';
import { detailsMenu } from './fieldMenus/detailsMenu';
import { epicMenu } from './fieldMenus/epicMenu';
import { iconLead } from '../view-models/menuLeads';
import { nothing, sub, type FieldMenu } from './fieldMenus/fieldMenu';
import {
  fixVersionsMenu,
  fixVersionsMenuMany,
} from './fieldMenus/fixVersionsMenu';
import { labelsMenu, labelsMenuMany } from './fieldMenus/labelsMenu';
import { pointsMenu } from './fieldMenus/pointsMenu';
import { priorityMenu } from './fieldMenus/priorityMenu';
import { sprintMenu } from './fieldMenus/sprintMenu';
import { moveIssue, statusMenu, statusMenuMany } from './fieldMenus/statusMenu';
import type { MenuEntry } from './useContextMenu';
import { usePeopleMenu } from './usePeopleMenu';
import { useRelationMenus } from './useRelationMenus';
import { useStore } from './useStore';

export { movesUnknown } from '../../shared/field-choices';
export type { FieldMenu } from './fieldMenus/fieldMenu';

/**
 * An issue's field menus (status, priority, assignee, …): the same rows for
 * a label's menu (`issue.change*`) and for the issue menu's submenus. Each
 * pick goes to Jira through the outbox, so it works offline and undoes.
 * Each menu is its own file in `fieldMenus/`, its choices in
 * `shared/field-choices.ts`.
 */
export function useIssueFieldMenus() {
  const assign = useMutation('issueAssign');
  const { run: setField } = useMutation('issueSetField');
  const peopleMenu = usePeopleMenu();
  const relations = useRelationMenus();
  const site = useStore('jira.siteFields');

  // The assignee and the reporter: the people menu, Unassigned for an
  // assignee.
  /** Whether the issue's screen has the field, as far as Jira has said. */
  const can = (key: string, field: string) =>
    !isOffScreen(site.offScreen, key, field);

  const people = async (
    key: string,
    role: 'assignee' | 'reporter',
  ): Promise<FieldMenu | null> => {
    if (role === 'reporter' && !can(key, 'reporter')) return null;
    const details = await readIssueFields(key);
    if (!details) return null;
    return peopleMenu({
      label: role === 'assignee' ? `Assign ${key} to` : `Reporter of ${key}`,
      current:
        (role === 'assignee' ? details.assignee : details.reporter)?.id ?? null,
      nobody: role === 'assignee' ? 'Unassigned' : undefined,
      pick: (person) =>
        role === 'assignee'
          ? void assign.run(
              person
                ? {
                    key,
                    accountId: person.id,
                    person: { name: person.name, avatarUrl: person.avatarUrl },
                  }
                : { key, accountId: null },
            )
          : person && void setField({ key, field: 'reporter', value: person }),
    });
  };

  const menus = {
    status: (key: string, only?: (to: IssueStatus) => boolean) =>
      statusMenu(key, only),
    priority: (key: string) => priorityMenu(key, setField),
    epic: (key: string) => epicMenu(key, setField),
    sprint: (key: string) => sprintMenu(key, setField),
    fixVersions: (key: string) => fixVersionsMenu(key),
    people,
    points: (key: string) => pointsMenu(key, setField),
    labels: (key: string, shown?: Set<string>) => labelsMenu(key, shown),
    date: (key: string, field: 'duedate' | 'startDate') =>
      dateMenu(key, field, setField),
  };

  /**
   * The issue menu's field submenus (Status ▸, Priority ▸, …), each loaded
   * when it opens or a search reaches into it.
   */
  // `labels`: those taken off stay in its checklist while the menu is open.
  const fieldEntries = (
    key: string,
    labels = new Set<string>(),
  ): MenuEntry[] => {
    const offered = (field: string, entry: MenuEntry) =>
      can(key, field) ? [entry] : [];
    return [
      sub('Status', 'status-change', () => menus.status(key)),
      ...offered(
        'priority',
        sub('Priority', 'sliders', () => menus.priority(key)),
      ),
      sub('Assignee', 'person', () => menus.people(key, 'assignee')),
      // Sealed: rarely changed, so typing a name to assign doesn't find it.
      ...offered('reporter', {
        ...sub('Reporter', 'person', () => menus.people(key, 'reporter')),
        sealed: true,
      }),
      // Who and how far | where it belongs | its dates | its links: groups.
      { separator: true },
      ...offered(
        'epic',
        sub('Epic', 'branch', () => menus.epic(key)),
      ),
      ...offered(
        'sprint',
        sub('Sprint', 'clock', () => menus.sprint(key)),
      ),
      ...offered(
        'fixVersions',
        sub('Fix versions', 'release', () => menus.fixVersions(key)),
      ),
      // Points and Start where the site has the field.
      ...(site.points && can(key, 'points')
        ? [
            sub(
              'Points',
              'diamond-hollow',
              () => menus.points(key),
              undefined,
              POINTS_FIELD,
            ),
          ]
        : []),
      ...offered(
        'labels',
        sub(
          'Labels',
          'list',
          () => menus.labels(key, labels),
          undefined,
          LABELS_FIELD,
        ),
      ),
      { separator: true },
      ...(site.startDate && can(key, 'startDate')
        ? [
            sub(
              'Start date',
              'calendar',
              () => menus.date(key, 'startDate'),
              undefined,
              DAY_FIELD,
            ),
          ]
        : []),
      ...offered(
        'duedate',
        sub(
          'Due date',
          'calendar',
          () => menus.date(key, 'duedate'),
          undefined,
          DAY_FIELD,
        ),
      ),
      { separator: true },
      // Sealed: typing in the issue's menu shouldn't list every issue per relation.
      {
        label: 'Link to issue',
        lead: iconLead('link'),
        sealed: true,
        submenu: async () => (await relations.relation(key))?.entries ?? [],
        run: nothing,
      },
    ];
  };

  const fields = (key: string) =>
    detailsMenu(key, menus, (field) => can(key, field));

  /**
   * A selection's field menus (several issues): the same pickers, read from
   * the first issue (its project's choices) or from all of them where each
   * has its own (status, labels, fix versions), and a pick changes every
   * one as one undo step (`issue.*Many`).
   */
  const many = {
    status: (keys: readonly string[]) => statusMenuMany(keys),
    assignee: (keys: readonly string[]) =>
      peopleMenu({
        label: `Assign ${plural(keys.length, 'issue')} to`,
        nobody: 'Unassigned',
        pick: (person) =>
          void changeMany('issues.assignMany', {
            keys: [...keys],
            accountId: person?.id ?? null,
            ...(person
              ? { person: { name: person.name, avatarUrl: person.avatarUrl } }
              : {}),
          }),
      }),
    priority: (keys: readonly string[]) =>
      priorityMenu(keys[0], setFieldOfAll(keys), plural(keys.length, 'issue')),
    epic: (keys: readonly string[]) =>
      epicMenu(keys[0], setFieldOfAll(keys), plural(keys.length, 'issue')),
    sprint: (keys: readonly string[]) =>
      sprintMenu(keys[0], setFieldOfAll(keys), plural(keys.length, 'issue')),
    fixVersions: (keys: readonly string[]) => fixVersionsMenuMany(keys),
    labels: (keys: readonly string[], shown?: Set<string>) =>
      labelsMenuMany(keys, shown),
    reporter: (keys: readonly string[]) =>
      peopleMenu({
        label: `Reporter of ${plural(keys.length, 'issue')}`,
        pick: (person) =>
          person &&
          void setFieldOfAll(keys)({
            key: keys[0],
            field: 'reporter',
            value: person,
          }),
      }),
    points: (keys: readonly string[]) =>
      pointsMenu(keys[0], setFieldOfAll(keys)),
    date: (keys: readonly string[], field: 'duedate' | 'startDate') =>
      dateMenu(keys[0], field, setFieldOfAll(keys)),
  };

  /** A selection menu's field submenus, as one issue's are. */
  const fieldEntriesMany = (
    keys: readonly string[],
    labels = new Set<string>(),
  ): MenuEntry[] => [
    sub('Status', 'status-change', () => many.status(keys)),
    sub('Priority', 'sliders', () => many.priority(keys)),
    sub('Assignee', 'person', () => many.assignee(keys)),
    { separator: true },
    sub('Epic', 'branch', () => many.epic(keys)),
    sub('Sprint', 'clock', () => many.sprint(keys)),
    sub('Fix versions', 'release', () => many.fixVersions(keys)),
    sub(
      'Labels',
      'list',
      () => many.labels(keys, labels),
      undefined,
      LABELS_FIELD,
    ),
  ];

  return {
    ...menus,
    many,
    fieldEntries,
    fieldEntriesMany,
    fields,
    move: moveIssue,
  };
}
