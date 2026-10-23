import { useState } from 'react';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { Icon } from '../primitives';
import { ActivityBucketContainer } from './ActivityBucketContainer';
import type { InspectorFocus } from './IssueInspectorContainer';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * The Activity page's right panel: what the picked dot holds, else the
 * day's; a signal's issue, opened at it (`panel.showEvent`), until another
 * day shows.
 */
export function ActivityPanelContainer() {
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
  return (
    <PagePanelContainer
      page={{
        label: 'Activity',
        lead: <Icon name="history" size="sm" />,
        body: <ActivityBucketContainer />,
      }}
      selected={focus?.key ?? null}
      selectedFocus={focus}
    />
  );
}
