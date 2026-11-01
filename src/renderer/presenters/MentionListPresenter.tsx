import { Avatar, Pressable, PickerItem, Popover } from '../primitives';
import type { MentionListState } from '../primitives';
import styles from './MentionListPresenter.module.css';

/** The `@` list under the caret: people, the arrow keys' pick marked. */
export function MentionListPresenter({ list }: { list: MentionListState }) {
  return (
    <Popover
      testId="mention-list"
      label="People"
      // Under the `@`, or over its line when there's no room below.
      anchor={{ x: list.at.left, y: list.at.bottom, top: list.at.top }}
      fit
      flush
    >
      <div className={styles.list} role="listbox">
        {list.items.map((person, index) => (
          <Pressable
            testId={{ id: 'mention-list-item', 'data-person-id': person.id }}
            key={person.id}
            className={styles.row}
            // Keep the caret in the editor while picking.
            isolate
            onClick={() => list.pick(index)}
          >
            <PickerItem
              testId="mention-list-item-pick"
              checked={false}
              mark={false}
              focused={index === list.selected}
            >
              <span
                data-testid="mention-list-item-name"
                className={styles.person}
              >
                <Avatar name={person.name} src={person.avatarUrl} size="xs" />
                {person.name}
              </span>
            </PickerItem>
          </Pressable>
        ))}
      </div>
    </Popover>
  );
}
