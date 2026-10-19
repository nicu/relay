import { createElement } from 'react';
import type { IssueStatus } from '../../shared/data/models';
import {
  columnOf,
  EPIC_COLUMNS,
  epicTone,
  priorityLevel,
  statusKind,
  workflowColumns,
} from '../../shared/workflow';
import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import {
  Avatar,
  Icon,
  PropDotMark,
  StatusIcon,
  type IconName,
  type PropDot,
} from '../primitives';
import { runCommand } from './useCommands';
import type { MenuEntry, MenuOptions } from './useContextMenu';
import { useStore } from './useStore';

interface Person {
  id: string;
  name: string;
  avatarUrl?: string;
}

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

/**
 * An issue's field menus (status, priority, assignee, …): the same rows for
 * a label's menu (`issue.change*`) and for the issue menu's submenus. Each
 * pick goes to Jira through the outbox, so it works offline and undoes.
 */
export function useIssueFieldMenus() {
  const transition = useMutation('issueTransition');
  const assign = useMutation('issueAssign');
  const setField = useMutation('issueSetField');
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;

  // Where it can move: Jira's transitions for it (read now when not known
  // or stale), grouped like the board's columns (Blocked split out), in the
  // project's workflow order, the status it's in checked in its group.
  // Never guessed: while a status change waits for Jira, or when Jira can't
  // be asked, the menu says so instead.
  const status = async (key: string): Promise<FieldMenu | null> => {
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
        run: now
          ? nothing
          : () => void transition.run({ key, statusId: to.id }),
      };
    };
    const entries: MenuEntry[] =
      choices.state === 'ready'
        ? workflowColumns(EPIC_COLUMNS).flatMap((column) => {
            const here = choices.moves.filter(
              (to) =>
                (columnOf(to, EPIC_COLUMNS) ?? EPIC_COLUMNS[0]) === column,
            );
            return here.length
              ? [{ header: column.title }, ...here.map(row)]
              : [];
          })
        : [
            row(current),
            { separator: true },
            note(
              choices.state === 'waiting'
                ? 'Waiting for Jira to take the last change…'
                : choices.state === 'offline'
                  ? 'Offline: Jira says where it can move once connected'
                  : 'Couldn’t ask Jira where it can move',
            ),
          ];
    return {
      entries,
      options: {
        label: `Move ${key} to`,
        // Once the waiting change lands (or is refused): the real moves.
        reload:
          choices.state === 'ready'
            ? undefined
            : async () => (await status(key))?.entries ?? null,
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
        ...details.epicChoices.map((choice) => ({
          label: choice.summary,
          lead: dot({ epic: epicTone(choice.key) }),
          issueKey: choice.key,
          checked: choice.key === current,
          run: () =>
            void setField.run({ key, field: 'epic', value: choice.key }),
        })),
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

  // The assignee and the reporter: you, Unassigned (an assignee), then the
  // people the app knows, most seen first; typing finds anyone in Jira.
  const people = async (
    key: string,
    role: 'assignee' | 'reporter',
  ): Promise<FieldMenu | null> => {
    const [details, known] = await Promise.all([
      readIssueDetails(key),
      runCommand('people.search', { query: '', limit: 10 }),
    ]);
    if (!details) return null;
    const current =
      (role === 'assignee' ? details.assignee : details.reporter)?.id ?? null;
    const pick = (person: Person | null) =>
      role === 'assignee'
        ? void assign.run({ key, accountId: person?.id ?? null })
        : person &&
          void setField.run({ key, field: 'reporter', value: person });
    const row = (person: Person): MenuEntry => ({
      label: person.id === me?.id ? `${person.name} (you)` : person.name,
      lead: createElement(Avatar, {
        name: person.name,
        src: person.avatarUrl,
        size: 'sm',
      }),
      checked: person.id === current,
      run: () => pick(person),
    });
    return {
      entries: [
        ...(me ? [row(me)] : []),
        ...(role === 'assignee'
          ? [
              {
                label: 'Unassigned',
                lead: createElement(Avatar, {
                  name: 'Unassigned',
                  size: 'sm',
                  empty: true,
                }),
                checked: current === null,
                run: () => pick(null),
              },
            ]
          : []),
        { separator: true },
        ...(known ?? []).filter((person) => person.id !== me?.id).map(row),
      ],
      options: {
        label: role === 'assignee' ? `Assign ${key} to` : `Reporter of ${key}`,
        search: 'Find someone…',
        find: async (query) =>
          ((await runCommand('people.search', { query, limit: 12 })) ?? []).map(
            row,
          ),
      },
    };
  };

  const menus = { status, priority, epic, sprint, fixVersions, people };

  /**
   * The issue menu's field submenus (Status ▸, Priority ▸, …), each loaded
   * when it opens or a search reaches into it.
   */
  const fieldEntries = (key: string): MenuEntry[] => {
    const sub = (
      label: string,
      name: IconName,
      load: () => Promise<FieldMenu | null>,
    ): MenuEntry => {
      // Loaded on first open (or search), once.
      let loaded: Promise<FieldMenu | null> | undefined;
      const menu = () => (loaded ??= load());
      return {
        label,
        lead: icon(name),
        submenu: async () => (await menu())?.entries ?? [],
        find: async (query) =>
          (await (await menu())?.options.find?.(query)) ?? [],
        run: nothing,
      };
    };
    return [
      sub('Status', 'status-change', () => menus.status(key)),
      sub('Priority', 'sliders', () => menus.priority(key)),
      sub('Assignee', 'person', () => menus.people(key, 'assignee')),
      sub('Epic', 'branch', () => menus.epic(key)),
      sub('Sprint', 'clock', () => menus.sprint(key)),
      sub('Fix versions', 'release', () => menus.fixVersions(key)),
      sub('Reporter', 'person', () => menus.people(key, 'reporter')),
    ];
  };

  return { ...menus, fieldEntries };
}
