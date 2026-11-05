import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { afterPublish } from '../../shared/new-issue';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { issuePage, type TabsView } from '../../shared/tabs';
import { readIssueFields } from '../data/useIssueDetails';
import { runCommand, useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import { epicCursorView, useIssueCursor } from './useIssueCursor';
import type { useNavigation } from './useNavigation';
import { useStore } from './useStore';

/**
 * The window's handlers for opening an issue: `issue.open` (its tab),
 * `issue.peek` (a list's panel), `issue.openInTab` and `tabs.togglePin` on
 * the issue shown. With "Open issues in preview" on, `issue.open` shows an
 * issue without a tab in the preview slot; `issue.openInTab` makes the tab. `pageIssue` is the issue whose page shows (its tab, or an
 * epic's page in place), `pageEpic` that issue when it is an epic;
 * `issuesPage` says the page's right panel shows the open issue;
 * `showInspector` opens that panel.
 */
export function useIssueOpenCommands({
  navigation,
  tabs,
  activeIssue,
  pageIssue,
  pageEpic,
  issuesPage,
  assigned,
  inboxItems,
  showInspector,
}: {
  navigation: ReturnType<typeof useNavigation>;
  tabs: TabsView;
  activeIssue: string | null;
  pageIssue: string | null;
  pageEpic: string | null;
  issuesPage: boolean;
  assigned: Issue[] | undefined;
  inboxItems: InboxItem[] | undefined;
  showInspector: () => void;
}) {
  const [inboxCursor, setInboxCursor] = useInboxCursor();
  const [issueCursor, setIssueCursor] = useIssueCursor();
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const preview = useStore('issues.preview');

  // An issue's page, in its tab (or the preview slot). One the app doesn't
  // hold is looked up in Jira first (and kept a while); one Jira
  // doesn't have opens there. The epic of an issue it holds is known to
  // exist: its page fetches it.
  useCommandHandler('issue.open', ({ key, groupId, tab, reveal }) => {
    const previewing =
      prefs.issuePreview &&
      !tab &&
      !groupId &&
      !tabs.tabs.some((t) => t.key === key);
    const showIssue = (key: string, groupId?: string) => {
      if (previewing) void runCommand('tabs.preview', { key });
      else void runCommand('tabs.open', { key, groupId, reveal });
      navigation.go(issuePage(key));
    };
    const held = (i: Issue) => i.key === key || i.epic?.key === key;
    const known =
      tabs.issues[key] ||
      Object.values(tabs.issues).some((i) => i.epic?.key === key) ||
      assigned?.some(held) ||
      inboxItems?.some((i) => i.issue?.key === key);
    if (known) return showIssue(key, groupId);
    void readIssueFields(key).then(async (details) => {
      if (details) return showIssue(key, groupId);
      const found = await runCommand('issues.lookup', { key }).catch(
        () => undefined,
      );
      if (found?.found) showIssue(found.key, groupId);
      else void runCommand('issue.openInBrowser', { key });
    });
  });

  // A draft published here waits for Jira's answer, then opens what it
  // came to when it was the page shown, or says why Jira refused it.
  useCommandHandler('issue.publishDraftAndOpen', async ({ key }) => {
    const onDraftPage = pageIssue === key;
    const outcome = await runCommand('issue.publishDraft', { key });
    if (!outcome) return;
    const next = afterPublish(key, outcome, { onDraftPage });
    if (next.open) void runCommand('issue.open', { key: next.open });
    if (next.toast) void runCommand('app.toast', { message: next.toast });
  });

  // The issue shown: on a page, the epic page's selected issue (its panel
  // shows it), else the page's own; else the one open in a list's panel.
  const shownIssue = () => {
    if (pageIssue)
      return issueCursor.view === epicCursorView(pageIssue) && issueCursor.key
        ? issueCursor.key
        : pageIssue;
    if (issuesPage && issueCursor.view === navigation.activeId)
      return issueCursor.key;
    return navigation.activeId === 'needs-me'
      ? inboxItems?.find((i) => i.id === inboxCursor.current)?.issue?.key
      : null;
  };
  useCommandHandler('issue.openInTab', (params) => {
    const key = params?.key ?? shownIssue();
    if (key && (key !== activeIssue || key === preview))
      void runCommand('issue.open', { key, tab: true });
  });
  // ⌘↵ / ⇧⌘C outside a list, ⌘L and ⇧⌘J anywhere: on the issue shown.
  useCommandHandler('issue.runOnShown', ({ id }) => {
    const key = shownIssue();
    if (key) void runCommand(id, { key });
  });
  useCommandHandler('tabs.togglePin', () => {
    const key = shownIssue();
    if (!key) return;
    const pinned = tabs.tabs.some((t) => t.key === key && t.pinned);
    void runCommand('tabs.setPinned', { key, pinned: !pinned });
  });

  // Peek: the issue panel of the list on show (My work, an epic's issues),
  // else its Inbox item, else My work's panel; else its own page.
  useCommandHandler('issue.peek', ({ key }) => {
    void runCommand('tabs.visit', { key });
    const assignedIssue = assigned?.some((i) => i.key === key);
    const shownList = navigation.activeId === 'my-work' ? assigned : undefined;
    if (issuesPage && shownList?.some((i) => i.key === key)) {
      setIssueCursor({ view: navigation.activeId, key });
      showInspector();
      return;
    }
    // An epic's page, its selected issue (⌘K's Peek): its right panel.
    if (
      pageEpic &&
      issueCursor.view === epicCursorView(pageEpic) &&
      issueCursor.key === key
    ) {
      showInspector();
      void runCommand('panel.showIssue', undefined);
      return;
    }
    const item = inboxItems?.find((i) => i.issue?.key === key);
    if (item) {
      navigation.go('needs-me');
      setInboxCursor({ current: item.id });
      showInspector();
      return;
    }
    if (assignedIssue) {
      navigation.go('my-work');
      setIssueCursor({ view: 'my-work', key });
      showInspector();
      return;
    }
    void runCommand('issue.open', { key });
  });
}
