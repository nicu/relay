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
  // A label's menu under the label it came from; a row's key (S), under
  // its row.
  const show = (menu: FieldMenu | null, key?: string) =>
    menu && void openMenu(menu.entries, menuOrigin(key), menu.options);

  // With several (`keys`: a selection's ⌘K row or key), the selection's
  // menu, which changes all of them.
  const several = (keys: readonly string[] | undefined) =>
    keys && keys.length > 1 ? keys : null;

  useCommandHandler('issues.changeStatus', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.status(all) : menus.status(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changePriority', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.priority(all) : menus.priority(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeEpic', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.epic(all) : menus.epic(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeSprint', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.sprint(all) : menus.sprint(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeFixVersions', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.fixVersions(all) : menus.fixVersions(key)).then(
      (menu) => show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeAssignee', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.assignee(all) : menus.people(key, 'assignee')).then(
      (menu) => show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeReporter', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.reporter(all) : menus.people(key, 'reporter')).then(
      (menu) => show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changePoints', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.points(all) : menus.points(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  useCommandHandler('issues.changeLabels', ({ key, keys }) => {
    const all = several(keys);
    void (all ? menus.many.labels(all) : menus.labels(key)).then((menu) =>
      show(menu, all?.[0] ?? key),
    );
  });
  // With a day (a calendar's drop), no menu: main sets it, an undo step.
  useCommandHandler('issues.changeDueDate', ({ key, keys, day }) => {
    const all = several(keys);
    if (day !== undefined) {
      void runCommand('issues.setFieldMany', {
        keys: all ? [...all] : [key],
        field: 'duedate',
        value: day,
      });
      return;
    }
    void (
      all ? menus.many.date(all, 'duedate') : menus.date(key, 'duedate')
    ).then((menu) => show(menu, all?.[0] ?? key));
  });
  useCommandHandler('issues.changeStartDate', ({ key, keys, day }) => {
    const all = several(keys);
    if (day !== undefined) {
      void runCommand('issues.setFieldMany', {
        keys: all ? [...all] : [key],
        field: 'startDate',
        value: day,
      });
      return;
    }
    void (
      all ? menus.many.date(all, 'startDate') : menus.date(key, 'startDate')
    ).then((menu) => show(menu, all?.[0] ?? key));
  });
  useCommandHandler('issues.showFields', ({ key }) => {
    void menus.fields(key).then((menu) => show(menu, key));
  });

  // Issue links: Related's +, ⌘L (a list's row, else the issue shown), ⌥B,
  // ⌘K, an issue's menu.
  const relations = useRelationMenus();
  useCommandHandler('issues.addRelation', ({ key }) => {
    void relations.relation(key).then((menu) => show(menu, key));
  });
  useCommandHandler('issues.addBlocker', ({ key }) => {
    void relations.blocker(key).then((menu) => show(menu, key));
  });

  // Backlinks: ⌘K's issues that mention one with no link to it.
  const mentionLinks = useMentionLinks();
  useCommandHandler('issues.linkMentions', ({ key }) => {
    void mentionLinks.unlinked(key).then((menu) => show(menu, key));
  });

  useCommandHandler('comments.edit', ({ id }) => setCommentEditing(id));
}
