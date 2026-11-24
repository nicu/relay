import type {
  EpicTone,
  GroupTone,
  PriorityLevel,
  StatusKind,
} from '../../shared/workflow';
import styles from './PropDot.module.css';
import { StatusIcon } from './StatusIcon';
import tones from './tones.module.css';

export type { PriorityLevel };

/**
 * What leads a property's value: a status (its `StatusIcon`, as everywhere a
 * status shows), or a dot for a priority or an epic, or in a status tone
 * (`bad`: blocked, as the Blocked column's); `plain` is a quiet dot that
 * means nothing more (a date: `● Target 14 Nov`).
 */
export type PropDot =
  | { status: StatusKind }
  | { priority: PriorityLevel }
  | { epic: EpicTone }
  | { tone: GroupTone }
  | { plain: true };

function dotClass(dot: Exclude<PropDot, { status: StatusKind }>) {
  if ('plain' in dot) return tones.muted;
  if ('tone' in dot) return tones[dot.tone];
  if ('priority' in dot) return styles[`prio-${dot.priority}`];
  return tones[`epic${dot.epic}`];
}

/**
 * A property's lead (a `Chip`'s under an issue's title, the issue page's
 * Details, menus): a status's icon, or the dot.
 */
export function PropDotMark({ dot }: { dot: PropDot }) {
  if ('status' in dot) return <StatusIcon kind={dot.status} />;
  return (
    <span className={`${styles.dot} ${dotClass(dot)}`} aria-hidden="true" />
  );
}
