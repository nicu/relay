import { useMutation } from '../data/useMutation';
import { menuOrigin } from './menuHost';
import { setCommentEditing } from './useCommentEditing';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { type FieldMenu, useIssueFieldMenus } from './useIssueFieldMenus';
import { useStore } from './useStore';

/**
 * The window's handlers for changing an issue's status and assignee, from
 * any view (the composer, the labels, ⌘K): each change goes to Jira through
 * the outbox, so it works offline and is undoable. Mount once per window.
 */
export function useIssueWriteCommands() {
  const assign = useMutation('issueAssign');
  const openMenu = useContextMenu();
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;
  const menus = useIssueFieldMenus();
  // A label's menu (or ⌘K's), under the label it came from.
  const show = (menu: FieldMenu | null) =>
    menu && void openMenu(menu.entries, menuOrigin(), menu.options);

  useCommandHandler('issue.changeStatus', ({ key }) => {
    void menus.status(key).then(show);
  });
  useCommandHandler('issue.changePriority', ({ key }) => {
    void menus.priority(key).then(show);
  });
  useCommandHandler('issue.changeEpic', ({ key }) => {
    void menus.epic(key).then(show);
  });
  useCommandHandler('issue.changeSprint', ({ key }) => {
    void menus.sprint(key).then(show);
  });
  useCommandHandler('issue.changeFixVersions', ({ key }) => {
    void menus.fixVersions(key).then(show);
  });
  useCommandHandler('issue.changeAssignee', ({ key }) => {
    void menus.people(key, 'assignee').then(show);
  });
  useCommandHandler('issue.changeReporter', ({ key }) => {
    void menus.people(key, 'reporter').then(show);
  });

  const deleteComment = useMutation('issueCommentDelete');
  useCommandHandler('comment.edit', ({ id }) => setCommentEditing(id));
  useCommandHandler('comment.delete', ({ key, id }) => {
    void deleteComment.run({ key, id });
  });
  useCommandHandler(
    'issue.assignToMe',
    ({ key }) => void (me && assign.run({ key, accountId: me.id })),
    !!me,
  );
  useCommandHandler('issue.unassign', ({ key }) => {
    void assign.run({ key, accountId: null });
  });
  // The run shows in the issue's thread, wherever the issue is shown. Not
  // set up yet (no model, no repository), the run fails at once and its card
  // says what to set, with a way to Settings.
  useCommandHandler('issue.draftTestInstructions', ({ key }) => {
    void runCommand('assistant.run', { key, job: 'testInstructions' });
  });
}
