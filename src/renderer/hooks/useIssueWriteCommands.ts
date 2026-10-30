import { isDraftIssueKey } from '../../shared/new-issue';
import { useMutation } from '../data/useMutation';
import { menuOrigin } from './menuHost';
import { setCommentEditing } from './useCommentEditing';
import { useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { type FieldMenu, useIssueFieldMenus } from './useIssueFieldMenus';
import { useRelationMenus } from './useRelationMenus';
import { useStore } from './useStore';

/**
 * The window's handlers for changing an issue's status, assignee, fields
 * and links, from any view (the composer, the labels, ⌘K): each change goes
 * to Jira through the outbox, so it works offline and is undoable. Mount
 * once per window.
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

  // Issue links: Related's +, ⌘L, ⌥L, ⌥B, ⌘K, an issue's menu; a row's menu
  // removes one.
  const relations = useRelationMenus();
  const removeRelation = useMutation('issueRelationRemove');
  useCommandHandler('issue.addRelation', ({ key }) => {
    void relations.relation(key).then(show);
  });
  useCommandHandler('issue.addRelationToRow', ({ key }) => {
    void relations.relation(key).then(show);
  });
  useCommandHandler('issue.addBlocker', ({ key }) => {
    void relations.blocker(key).then(show);
  });
  useCommandHandler('issue.removeRelation', (params) => {
    void removeRelation.run(params);
  });

  const removeAttachment = useMutation('issueAttachmentRemove');
  useCommandHandler('issue.removeAttachment', (params) => {
    void removeAttachment.run(params);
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

  // Drafts: Publish sends one to Jira; Discard drops it (undoable).
  const publish = useMutation('issueDraftPublish');
  const discard = useMutation('issueDraftDiscard');
  useCommandHandler('issue.publishDraft', ({ key }) => {
    if (isDraftIssueKey(key)) void publish.run({ keys: [key] });
  });
  useCommandHandler('issue.discardDraft', ({ key }) => {
    if (isDraftIssueKey(key)) void discard.run({ keys: [key] });
  });
}
