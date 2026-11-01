import { menuOrigin } from './menuHost';
import { setCommentEditing } from './useCommentEditing';
import { useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { type FieldMenu, useIssueFieldMenus } from './useIssueFieldMenus';
import { useRelationMenus } from './useRelationMenus';

/**
 * The window's side of changing an issue, from any view (the composer, the
 * labels, ⌘K): the menus that choose a status, an assignee, a field or a
 * link. What needs no choosing is a main command (features/write-commands).
 * Each change goes to Jira through the outbox, so it works offline and is
 * undoable. Mount once per window.
 */
export function useIssueWriteCommands() {
  const openMenu = useContextMenu();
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
  useCommandHandler('issue.changePoints', ({ key }) => {
    void menus.points(key).then(show);
  });
  useCommandHandler('issue.changeLabels', ({ key }) => {
    void menus.labels(key).then(show);
  });
  useCommandHandler('issue.changeDueDate', ({ key }) => {
    void menus.date(key, 'duedate').then(show);
  });
  useCommandHandler('issue.changeStartDate', ({ key }) => {
    void menus.date(key, 'startDate').then(show);
  });
  useCommandHandler('issue.showFields', ({ key }) => {
    void menus.fields(key).then(show);
  });

  // Issue links: Related's +, ⌘L, ⌥L, ⌥B, ⌘K, an issue's menu.
  const relations = useRelationMenus();
  useCommandHandler('issue.addRelation', ({ key }) => {
    void relations.relation(key).then(show);
  });
  useCommandHandler('issue.addRelationToRow', ({ key }) => {
    void relations.relation(key).then(show);
  });
  useCommandHandler('issue.addBlocker', ({ key }) => {
    void relations.blocker(key).then(show);
  });

  useCommandHandler('comment.edit', ({ id }) => setCommentEditing(id));
}
