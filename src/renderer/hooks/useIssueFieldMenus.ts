import { createElement, type ReactNode } from 'react';
import type { IssueStatus } from '../../shared/data/models';
import type { IssueDetails } from '../../shared/data/queries';
import {
  addDays,
  isoDate,
  parseIsoDate,
  startOfWeek,
} from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import {
  columnOf,
  EPIC_COLUMNS,
  epicTone,
  issueTypeKind,
  priorityLevel,
  statusKind,
  workflowColumns,
} from '../../shared/workflow';
import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import {
  Icon,
  IssueTypeIcon,
  PropDotMark,
  StatusIcon,
  type IconName,
  type PropDot,
} from '../primitives';
import { runCommand } from './useCommands';
import { issueMenuEntry } from './useIssueCandidates';
import type { MenuEntry, MenuOptions } from './useContextMenu';
import { usePeopleMenu } from './usePeopleMenu';
import { useRelationMenus } from './useRelationMenus';
import { useStore } from './useStore';

/** One of an issue's fields as a menu: its rows, and how it opens. */
export interface FieldMenu {
  entries: MenuEntry[];
  options: MenuOptions;
}

const dot = (of: PropDot) => createElement(PropDotMark, { dot: of });
const icon = (name: IconName) => createElement(Icon, { name, size: 'sm' });
const nothing = () => undefined;
/** A quiet row that says something (none to pick, offline): not a choice. */
const note = (label: string): MenuEntry => ({
  label,
  enabled: false,
  run: nothing,
});

/** The story points offered without typing. */
const POINTS = [1, 2, 3, 5, 8, 13];

/** The fields' placeholders: what each takes. */
const POINTS_FIELD = 'Points, as a number';
const LABELS_FIELD = 'Add a label';
const DAY_FIELD = 'A day: 2026-11-14, +3, 2w';

/** Why an issue's moves aren't known (`issues.transitions` not `ready`). */
export function movesUnknown(state: 'waiting' | 'offline' | 'failed') {
  return state === 'waiting'
    ? 'Waiting for Jira to take the last change…'
    : state === 'offline'
      ? 'Offline: Jira says where it can move once connected'
      : 'Couldn’t ask Jira where it can move';
}

/** A menu row that runs (not a separator or header). */
type MenuItem = Extract<MenuEntry, { run: () => void }>;

/** A day typed into a date's field (`2026-11-14`, `+3`, `3d`, `2w`), or null. */
function typedDay(text: string, today: string): string | null {
  const value = text.trim().toLowerCase();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) {
    const day = isoDate(
      new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])),
    );
    // Not a real day (`2026-02-30`): no.
    return Number(day.slice(8)) === Number(iso[3]) ? day : null;
  }
  const relative = /^\+?(\d{1,3})\s*([dw])?$/.exec(value);
  if (!relative) return null;
  const count = Number(relative[1]) * (relative[2] === 'w' ? 7 : 1);
  return addDays(today, count);
}

/**
 * A field's submenu row (Status ▸), its value as `meta` where known; loaded
 * on first open (or search), once. `field`: it opens on a field for a value
 * (its placeholder).
 */
function sub(
  label: string,
  name: IconName,
  load: () => Promise<FieldMenu | null>,
  meta?: string,
  field?: string,
): MenuEntry {
  let loaded: Promise<FieldMenu | null> | undefined;
  const menu = () => (loaded ??= load());
  return {
    label,
    lead: icon(name),
    meta,
    field,
    submenu: async () => (await menu())?.entries ?? [],
    find: async (query) => (await (await menu())?.options.find?.(query)) ?? [],
    run: nothing,
  };
}

/**
 * An issue's field menus (status, priority, assignee, …): the same rows for
 * a label's menu (`issue.change*`) and for the issue menu's submenus. Each
 * pick goes to Jira through the outbox, so it works offline and undoes.
 */
