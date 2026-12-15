import { useUpcomingReleases } from '../data/useUpcomingReleases';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand, useCommandOffered } from '../hooks/useCommands';
import { previewIssue } from '../hooks/useIssuePreview';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRailFieldEditor } from '../hooks/useRailFieldEditor';
import { useStatusActions } from '../hooks/useStatusActions';
import { useStore } from '../hooks/useStore';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { Loader } from '../primitives';
import { issueFieldViews } from '../view-models/issueRail';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';
import { issueKeyProject } from '../../shared/issue-key';

/**
 * The issue page's rail: Details, Development (from Jira's dev tool
 * integration), Links (Jira's, yours, and those in the text) and Related.
 * An epic's page has its own rail (`EpicRailContainer`).
 */
export function IssueRailContainer({ issueKey }: { issueKey: string | null }) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return <IssueRail key={issueKey} issueKey={issueKey} />;
}

function IssueRail({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  // A fix version links to its release only while Releases is on.
  const releasesOn = useCommandOffered('releases.open');
  const data = details.data;
  const editor = useRailFieldEditor(issueKey);
  const { offScreen } = useStore('jira.siteFields');
  const statusActions = useStatusActions(data?.issue);
  // An empty Fix version shows only while its project has a release.
  const releases = useUpcomingReleases().data;
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  if (!data || phase !== 'content') {
    return phase === 'loader' ? (
      <Loader size="panel" label="Loading issue…" />
    ) : null;
  }
  return (
    <IssueRailSectionsContainer
      issueKey={issueKey}
      data={data}
      fields={issueFieldViews(data, {
        change: (command) => () =>
          void runCommand(command, { key: data.issue.key }),
        editor,
        openRelease: releasesOn
          ? (name) => void runCommand('releases.open', { name })
          : undefined,
        offScreen: offScreen[issueKeyProject(data.issue.key)],
        statusActions,
        preview: (key) => (element) => previewIssue(key, element),
        versions: releases?.some((release) =>
          release.projects.includes(issueKeyProject(data.issue.key)),
        ),
      })}
      related
    />
  );
}
