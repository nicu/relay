import type { MouseEvent } from 'react';
import {
  AccentText,
  EventBlock,
  MenuButton,
  Text,
  ThreadEntryFrame,
  ToneIcon,
  type MenuPoint,
} from '../primitives';

/**
 * An issue's Activity entry for the Assistant's suggestion: `✦ Assistant
 * suggested Testing instructions · waiting for you` (the last words show it
 * in its field while it waits), with the entry's menu.
 */
export function FieldAssistantEntryPresenter({
  fieldName,
  waiting,
  time,
  menuOpen,
  focused,
  separated,
  onShow,
  onContextMenu,
  onMenu,
}: {
  fieldName: string;
  /** Still a suggestion: "· waiting for you". */
  waiting: boolean;
  /** "26m". */
  time: string;
  menuOpen?: boolean;
  focused?: boolean;
  separated?: boolean;
  onShow?: () => void;
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  onMenu: (at: MenuPoint) => void;
}) {
  const what = `suggested ${fieldName}`;
  return (
    <EventBlock
      testId={{ id: 'field-assistant-entry', 'data-field': fieldName }}
      unread={false}
      focused={focused}
      separated={separated}
      active={menuOpen}
      label={`Assistant ${what}${waiting ? ', waiting for you' : ''}, ${time}`}
      onContextMenu={onContextMenu}
      action={
        <MenuButton
          testId="field-assistant-entry-menu"
          label="Event options"
          expanded={menuOpen}
          onMenu={onMenu}
        />
      }
    >
      <ThreadEntryFrame
        testId="field-assistant-entry-frame"
        lead={<ToneIcon name="sparkle" tone="sel" size="row" />}
        who="Assistant"
        what={what}
        after={
          waiting && (
            <AccentText testId="field-assistant-entry-waiting" onClick={onShow}>
              · waiting for you
            </AccentText>
          )
        }
        time={<Text variant="age">{time}</Text>}
      />
    </EventBlock>
  );
}
