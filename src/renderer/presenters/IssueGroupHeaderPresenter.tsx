import type { GroupMarker } from '../../shared/workflow';
import { Disclosure, ListRow, Text } from '../primitives';
import { GroupMarkerPresenter } from './GroupMarkerPresenter';

interface IssueGroupHeaderPresenterProps {
  title: string;
  count: number;
  marker: GroupMarker;
  expanded: boolean;
  focused: boolean;
}

/** A group's header row in the issue list: ⌄ ● Title  count. */
export function IssueGroupHeaderPresenter({
  title,
  count,
  marker,
  expanded,
  focused,
}: IssueGroupHeaderPresenterProps) {
  return (
    <ListRow tone="group" focused={focused}>
      <Disclosure expanded={expanded} />
      <GroupMarkerPresenter marker={marker} />
      <Text variant="groupTitle" truncate>
        {title}
      </Text>
      <Text variant="count">{count}</Text>
    </ListRow>
  );
}
