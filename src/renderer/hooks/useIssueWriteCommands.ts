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
  useCommandHandler('issue.changeAssignee', ({ key }) => {
    void readIssueDetails(key).then((details) => {
      if (!details) return;
      void openMenu([
        {
          label: 'Assign to Me',
          enabled: !!me && !details.assignee?.isMe,
          run: () => void (me && assign.run({ key, accountId: me.id })),
        },
        {
          label: 'Unassign',
          enabled: !!details.assignee,
          run: () => void assign.run({ key, accountId: null }),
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
