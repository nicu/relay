import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { peekListView, type PageView } from '../../shared/pages';
import { ruleFromEvent } from '../../shared/rules/factory';
import type { TabsView } from '../../shared/tabs';
import { useAgentCommands } from './useAgentCommands';
import { useAssistantCommands } from './useAssistantCommands';
import { useIssueOpenCommands } from './useIssueOpenCommands';
import { useMoveOldFilters } from './useIssueFilters';
import { useIssueWriteCommands } from './useIssueWriteCommands';
import type { Navigation } from './useNavigation';
import { useSkillCommands } from './useSkillCommands';
import { usePlaybookCommands } from './usePlaybookCommands';
import { useRuleCommands } from './useRuleCommands';
import { useTabCommands } from './useTabCommands';
import { useTimesheetCommands } from './useTimesheetCommands';
import { useToolbarCustomizer } from './useToolbar';
import { useViewRefresh } from './useViewRefresh';
import type { WindowDialogs } from './useWindowDialogs';

/** Every feature's window-wide commands, handled while the window is open. */
export function useWindowCommands({
  navigation,
  page,
  tabs,
  assigned,
  inboxItems,
  shownIssue,
  dialogs,
}: {
  navigation: Navigation;
  page: PageView;
  tabs: TabsView;
  assigned: Issue[] | undefined;
  inboxItems: InboxItem[] | undefined;
  shownIssue: () => string | null | undefined;
  dialogs: WindowDialogs;
}) {
  useAssistantCommands();
  useAgentCommands();
  useIssueWriteCommands();
  useMoveOldFilters();
  useViewRefresh();
  useTimesheetCommands(() => navigation.go('timesheet'));
  useIssueOpenCommands({
    navigation,
    tabs,
    activeIssue: page.activeIssue,
    pageIssue: page.pageIssue,
    peekView: peekListView(page),
    assigned,
    inboxItems,
  });
  useTabCommands({ navigation });
  useToolbarCustomizer(page);
  useRuleCommands({
    navigation,
    inboxItems,
    onRecheck: () => dialogs.setRecheck(true),
    onFromEvent: (event) =>
      dialogs.setRuleDraft({ rule: ruleFromEvent(event) }),
    shownIssue,
    onDraft: dialogs.setRuleDraft,
  });
  useSkillCommands({ navigation });
  usePlaybookCommands({ navigation });
}
