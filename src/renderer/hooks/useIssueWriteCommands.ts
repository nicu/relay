import { readIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from './useCommands';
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