export function useIssueFieldMenus() {
  const transition = useMutation('issueTransition');
  const assign = useMutation('issueAssign');
  const setField = useMutation('issueSetField');
  const peopleMenu = usePeopleMenu();
  const relations = useRelationMenus();
  const site = useStore('jira.siteFields');

  // A move as Jira takes it: what its screen wants is asked of Jira first;
  // nothing (or Jira can't be asked): straight to the outbox, else through
  // its dialog (required fields, a worklog).
  const move = async (key: string, statusId: string) => {
    const read = await runCommand('issues.moveAsks', { key, statusId });
    if (read?.state === 'gone') {
      void runCommand('app.toast', {
        message: `${key}: Jira’s workflow no longer leads there from where it is`,
      });
    } else if (read?.state === 'ready' && read.to && read.asks) {
      void runCommand('issue.moveWithFields', {
        key,
        statusId,
        prepared: { to: read.to, asks: read.asks },
      });
    } else void transition.run({ key, statusId });
  };

  // Where it can move: Jira's transitions for it (read now when not known
  // or stale), grouped like the board's columns (Blocked split out), in the
  // project's workflow order, the status it's in checked in its group.
  // Never guessed: while a status change waits for Jira, or when Jira can't
  // be asked, the menu says so instead. `only`: just those moves (a board
  // drop's, into one column).
  const status = async (
    key: string,
    only?: (to: IssueStatus) => boolean,
  ): Promise<FieldMenu | null> => {
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.transitions', { key }),
    ]);
    if (!details || !choices) return null;
    const current = details.issue.status;
    const row = (to: IssueStatus): MenuEntry => {
      const now = to.id === current.id;
      return {
        label: to.name,
        lead: createElement(StatusIcon, { kind: statusKind(to) }),
        checked: now,
        run: now ? nothing : () => void move(key, to.id),
      };
    };
    const entries: MenuEntry[] =
      choices.state === 'ready'
        ? workflowColumns(EPIC_COLUMNS).flatMap((column) => {
            const here = choices.moves.filter(
              (to) =>
                (columnOf(to, EPIC_COLUMNS) ?? EPIC_COLUMNS[0]) === column &&
                (only?.(to) ?? true),
            );
            return here.length
              ? [{ header: column.title }, ...here.map(row)]
              : [];
          })
        : [
            row(current),
            { separator: true },
            note(movesUnknown(choices.state)),
          ];
    return {
      entries,
      options: {
        label: `Move ${key} to`,
        // Once the waiting change lands (or is refused): the real moves.
        reload:
          choices.state === 'ready'
            ? undefined
            : async () => (await status(key, only))?.entries ?? null,
      },
    };
  };

  const priority = async (key: string): Promise<FieldMenu | null> => {
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.priorities', undefined),
    ]);
    if (!details) return null;
    const list = choices ?? details.priorityChoices;
    return {
      entries: [
        ...list.map((choice) => {
          const level = priorityLevel(choice.name);
          return {
            label: choice.name,
            lead: level ? dot({ priority: level }) : undefined,
            checked: choice.name === details.priority,
            run: () =>
              void setField.run({ key, field: 'priority', value: choice.id }),
          };
        }),
        ...(list.length === 0
          ? [
              note(
                navigator.onLine
                  ? 'Couldn’t read the site’s priorities'
                  : 'Priorities load once you’re online',
              ),
            ]
          : []),
      ],
      options: { label: `Priority of ${key}` },
    };
  };

  const epic = async (key: string): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
    if (!details || details.epicChoices.length === 0) return null;
    const current = details.issue.epic?.key;
    return {
      entries: [
        ...details.epicChoices.map((choice) =>
          issueMenuEntry(
            { ...choice, type: 'Epic' },
            () => void setField.run({ key, field: 'epic', value: choice.key }),
            choice.key === current,
          ),
        ),
        { separator: true },
        {
          label: 'No Epic',
          checked: !current,
          run: current
            ? () => void setField.run({ key, field: 'epic', value: null })
            : nothing,
        },
      ],
      options: { label: `Epic of ${key}` },
    };
  };

  // The project's open sprints (active first), then the backlog.
  const sprint = async (key: string): Promise<FieldMenu | null> => {
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.sprintChoices', { key }),
    ]);
    if (!details?.canSprint) return null;
    const sprints = choices?.sprints ?? [];
    return {
      entries: [
        ...sprints.map((choice) => ({
          label: choice.active ? `${choice.name} (active)` : choice.name,
          checked: choice.name === details.sprint,
          run: () =>
            void setField.run({ key, field: 'sprint', value: choice.id }),
        })),
        ...(sprints.length === 0
          ? [
              note(
                navigator.onLine
                  ? 'No open sprints in this project'
                  : 'Sprints load once you’re online',
              ),
            ]
          : []),
        { separator: true },
        {
          label: 'Backlog',
          checked: !details.sprint,
          run: details.sprint
            ? () => void setField.run({ key, field: 'sprint', value: null })
            : nothing,
        },
      ],
      options: { label: `Sprint of ${key}` },
    };
  };

  // The project's versions as a checklist (unreleased ones, and any its
  // issues have): a pick adds or removes one.
  const fixVersions = async (key: string): Promise<FieldMenu | null> => {
    const [details, choices] = await Promise.all([
      readIssueDetails(key),
      runCommand('issues.versionChoices', { key }),
    ]);
    if (!details) return null;
    const known = choices?.versions ?? [];
    const ids = details.fixVersions.flatMap(
      (name) => known.find((version) => version.name === name)?.id ?? [],
    );
    const toggle = (id: string) =>
      void setField.run({
        key,
        field: 'fixVersions',
        value: ids.includes(id)
          ? ids.filter((other) => other !== id)
          : [...ids, id],
      });
    return {
      entries: [
        ...known.map((version) => ({
          label: version.name,
          checked: ids.includes(version.id),
          run: () => toggle(version.id),
        })),
        ...(known.length === 0
          ? [
              note(
                navigator.onLine
                  ? 'No unreleased versions in this project'
                  : 'Versions load once you’re online',
              ),
            ]
          : []),
        { separator: true },
        {
          label: 'None',
          checked: ids.length === 0,
          run:
            ids.length > 0
              ? () =>
                  void setField.run({ key, field: 'fixVersions', value: [] })
              : nothing,
        },
      ],
      options: { label: `Fix versions of ${key}` },
    };
  };

  // The assignee and the reporter: the people menu, Unassigned for an
  // assignee.
  const people = async (
    key: string,
    role: 'assignee' | 'reporter',
  ): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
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
          : person &&
            void setField.run({ key, field: 'reporter', value: person }),
    });
  };

  // Story points: the usual sizes, or any number typed.
  const points = async (key: string): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
    if (!details?.points) return null;
    const current = details.points.value;
    const set = (value: number | null) =>
      void setField.run({ key, field: 'points', value });
    return {
      entries: [
        ...POINTS.map((value) => ({
          label: String(value),
          checked: value === current,
          run: value === current ? nothing : () => set(value),
        })),
        { separator: true },
        {
          label: 'None',
          checked: current === null,
          run: current === null ? nothing : () => set(null),
        },
      ],
      options: {
        label: `Points of ${key}`,
        field: POINTS_FIELD,
        find: async (query) => {
          const value = Number(query.replace(',', '.'));
          return Number.isFinite(value) && value >= 0
            ? [{ label: `Set to ${value}`, run: () => set(value) }]
            : [note('Points are a number, 0 or more')];
        },
      },
    };
  };

  // Its labels as a checklist (a pick takes one off); what's typed adds
  // one, or several (Jira's labels have no spaces).
  const labels = async (key: string): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
    if (!details) return null;
    const current = details.labels;
    const set = (value: string[]) =>
      void setField.run({ key, field: 'labels', value });
    return {
      entries:
        current.length > 0
          ? [
              ...current.map((label) => ({
                label,
                checked: true,
                run: () => set(current.filter((other) => other !== label)),
              })),
              { separator: true },
              { label: 'None', checked: false, run: () => set([]) },
            ]
          : [note('No labels: type one to add it')],
      options: {
        label: `Labels of ${key}`,
        field: LABELS_FIELD,
        find: async (query) => {
          const added = [...new Set(query.split(/[\s,]+/))].filter(
            (label) => label && !current.includes(label),
          );
          return added.length > 0
            ? [
                {
                  label: `Add ${added.join(', ')}`,
                  run: () => set([...current, ...added]),
                },
              ]
            : [note('It has that label')];
        },
      },
    };
  };

  // A day: today, tomorrow, next Monday, in two weeks, or one typed
  // (`2026-11-14`, `+3` days, `2w`).
  const date = async (
    key: string,
    field: 'duedate' | 'startDate',
  ): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
    if (!details) return null;
    if (field === 'startDate' && !details.hasStartDate) return null;
    const current = field === 'duedate' ? details.dueDate : details.startDate;
    const set = (value: string | null) =>
      void setField.run({ key, field, value });
    const today = isoDate(new Date());
    const day = (value: string) =>
      formatDay(parseIsoDate(value), {
        year: value.slice(0, 4) !== today.slice(0, 4),
      });
    const row = (label: string, value: string): MenuItem => ({
      label,
      meta: label === day(value) ? undefined : day(value),
      checked: value === current,
      run: value === current ? nothing : () => set(value),
    });
    const picks = [
      row('Today', today),
      row('Tomorrow', addDays(today, 1)),
      row('Next Monday', startOfWeek(addDays(today, 7))),
      row('In two weeks', addDays(today, 14)),
    ];
    const noun = field === 'duedate' ? 'Due date' : 'Start date';
    return {
      entries: [
        // A day none of the picks is: first, checked.
        ...(current && !picks.some((pick) => pick.checked)
          ? [row(day(current), current), { separator: true } as const]
          : []),
        ...picks,
        { separator: true },
        {
          label: 'None',
          checked: !current,
          run: current ? () => set(null) : nothing,
        },
      ],
      options: {
        label: `${noun} of ${key}`,
        field: DAY_FIELD,
        find: async (query) => {
          const typed = typedDay(query, today);
          const matching = picks.filter((pick) =>
            pick.label.toLowerCase().includes(query.toLowerCase()),
          );
          return typed
            ? [
                { ...row(`Set to ${day(typed)}`, typed), meta: typed },
                ...matching,
              ]
            : matching.length > 0
              ? matching
              : [note('A day: 2026-11-14, +3 for days from today, 2w')];
        },
      },
    };
  };

  const menus = {
    status,
    priority,
    epic,
    sprint,
    fixVersions,
    people,
    points,
    labels,
    date,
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

  // The fields an issue's labels leave out, as its Details lists them, each
  // with its value, each changed in the submenu beside its row (points,
  // labels and dates on a field); the type only shows.
  const fields = async (key: string): Promise<FieldMenu | null> => {
    const details = await readIssueDetails(key);
    if (!details) return null;
    const person = (who: IssueDetails['reporter']) =>
      who ? (who.isMe ? 'You' : who.name) : 'None';
    const value = (
      label: string,
      lead: ReactNode,
      meta: string,
    ): MenuEntry => ({ label, lead, meta, enabled: false, run: nothing });
    const kind = issueTypeKind(details.issue.type);
    const { points } = details;
    return {
      entries: [
        { header: key },
        sub(
          'Reporter',
          'person',
          () => menus.people(key, 'reporter'),
          person(details.reporter),
        ),
        value(
          'Type',
          createElement(IssueTypeIcon, {
            kind,
            label: details.issue.type,
            tone: kind === 'epic' ? epicTone(key) : undefined,
          }),
          details.issue.type,
        ),
        ...(details.sprint || details.canSprint
          ? [
              sub(
                'Sprint',
                'clock',
                () => menus.sprint(key),
                details.sprint ?? 'Backlog',
              ),
            ]
          : []),
        sub(
          'Fix versions',
          'release',
          () => menus.fixVersions(key),
          details.fixVersions.length > 0
            ? details.fixVersions.join(', ')
            : 'None',
        ),
        ...(points
          ? [
              sub(
                'Points',
                'diamond-hollow',
                () => menus.points(key),
                points.value === null ? 'None' : String(points.value),
                POINTS_FIELD,
              ),
            ]
          : details.estimate
            ? [value('Estimate', icon('clock'), details.estimate)]
            : []),
        sub(
          'Labels',
          'list',
          () => menus.labels(key),
          details.labels.length > 0 ? details.labels.join(', ') : 'None',
          LABELS_FIELD,
        ),
        ...(details.hasStartDate || details.startDate
          ? [
              details.hasStartDate
                ? sub(
                    'Start',
                    'calendar',
                    () => menus.date(key, 'startDate'),
                    details.startDate ?? 'None',
                    DAY_FIELD,
                  )
                : value('Start', icon('calendar'), details.startDate ?? 'None'),
            ]
          : []),
        sub(
          'Due',
          'calendar',
          () => menus.date(key, 'duedate'),
          details.dueDate ?? 'None',
          DAY_FIELD,
        ),
      ],
      options: { label: `Fields of ${key}` },
    };
  };

  return { ...menus, fieldEntries, fields, move };
}
