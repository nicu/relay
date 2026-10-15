import { HeaderBar, Text } from '../primitives';

/** The detail panel's header when the inbox is empty: `Snoozed 3`. */
export function SnoozedHeaderPresenter({ count }: { count: number }) {
  return (
    <HeaderBar>
      <Text variant="heading">Snoozed</Text>
      <Text variant="total">{count}</Text>
    </HeaderBar>
  );
}
