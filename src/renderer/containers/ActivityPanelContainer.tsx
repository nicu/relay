import type { ActivityBucket } from '../../shared/activity';
import { Icon } from '../primitives';
import { ActivityBucketContainer } from './ActivityBucketContainer';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * Activity's rail: what the picked dot holds, else the day's. Standup's
 * rail too, given its line's day and issue (`StandupPanelContainer`). A
 * signal opens its issue in a peek at it (`usePeekEvents`).
 */
export function ActivityPanelContainer({
  bucket,
  issueKey,
}: {
  bucket?: ActivityBucket;
  issueKey?: string | null;
}) {
  return (
    <PagePanelContainer
      page={{
        label: 'Activity',
        lead: <Icon name="history" size="sm" />,
        body: <ActivityBucketContainer bucket={bucket} issueKey={issueKey} />,
      }}
    />
  );
}
