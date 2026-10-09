import type { GroupMarker } from '../../shared/workflow';
import { Text } from '../primitives';
import { GroupMarkerPresenter } from './GroupMarkerPresenter';
import styles from './BoardColumnHeaderPresenter.module.css';

interface BoardColumnHeaderPresenterProps {
  title: string;
  count: number;
  marker: GroupMarker;
}

export function BoardColumnHeaderPresenter({
  title,
  count,
  marker,
}: BoardColumnHeaderPresenterProps) {
  return (
    <div className={styles.header}>
      <GroupMarkerPresenter marker={marker} />
      <Text variant="groupTitle" truncate>
        {title}
      </Text>
      <Text variant="count">{count}</Text>
    </div>
  );
}
