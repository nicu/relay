import { useMemo } from 'react';
import { RELEASES_LIST } from '../../shared/data/queries';
import { useIssueList } from '../data/useIssueList';
import { useReleaseLanes } from '../data/useReleaseLanes';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { useRailFolds } from '../hooks/useRailFolds';
import { RailLayout } from '../layouts/RailLayout';
import { ReleaseRowPresenter } from '../presenters/ReleaseRowPresenter';
import { RailListSectionPresenter } from '../presenters/RailListSectionPresenter';
import { RailFoldsContext } from '../primitives';
import {
  releaseLaneViews,
  type ReleaseLaneView,
} from '../view-models/releaseLanes';
import { RailListContainer } from './RailListContainer';

/**
 * The Releases page's rail: what shipped last, what's current and what's
 * next, a section each, every release with its role's mark, its day and
 * `done/total`; a click opens the release, ⌘-click in a new tab. Space
 * peeks at a row's issue over it.
 */
export function ReleasesRailContainer() {
  const lanes = useReleaseLanes().data;
  const issues = useIssueList(RELEASES_LIST).data;
  const now = useNow();
  const { workingDays, daysOff } = useCalendarPrefs();
  const groups = useMemo(
    () =>
      lanes
        ? releaseLaneViews(lanes, issues ?? [], now, { workingDays, daysOff })
        : [],
    [lanes, issues, now, workingDays, daysOff],
  );
  const folds = useRailFolds();
  return (
    <RailFoldsContext.Provider value={folds}>
      <RailLayout>
        {groups.map((group) => (
          <RailListSectionPresenter
            key={group.role}
            testId={{ id: 'release-lanes', 'data-role': group.title }}
            title={group.title}
            always
            count={group.lanes.length}
            list={
              <RailListContainer<ReleaseLaneView>
                items={group.lanes}
                getKey={(lane) => lane.key}
                getLabel={(lane) => lane.name}
                label={group.title}
                renderItem={(lane, state) => (
                  <ReleaseRowPresenter
                    testId={{
                      id: 'release-lane-row',
                      'data-release': lane.name,
                    }}
                    release={lane}
                    title={`${lane.title} · Open ${lane.name}`}
                    focused={state.focused}
                  />
                )}
                onOpen={(lane, how) =>
                  void runCommand('releases.open', {
                    name: lane.name,
                    tab: how?.tab,
                  })
                }
              />
            }
          />
        ))}
      </RailLayout>
    </RailFoldsContext.Provider>
  );
}
