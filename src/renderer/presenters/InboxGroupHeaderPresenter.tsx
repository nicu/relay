import type { EpicTone } from '../../shared/workflow';
import {
  Disclosure,
  ListRow,
  Swatch,
  Text,
  ToneIcon,
  type IconName,
} from '../primitives';

interface InboxGroupHeaderPresenterProps {
  title: string;
  count: number;
  /** A kind of event (icon) or an epic (swatch). */
  icon?: IconName;
  swatch?: EpicTone | 'none';
  /** Set where the list folds groups: shows the ⌄ / › disclosure. */
  expanded?: boolean;
  focused: boolean;
}

/** `⟳ Status changes 2` above an inbox group; `⌄` first where it folds. */
export function InboxGroupHeaderPresenter({
  title,
  count,
  icon,
  swatch,
  expanded,
  focused,
}: InboxGroupHeaderPresenterProps) {
  return (
    <ListRow tone="group" focused={focused}>
      {expanded !== undefined && <Disclosure expanded={expanded} />}
      {icon && <ToneIcon name={icon} tone="faint" size="header" />}
      {swatch && <Swatch tone={swatch} />}
      <Text variant="groupTitle">{title}</Text>
      <Text variant="count">{count}</Text>
    </ListRow>
  );
}
