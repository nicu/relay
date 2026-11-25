import { Icon } from '../primitives';
import { ActivityBucketContainer } from './ActivityBucketContainer';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * The Activity page's rail: what the picked dot holds, else the day's. A
 * signal opens its issue in a peek at it (`usePeekEvents`). The Standup
 * view has no rail: only its peek.
 */
export function ActivityPanelContainer() {
  return (
    <PagePanelContainer
      page={{
        label: 'Activity',
        lead: <Icon name="history" size="sm" />,
        body: <ActivityBucketContainer />,
      }}
    />
  );
}
