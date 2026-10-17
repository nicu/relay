import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { setCommentEditing } from './useCommentEditing';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useStore } from './useStore';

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
      void openMenu([
        { header: `Move ${key} to` },
        { label: current.name, checked: true, enabled: false, run: () => {} },
        ...details.statusChoices.map((status) => ({
          label: status.name,
          run: () => void transition.run({ key, statusId: status.id }),
        })),
      ]);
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
      void openMenu([
        { header: `Priority of ${key}` },
        ...details.priorityChoices.map((priority) => ({
          label: priority.name,
          checked: priority.name === details.priority,
          run: () =>
            void setField.run({ key, field: 'priority', value: priority.id }),
        })),
        ...(details.priorityChoices.length === 0
          ? [{ header: 'Priorities load once Jira is reachable' }]
          : []),
      ]);
    });
  });
  useCommandHandler('issue.changeEpic', ({ key }) => {
    void readIssueDetails(key).then((details) => {
      if (!details || details.epicChoices.length === 0) return;
      const current = details.issue.epic?.key;
      void openMenu([
        { header: `Epic of ${key}` },
        ...details.epicChoices.map((epic) => ({
          label: epic.summary,
          checked: epic.key === current,
          run: () => void setField.run({ key, field: 'epic', value: epic.key }),
        })),
        { separator: true },
        {
          label: 'No Epic',
          enabled: !!current,
          run: () => void setField.run({ key, field: 'epic', value: null }),
        },
      ]);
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
      void openMenu([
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
      ]);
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
      void openMenu([
        { header: `Fix versions of ${key}` },
        ...known.map((version) => ({
          label: version.name,
          checked: ids.includes(version.id),
          run: () => toggle(version.id),
        })),
        ...(known.length === 0
          ? [{ header: 'No versions known; they load once Jira is reachable' }]
          : []),
        { separator: true },
        {
          label: 'None',
          enabled: ids.length > 0,
          run: () =>
            void setField.run({ key, field: 'fixVersions', value: [] }),
        },
      ]);
    });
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
