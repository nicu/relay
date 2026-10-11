import { HeaderBar, Text } from '../primitives';

/** `Notifications 12` over Notification history. */
export function NotificationsHeaderPresenter({ count }: { count: number }) {
  return (
    <HeaderBar>
      <Text variant="viewTitle" as="h1">
        Notifications
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
