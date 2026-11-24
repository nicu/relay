import type { MentionListState } from './RichTextEditor';
import { Avatar } from './Avatar';
import { PaletteItem } from './Palette';
import { Popover } from './Popover';
import { Pressable } from './Pressable';
import styles from './MentionList.module.css';

/**
 * The `@` list under the caret: people, the arrow keys' pick lit (the
 * pointer moves it, as in a menu). `RichTextEditor` draws it while a search
 * finds someone.
 */
export function MentionList({ list }: { list: MentionListState }) {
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
            <PaletteItem
              testId="mention-list-item-pick"
              id={`mention-${person.id}`}
              menu
              lead={
                <Avatar name={person.name} src={person.avatarUrl} size="xs" />
              }
              label={person.name}
              active={index === list.selected}
              onPointerMove={() => list.hover(index)}
            />
          </Pressable>
        ))}
      </div>
    </Popover>
  );
}
