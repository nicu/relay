import { createElement } from 'react';
import {
  epicTone,
  priorityLevel,
  statusKind,
  type PriorityLevel,
} from '../../shared/workflow';
import { readIssueDetails } from '../data/useIssueDetails';
import { Avatar, Icon, PropDotMark, type PropDot } from '../primitives';
import { menuOrigin } from './menuHost';
import { useMutation } from '../data/useMutation';
import { setCommentEditing } from './useCommentEditing';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useStore } from './useStore';

interface Person {
  id: string;
  name: string;
  avatarUrl?: string;
}

/** A row's lead in these menus: the same dot as the issue's label. */
const dot = (of: PropDot) => createElement(PropDotMark, { dot: of });
const priorityDot = (level: PriorityLevel | undefined) =>
  level ? dot({ priority: level }) : undefined;

/**
 * The window's handlers for changing an issue's status and assignee, from
 * any view (the composer, the labels, ⌘K): each change goes to Jira through
 * the outbox, so it works offline and is undoable. Mount once per window.
 */
export function useIssueWriteCommands() {
  const transition = useMutation('issueTransition');
  const assign = useMutation('issueAssign');
  const openMenu = useContextMenu();
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;

  // The statuses it can move to, the current one checked on top.
  useCommandHandler('issue.changeStatus', ({ key }) => {
    void readIssueDetails(key).then((details) => {
      if (!details) return;
      const current = details.issue.status;
      void openMenu(
        [
          { header: `Move ${key} to` },
          {
            label: current.name,
            lead: dot({ status: statusKind(current) }),
            checked: true,
            enabled: false,
            run: () => {},
          },
          ...details.statusChoices.map((status) => ({
            label: status.name,
            lead: dot({ status: statusKind(status) }),
            checked: false,
            run: () => void transition.run({ key, statusId: status.id }),
          })),
        ],
        menuOrigin(),
      );
    });
  });
  const setField = useMutation('issueSetField');
  const deleteComment = useMutation('issueCommentDelete');
  useCommandHandler('comment.edit', ({ id }) => setCommentEditing(id));
  useCommandHandler('comment.delete', ({ key, id }) => {
    void deleteComment.run({ key, id });
  });
  useCommandHandler('issue.changePriority', ({ key }) => {
    void readIssueDetails(key).then((details) => {
      if (!details) return;
      void openMenu(
        [
          { header: `Priority of ${key}` },
          ...details.priorityChoices.map((priority) => ({
            label: priority.name,
            lead: priorityDot(priorityLevel(priority.name)),
            checked: priority.name === details.priority,
            run: () =>
              void setField.run({ key, field: 'priority', value: priority.id }),
          })),
          ...(details.priorityChoices.length === 0
            ? [{ header: 'Priorities load once Jira is reachable' }]
            : []),
        ],
        menuOrigin(),
      );
    });
  });
  useCommandHandler('issue.changeEpic', ({ key }) => {
    void readIssueDetails(key).then((details) => {
      if (!details || details.epicChoices.length === 0) return;
      const current = details.issue.epic?.key;
      void openMenu(
        [
          { header: `Epic of ${key}` },
          ...details.epicChoices.map((epic) => ({
            label: epic.summary,
            lead: dot({ epic: epicTone(epic.key) }),
            issueKey: epic.key,
            checked: epic.key === current,
            run: () =>
              void setField.run({ key, field: 'epic', value: epic.key }),
          })),
          { separator: true },
          {
            label: 'No Epic',
            enabled: !!current,
            run: () => void setField.run({ key, field: 'epic', value: null }),
          },
        ],
        menuOrigin(),
      );
    });
  });
  // The project's open sprints (active first), then the backlog.
  useCommandHandler('issue.changeSprint', ({ key }) => {
    void Promise.all([
      readIssueDetails(key),
      runCommand('issues.sprintChoices', { key }),
    ]).then(([details, choices]) => {
      if (!details?.canSprint) return;
      const sprints = choices?.sprints ?? [];
      void openMenu(
        [
          { header: `Sprint of ${key}` },
          ...sprints.map((sprint) => ({
            label: sprint.active ? `${sprint.name} (active)` : sprint.name,
            checked: sprint.name === details.sprint,
            run: () =>
              void setField.run({ key, field: 'sprint', value: sprint.id }),
          })),
          ...(sprints.length === 0
            ? [
                {
                  header:
                    'No open sprints known; they load once Jira is reachable',
                },
              ]
            : []),
          { separator: true },
          {
            label: 'Backlog',
            enabled: !!details.sprint,
            run: () => void setField.run({ key, field: 'sprint', value: null }),
          },
        ],
        menuOrigin(),
      );
    });
  });
  // The project's versions as a checklist (unreleased ones, and any its
  // issues have): a pick adds or removes one.
  useCommandHandler('issue.changeFixVersions', ({ key }) => {
    void Promise.all([
      readIssueDetails(key),
      runCommand('issues.versionChoices', { key }),
    ]).then(([details, choices]) => {
      if (!details) return;
      const known = choices?.versions ?? [];
      const current = details.fixVersions.flatMap(
        (name) => known.find((v) => v.name === name) ?? [],
      );
      const ids = current.map((v) => v.id);
      const toggle = (id: string) =>
        void setField.run({
          key,
          field: 'fixVersions',
          value: ids.includes(id)
            ? ids.filter((other) => other !== id)
            : [...ids, id],
        });
      void openMenu(
        [
          { header: `Fix versions of ${key}` },
          ...known.map((version) => ({
            label: version.name,
            checked: ids.includes(version.id),
            run: () => toggle(version.id),
          })),
          ...(known.length === 0
            ? [
                {
                  header: 'No versions known; they load once Jira is reachable',
                },
              ]
            : []),
          { separator: true },
          {
            label: 'None',
            enabled: ids.length > 0,
            run: () =>
              void setField.run({ key, field: 'fixVersions', value: [] }),
          },
        ],
        menuOrigin(),
      );
    });
  });
  // The assignee and the reporter: you, Unassigned (an assignee), then the
  // people the app knows, most seen first; typing finds anyone in Jira.
  const peopleMenu = (
    key: string,
    role: 'assignee' | 'reporter',
    current: string | null,
  ) => {
    const pick = (person: Person | null) =>
      role === 'assignee'
        ? void assign.run({ key, accountId: person?.id ?? null })
        : person &&
          void setField.run({ key, field: 'reporter', value: person });
    const row = (person: Person) => ({
      label: person.id === me?.id ? `${person.name} (you)` : person.name,
      lead: createElement(Avatar, {
        name: person.name,
        src: person.avatarUrl,
        size: 'xs',
      }),
      checked: person.id === current,
      run: () => pick(person),
    });
    const others = (people: Person[] | undefined) =>
      (people ?? []).filter((person) => person.id !== me?.id).map(row);
    void runCommand('people.search', { query: '', limit: 10 }).then(
      (known) =>
        void openMenu(
          [
            {
              header:
                role === 'assignee' ? `Assign ${key} to` : `Reporter of ${key}`,
            },
            ...(me ? [row(me)] : []),
            ...(role === 'assignee'
              ? [
                  {
                    label: 'Unassigned',
                    lead: createElement(Icon, { name: 'person', size: 'sm' }),
                    checked: current === null,
                    run: () => pick(null),
                  },
                ]
              : []),
            { separator: true },
            ...others(known),
          ],
          menuOrigin(),
          {
            search: 'Find someone…',
            find: async (query) =>
              (
                (await runCommand('people.search', { query, limit: 12 })) ?? []
              ).map(row),
          },
        ),
    );
  };
  useCommandHandler('issue.changeAssignee', ({ key }) => {
    void readIssueDetails(key).then(
      (details) =>
        details && peopleMenu(key, 'assignee', details.assignee?.id ?? null),
    );
  });
  useCommandHandler('issue.changeReporter', ({ key }) => {
    void readIssueDetails(key).then(
      (details) =>
        details && peopleMenu(key, 'reporter', details.reporter?.id ?? null),
    );
  });
  useCommandHandler(
    'issue.assignToMe',
    ({ key }) => void (me && assign.run({ key, accountId: me.id })),
    !!me,
  );
  useCommandHandler('issue.unassign', ({ key }) => {
    void assign.run({ key, accountId: null });
  });
}
