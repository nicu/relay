import { useState } from 'react';
import { useActivityCursor } from '../hooks/useActivityCursor';
import type { ActivityView } from '../../shared/activity';
import { StandupPanelContainer } from './StandupPanelContainer';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { Icon } from '../primitives';
import { ActivityBucketContainer } from './ActivityBucketContainer';
import type { InspectorFocus } from './IssueInspectorContainer';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The Activity page's right panel: what the picked dot holds, else the
 * day's; a signal's issue, opened at it (`panel.showEvent`), until another
 * day shows. On the Standup view, only the issue picked there, as My work's
 * panel: why it's there in its reason bar.
 */
export function ActivityPanelContainer({
  view,
  listIssue,
}: {
  /** The Activity page's view, from the page shown. */
  view: ActivityView;
  /** The issue the Standup view's list has picked. */
  listIssue: string | null;
}) {
  if (view === 'standup') return <StandupPanelContainer issueKey={listIssue} />;
  return <ActivityDayPanelContainer />;
}

/** The Activity view's panel: the picked dot's or the day's signals, and a signal's issue. */
function ActivityDayPanelContainer() {
  const [cursor] = useActivityCursor();
  const [shown, setShown] = useState<
    (InspectorFocus & { key: string; day: string }) | null
  >(null);
  useCommandHandler('panel.showEvent', ({ key, id, at, tab }) => {
    setShown((last) => ({
      key,
      day: cursor.day,
      ...(id ? { id } : {}),
      ...(tab ? { tab } : {}),
      at,
      n: (last?.n ?? 0) + 1,
    }));
    void runCommand('panel.showIssue', undefined);
  });
  const focus = shown?.day === cursor.day ? shown : null;
  const page = {
    label: 'Activity',
    lead: <Icon name="history" size="sm" />,
    body: <ActivityBucketContainer />,
  };
  const selected = focus?.key ?? null;
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected)}
      preferred="issue"
      reset={selected}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
          selectedFocus={focus}
        />
      )}
    />
  );
}
