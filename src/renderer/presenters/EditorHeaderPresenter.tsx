import { HeaderBar, Icon, Text, type IconName } from '../primitives';

/** An editor panel's header: `≡ Rule` or `✦ Recipe` … `Saved`. */
export function EditorHeaderPresenter({
  icon,
  title,
  saved,
}: {
  icon: IconName;
  title: string;
  saved: boolean;
}) {
  return (
    <HeaderBar
      dense
      controls
      actions={saved && <Text variant="status">Saved</Text>}
    >
      <Icon name={icon} size="header" />
      <Text variant="windowTitle">{title}</Text>
    </HeaderBar>
  );
}
