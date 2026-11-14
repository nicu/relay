import { useState } from 'react';
import { isoDate } from '../../shared/calendar';
import { useHandover } from '../data/useHandover';
import { useHandoverAsked } from '../hooks/useHandoverDrafts';
import { useNow } from '../hooks/useNow';
import { Icon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { HandoverPanelContainer } from './HandoverPanelContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * My work's right panel: the selected issue; on the last working day before
 * a day off, also the Handover pane (shared/handover.ts), which
 * `handover.prepare` shows.
 */
export function MyWorkPanelContainer({
  listIssue,
}: {
  listIssue: string | null;
}) {
  const date = isoDate(new Date(useNow()));
  const handover = useHandover(date).data;
  const asked = useHandoverAsked();
  // The pane asked for shows until another issue is picked.
  const [askedOn, setAskedOn] = useState({ asked, issue: listIssue });
  if (askedOn.asked !== asked) setAskedOn({ asked, issue: listIssue });

  if (!handover?.absence) {
    return (
      <SidePanelSwitchContainer
        firstLabel="Issue"
        reset={listIssue}
        details={(sideSwitch) => (
          <IssueInspectorContainer
            issueKey={listIssue}
            sideSwitch={sideSwitch}
          />
        )}
      />
    );
  }
  const page = {
    label: 'Handover',
    lead: <Icon name="calendar" size="sm" />,
    body: <HandoverPanelContainer handover={handover} />,
    padded: true,
  };
  const showHandover = asked > 0 && askedOn.issue === listIssue;
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, listIssue)}
      preferred={showHandover ? 'page' : 'issue'}
      reset={`${listIssue ?? ''}|${asked}`}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={listIssue}
        />
      )}
    />
  );
}
