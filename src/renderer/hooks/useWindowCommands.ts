import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import type { PageView } from '../../shared/pages';
import { ruleFromEvent } from '../../shared/rules/factory';
import type { TabsView } from '../../shared/tabs';
import { useAgentCommands } from './useAgentCommands';
import { useAssistantCommands } from './useAssistantCommands';
import { useCaptureCommands } from './useCaptureCommands';
import { useIssueOpenCommands } from './useIssueOpenCommands';
import { useMoveOldFilters } from './useIssueFilters';
import { useIssueWriteCommands } from './useIssueWriteCommands';
import type { useNavigation } from './useNavigation';
import { useSkillCommands } from './useSkillCommands';
import { useRuleCommands } from './useRuleCommands';
import { useTabCommands } from './useTabCommands';
import { useTimesheetCommands } from './useTimesheetCommands';
import { useViewRefresh } from './useViewRefresh';
import type { WindowDialogs } from './useWindowDialogs';

/** Every feature's window-wide commands, handled while the window is open. */
export function useWindowCommands({
  navigation,
  page,
  tabs,
  assigned,
  inboxItems,
  showInspector,
  shownIssue,
  dialogs,
}: {
  navigation: ReturnType<typeof useNavigation>;
  page: PageView;
  tabs: TabsView;
  assigned: Issue[] | undefined;
  inboxItems: InboxItem[] | undefined;
  showInspector: () => void;
  shownIssue: () => string | null | undefined;
  dialogs: WindowDialogs;
}) {
  useAssistantCommands(
    () => navigation.go('assistant'),
    page.id === 'assistant',
  );
  useAgentCommands();
  useCaptureCommands(navigation);
  useIssueWriteCommands();
  useMoveOldFilters();
  useViewRefresh();
  useTimesheetCommands(() => navigation.go('week'));
  useIssueOpenCommands({
    navigation,
    tabs,
    activeIssue: page.activeIssue,
    pageIssue: page.pageIssue,
    pageEpic: page.epicPage ? page.pageIssue : null,
    issuesPage: page.issuesPage,
    assigned,
    inboxItems,
    showInspector,
  });
  useTabCommands({
    navigation,
    tabs,
    activeIssue: page.activeIssue,
    onEditGroup: dialogs.setEditingGroup,
  });
  useRuleCommands({
    navigation,
    inboxItems,
    showInspector,
    onRecheck: () => dialogs.setRecheck(true),
    onFromEvent: (event) =>
      dialogs.setRuleDraft({ rule: ruleFromEvent(event) }),
    shownIssue,
    onDraft: dialogs.setRuleDraft,
  });
  useSkillCommands({ navigation, showInspector });
}
