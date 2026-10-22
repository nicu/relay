import { Icon } from '../primitives';
import { ActivityBucketContainer } from './ActivityBucketContainer';
import { PagePanelContainer } from './PagePanelContainer';

/** The Activity page's right panel: what the picked dot holds, else the range's. */
export function ActivityPanelContainer() {
  return (
    <PagePanelContainer
      page={{
        label: 'Activity',
        lead: <Icon name="history" size="sm" />,
        body: <ActivityBucketContainer />,
        padded: true,
      }}
      selected={null}
    />
  );
}
