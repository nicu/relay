import { runCommand } from './useCommands';
import { epicCursorView, useIssueCursor } from './useIssueCursor';

/**
 * Space on an epic page's row: the issue in this page's own right panel
 * (`PageSidePanelContainer`, its issue pane), not a peek over the page.
 */
export function useEpicPeek(epicKey: string) {
  const [, setIssueCursor] = useIssueCursor();
  return (key: string) => {
    void runCommand('tabs.visit', { key });
    setIssueCursor({ view: epicCursorView(epicKey), key });
    void runCommand('view.showSidePanel', undefined);
    void runCommand('panel.showIssue', undefined);
  };
}
