import { Chip, Icon } from '../primitives';
import styles from './SearchPillsPresenter.module.css';

/** A search pill: Comments, By Ana Pop ×, Not done. */
export interface SearchPillView {
  id: string;
  label: string;
  selected: boolean;
  /** Holds a value (a person): an × takes it off. */
  removable?: boolean;
}

/**
 * The search pills, in groups (where the words match, who, which issues):
 * ⌘P's under its field and the Search page's under its chips, the same.
 * `domId` names each pill's element, the people menu dropping from it.
 */
export function SearchPillsPresenter({
  pills,
  cursor,
  domId,
  keepFocus = false,
  onPill,
}: {
  pills: SearchPillView[][];
  /** The pill the keyboard is on (⌘P's, its focus kept in the field). */
  cursor?: string;
  domId: (id: string) => string;
  /** A click leaves focus where it was (⌘P's caret in its field). */
  keepFocus?: boolean;
  onPill: (id: string) => void;
}) {
  return (
    <div
      className={styles.pills}
      role="group"
      aria-label="Filters"
      onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
    >
      {pills.map((group) => (
        <div key={group[0]?.id} className={styles.group}>
          {group.map((pill) => (
            <Chip
              on={pill.selected}
              pressed={pill.selected}
              onClick={() => onPill(pill.id)}
              mark={pill.removable && <Icon name="close" size="sm" />}
              testId={{ id: 'search-pill', 'data-pill-id': pill.id }}
              key={pill.id}
              id={domId(pill.id)}

              active={pill.id === cursor}
            >
              {pill.label}
            </Chip>
          ))}
        </div>
      ))}
    </div>
  );
}
