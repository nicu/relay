import { HeaderBar, Icon, RuleTag, Text } from '../primitives';
import styles from './RuleEditor.module.css';

/** `≡ Rule` … `Saved` `12× · 30d`. */
export function RuleEditorHeaderPresenter({
  hits,
  saved,
}: {
  hits: number;
  saved: boolean;
}) {
  return (
    <HeaderBar dense>
      <Icon name="rule" size="header" />
      <Text variant="windowTitle">Rule</Text>
      <span className={styles.headerEnd}>
        {saved && <Text variant="status">Saved</Text>}
        <RuleTag variant="count">{`${hits}× · 30d`}</RuleTag>
      </span>
    </HeaderBar>
  );
}
