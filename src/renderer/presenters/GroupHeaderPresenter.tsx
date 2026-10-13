import type { ReactNode } from 'react';
import { Disclosure, ListRow, Text } from '../primitives';

interface GroupHeaderPresenterProps {
  title: string;
  count: number;
  /** The group's mark: a status dot, an epic swatch or a kind's icon. */
  lead?: ReactNode;
  /** Set where the list folds groups: shows the ⌄ / › disclosure. */
  expanded?: boolean;
  focused: boolean;
}

/** A group's header row in a list: ⌄ ● Title  count. */
export function GroupHeaderPresenter({
  title,
  count,
  lead,
  expanded,
  focused,
}: GroupHeaderPresenterProps) {
  return (
    <ListRow tone="group" focused={focused}>
      {expanded !== undefined && <Disclosure expanded={expanded} />}
      {lead}
      <Text variant="groupTitle" truncate>
        {title}
      </Text>
      <Text variant="count">{count}</Text>
    </ListRow>
  );
}
