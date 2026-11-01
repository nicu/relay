import { HeaderBar, Text } from '../primitives';

/** The detail panel's header when the inbox is empty: `Snoozed 3`. */
export function SnoozedHeaderPresenter({ count }: { count: number }) {
  return (
    <HeaderBar testId="snoozed-header">
      <Text testId="snoozed-title" variant="heading">
        Snoozed
      </Text>
      <Text testId="snoozed-count" variant="total">
        {count}
      </Text>
    </HeaderBar>
  );
}
