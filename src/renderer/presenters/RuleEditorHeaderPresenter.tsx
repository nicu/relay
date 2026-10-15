import { HeaderBar, Icon, Text } from '../primitives';

/** `≡ Rule` … `Saved`. */
export function RuleEditorHeaderPresenter({ saved }: { saved: boolean }) {
  return (
    <HeaderBar
      dense
      controls
      actions={saved && <Text variant="status">Saved</Text>}
    >
      <Icon name="rule" size="header" />
      <Text variant="windowTitle">Rule</Text>
    </HeaderBar>
  );
}
