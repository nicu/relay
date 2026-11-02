import { useState } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { SnoozedHeaderPresenter } from '../presenters/SnoozedHeaderPresenter';
import { SnoozedRowPresenter } from '../presenters/SnoozedRowPresenter';
import { untilText } from '../../shared/inbox-text';
import { itemRow } from '../view-models/inboxItem';
import { VirtualListContainer } from './VirtualListContainer';

/** What's snoozed and until when, as Inbox's own snoozed rows. */
export function InboxSnoozedContainer({ snoozed }: { snoozed: InboxItem[] }) {
  const now = useNow();
  const prefs = useStore('app.preferences');
  const linkFor = useIssueLinks();
  const rowHeight = useTokenPx('--inbox-row-h');
  const [selection, setSelection] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  return (
    <DetailPanelLayout
      bare
      header={<SnoozedHeaderPresenter count={snoozed.length} />}
      body={
        <VirtualListContainer<InboxItem>
          items={snoozed}
          getKey={(s) => s.id}
          estimateSize={() => rowHeight}
          multiple={false}
          selection={selection}
          onSelectionChange={setSelection}
          // Enter brings it back, as its button does.
          onActivate={(ids) => void runCommand('inbox.wake', { ids })}
          getLabel={(s) => itemRow(s, now).title}
          label="Snoozed"
          renderItem={(s, state) => (
            <SnoozedRowPresenter
              issueKey={s.issue?.key ?? 'Worklog'}
              type={itemRow(s, now).type}
              title={itemRow(s, now).title}
              until={untilText(s, prefs.timeFormat)}
              selected={state.selected}
              focused={state.focused}
              onWake={() => void runCommand('inbox.wake', { ids: [s.id] })}
              keyLink={s.issue ? linkFor(s.issue.key) : undefined}
            />
          )}
        />
      }
    />
  );
}
