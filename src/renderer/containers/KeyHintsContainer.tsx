import { useStore } from '../hooks/useStore';
import { KeyHintsPresenter } from '../presenters/KeyHintsPresenter';

/** A list's key hints, unless the user hid them (preference `keyHints`). */
export function KeyHintsContainer({
  hints,
}: {
  hints: { keys: string[]; label: string }[];
}) {
  const prefs = useStore('app.preferences');
  if (prefs && !prefs.keyHints) return null;
  return <KeyHintsPresenter hints={hints} />;
}
