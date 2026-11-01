import type { IssueStatus } from '../../shared/data/models';
import {
  DAY_FIELD,
  LABELS_FIELD,
  POINTS_FIELD,
} from '../../shared/field-choices';
import { readIssueFields } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { dateMenu } from './fieldMenus/dateMenu';
import { detailsMenu } from './fieldMenus/detailsMenu';
import { epicMenu } from './fieldMenus/epicMenu';
import { icon, nothing, sub, type FieldMenu } from './fieldMenus/fieldMenu';
import { fixVersionsMenu } from './fieldMenus/fixVersionsMenu';
import { labelsMenu } from './fieldMenus/labelsMenu';
import { pointsMenu } from './fieldMenus/pointsMenu';
import { priorityMenu } from './fieldMenus/priorityMenu';
import { sprintMenu } from './fieldMenus/sprintMenu';
import { moveIssue, statusMenu } from './fieldMenus/statusMenu';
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
  const people = async (
    key: string,
    role: 'assignee' | 'reporter',
  ): Promise<FieldMenu | null> => {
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
    fixVersions: (key: string) => fixVersionsMenu(key, setField),
    people,
    points: (key: string) => pointsMenu(key, setField),
    labels: (key: string) => labelsMenu(key, setField),
    date: (key: string, field: 'duedate' | 'startDate') =>
      dateMenu(key, field, setField),
  };

  /**
   * The issue menu's field submenus (Status ▸, Priority ▸, …), each loaded
   * when it opens or a search reaches into it.
   */
  const fieldEntries = (key: string): MenuEntry[] => [
    sub('Status', 'status-change', () => menus.status(key)),
    sub('Priority', 'sliders', () => menus.priority(key)),
    sub('Assignee', 'person', () => menus.people(key, 'assignee')),
    sub('Epic', 'branch', () => menus.epic(key)),
    sub('Sprint', 'clock', () => menus.sprint(key)),
    sub('Fix versions', 'release', () => menus.fixVersions(key)),
    sub('Reporter', 'person', () => menus.people(key, 'reporter')),
    // Points and Start where the site has the field.
    ...(site.points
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
    sub('Labels', 'list', () => menus.labels(key), undefined, LABELS_FIELD),
    ...(site.startDate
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
    sub(
      'Due date',
      'calendar',
      () => menus.date(key, 'duedate'),
      undefined,
      DAY_FIELD,
    ),
    // Sealed: typing in the issue's menu shouldn't list every issue per relation.
    {
      label: 'Link to issue',
      lead: icon('link'),
      sealed: true,
      submenu: async () => (await relations.relation(key))?.entries ?? [],
      run: nothing,
    },
  ];

  const fields = (key: string) => detailsMenu(key, menus);

  return { ...menus, fieldEntries, fields, move: moveIssue };
}
