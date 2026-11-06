import { menuOrigin } from './menuHost';
import { setCommentEditing } from './useCommentEditing';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { type FieldMenu, useIssueFieldMenus } from './useIssueFieldMenus';
import { useMentionLinks } from './useMentionLinks';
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

  // With several (`keys`: a selection's ⌘K row or key), the selection's
  // menu, which changes all of them.
  const several = (keys: readonly string[] | undefined) =>
    keys && keys.length > 1 ? keys : null;

  useCommandHandler('issue.changeStatus', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.status(all) : menus.status(key)).then(show);
  });
  useCommandHandler('issue.changePriority', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.priority(all) : menus.priority(key)).then(show);
  });
  useCommandHandler('issue.changeEpic', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.epic(all) : menus.epic(key)).then(show);
  });
  useCommandHandler('issue.changeSprint', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.sprint(all) : menus.sprint(key)).then(show);
  });
  useCommandHandler('issue.changeFixVersions', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.fixVersions(all) : menus.fixVersions(key)).then(
      show,
    );
  });
  useCommandHandler('issue.changeAssignee', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.assignee(all) : menus.people(key, 'assignee')).then(
      show,
    );
  });
  useCommandHandler('issue.changeReporter', ({ key }) => {
    void menus.people(key, 'reporter').then(show);
  });
  useCommandHandler('issue.changePoints', ({ key }) => {
    void menus.points(key).then(show);
  });
  useCommandHandler('issue.changeLabels', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.labels(all) : menus.labels(key)).then(show);
  });
  // With a day (a calendar's drop), no menu: main sets it, an undo step.
  useCommandHandler('issue.changeDueDate', ({ key, day }) => {
    if (day !== undefined) {
      void runCommand('issue.setFieldMany', {
        keys: [key],
        field: 'duedate',
        value: day,
      });
      return;
    }
    void menus.date(key, 'duedate').then(show);
  });
  useCommandHandler('issue.changeStartDate', ({ key, day }) => {
    if (day !== undefined) {
      void runCommand('issue.setFieldMany', {
        keys: [key],
        field: 'startDate',
        value: day,
      });
      return;
    }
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

  // Backlinks: ⌘K's issues that mention one with no link to it.
  const mentionLinks = useMentionLinks();
  useCommandHandler('issue.linkMentions', ({ key }) => {
    void mentionLinks.unlinked(key).then(show);
  });

  useCommandHandler('comment.edit', ({ id }) => setCommentEditing(id));
}
