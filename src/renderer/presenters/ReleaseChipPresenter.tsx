import type { ReleaseRole } from '../../shared/release-lanes';
import { Text, WorklogBlock } from '../primitives';
import { GroupMarkerPresenter } from './GroupMarkerPresenter';
import styles from './ReleaseChipPresenter.module.css';

/**
 * A release on a calendar's day (the Releases page's): its role's mark, as
 * its group header has, and its name, on the calendar's chip.
 */
export function ReleaseChipPresenter({
  name,
  role,
  late,
  title,
}: {
  name: string;
  role: ReleaseRole | null;
  late: boolean;
  /** What hovering says (`4.2 · Current · NW, SHIP`). */
  title: string;
}) {
  return (
    <span className={styles.chip} title={title}>
      <WorklogBlock
        testId={{
          id: 'release-chip',
          'data-release': name,
          'data-role': role ?? 'none',
        }}
        compact
      >
        <span className={styles.line}>
          <GroupMarkerPresenter marker={{ kind: 'release', role, late }} />
          <Text testId="release-chip-name" variant="blockKey" truncate>
            {name}
          </Text>
        </span>
      </WorklogBlock>
    </span>
  );
}
