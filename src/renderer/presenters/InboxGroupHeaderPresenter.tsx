import type { EpicTone } from '../../shared/workflow';
import { ListRow, Swatch, Text, ToneIcon, type IconName } from '../primitives';

interface InboxGroupHeaderPresenterProps {
  title: string;
  count: number;
  /** A kind of event (icon) or an epic (swatch). */
  icon?: IconName;
  swatch?: EpicTone | 'none';
  focused: boolean;
}

/** `⟳ Status changes 2` above an inbox group. */
export function InboxGroupHeaderPresenter({
  title,
  count,
  icon,
  swatch,
  focused,
}: InboxGroupHeaderPresenterProps) {
  return (
    <ListRow tone="group" focused={focused}>
      {icon && <ToneIcon name={icon} tone="faint" size="header" />}
      {swatch && <Swatch tone={swatch} />}
      <Text variant="groupTitle">{title}</Text>
      <Text variant="count">{count}</Text>
    </ListRow>
  );
}
