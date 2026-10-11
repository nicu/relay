import { HeaderBar, Icon, Text } from '../primitives';
import styles from './RuleEditor.module.css';

/** `≡ Rule` … `Saved`. */
export function RuleEditorHeaderPresenter({ saved }: { saved: boolean }) {
  return (
    <HeaderBar dense>
      <Icon name="rule" size="header" />
      <Text variant="windowTitle">Rule</Text>
      <span className={styles.headerEnd}>
        {saved && <Text variant="status">Saved</Text>}
      </span>
    </HeaderBar>
  );
}
