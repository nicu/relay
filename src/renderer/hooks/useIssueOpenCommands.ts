import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { currentKey } from '../../shared/issue-key';
import { afterPublish } from '../../shared/new-issue';
import { issuePage, type TabsView } from '../../shared/tabs';
import { readIssueFields } from '../data/useIssueDetails';
import { runCommand, useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import { useIssueCursor } from './useIssueCursor';
import { setPeek, usePeek } from './usePeek';
import type { Navigation } from './useNavigation';
import { lookupIssue } from '../data/jiraReads';
import { readStore } from './useStore';

/**
 * The window's handlers for opening an issue: `issues.open` (its page, in
 * this tab or a new one), `issues.peek` (the issue beside its list) and
 * `issues.openInTab` on the issue shown. `pageIssue` is the issue whose page
 * shows (an issue's, or an epic's); `peekView` the list a peek follows on the page shown (`peekListView`).
 */
export function useIssueOpenCommands({
  navigation,
  tabs,
  activeIssue,
  pageIssue,
  peekView,
  assigned,
  inboxItems,
}: {
  navigation: Navigation;
  tabs: TabsView;
  activeIssue: string | null;
  pageIssue: string | null;
  peekView: string | null;
  assigned: Issue[] | undefined;
  inboxItems: InboxItem[] | undefined;
}) {
  const [inboxCursor, setInboxCursor] = useInboxCursor();
  const [issueCursor, setIssueCursor] = useIssueCursor();

  // An issue's page, in this tab or (`tab`) a new one. One the app doesn't
  // hold is looked up in Jira first (and kept a while); one Jira
  // doesn't have opens there. The epic of an issue it holds is known to
  // exist: its page fetches it.
  useCommandHandler('issues.open', ({ key: asked, tab, reveal }) => {
    // A key Jira has renamed since it was handed out (a new issue opened
    // after its create came back): the issue's key now.
    const key = currentKey(asked, readStore('issues.renamed').recent);
    const showIssue = (key: string) => {
      if (tab) void navigation.openTab(issuePage(key), { quiet: reveal });
      else navigation.go(issuePage(key));
    };
    const held = (i: Issue) => i.key === key || i.epic?.key === key;
    const known =
      tabs.issues[key] ||
      Object.values(tabs.issues).some((i) => i.epic?.key === key) ||
      assigned?.some(held) ||
      inboxItems?.some((i) => i.issue?.key === key);
    if (known) return showIssue(key);
    void readIssueFields(key).then(async (details) => {
      if (details) return showIssue(key);
      const found = await lookupIssue(key).catch(() => undefined);
      if (found?.found) showIssue(found.key);
      else void runCommand('issues.openInBrowser', { key });
    });
  });

  // A draft published here waits for Jira's answer, then opens what it
  // came to when it was the page shown, or says why Jira refused it.
  useCommandHandler('issues.publishDraftAndOpen', async ({ key }) => {
    const onDraftPage = pageIssue === key;
    const outcome = await runCommand('issues.publishDraft', { key });
    if (!outcome) return;
    const next = afterPublish(key, outcome, { onDraftPage });
    if (next.open) void runCommand('issues.open', { key: next.open });
    if (next.toast) void runCommand('app.toast', { message: next.toast });
  });

  const [peeking, setPeeking] = usePeek(navigation.activeId);
  // The issue shown: a peek's, else the page's own; else the one open in
  // a split page's panel (Triage's, Inbox's item).
  const shownIssue = () => {
    if (peeking && peekView && issueCursor.view === peekView && issueCursor.key)
      return issueCursor.key;
    if (pageIssue) return pageIssue;
    if (
      navigation.activeId === 'triage' &&
      issueCursor.view === navigation.activeId
    )
      return issueCursor.key;
    return navigation.activeId === 'inbox'
      ? inboxItems?.find((i) => i.id === inboxCursor.current)?.issue?.key
      : null;
  };
  useCommandHandler('issues.openInTab', (params) => {
    const key = params?.key ?? shownIssue();
    if (key && key !== activeIssue)
      void runCommand('issues.open', { key, tab: true });
  });
  // ⌘↵ / ⇧⌘C outside a list, ⌘L and ⇧⌘J anywhere: on the issue shown.
  useCommandHandler('issues.runOnSelected', ({ id }) => {
    const key = shownIssue();
    if (key) void runCommand(id, { key });
  });
  // Peek (Space): the issue beside the page's list, following its cursor;
  // Space on the issue peeked closes it. On Triage, a split page, its row is
  // already the right side: Space picks it and shows the side panel, as in
  // Inbox. From elsewhere (⌘K): its Inbox item, else My work's peek; else
  // its own page.
  useCommandHandler('issues.peek', ({ key }) => {
    void runCommand('tabs.visit', { key });
    if (peekView) {
      const same = issueCursor.view === peekView && issueCursor.key === key;
      if (peeking && same) return setPeeking(false);
      setIssueCursor({ view: peekView, key });
      return setPeeking(true);
    }
    if (navigation.activeId === 'triage') {
      setIssueCursor({ view: 'triage', key });
      void runCommand('view.showSidePanel', undefined);
      return;
    }
    const item = inboxItems?.find((i) => i.issue?.key === key);
    if (item) {
      navigation.go('inbox');
      setInboxCursor({ current: item.id });
      return;
    }
    if (assigned?.some((i) => i.key === key)) {
      navigation.go('my-work');
      setIssueCursor({ view: 'my-work', key });
      setPeek('my-work');
      return;
    }
    void runCommand('issues.open', { key });
  });
}
