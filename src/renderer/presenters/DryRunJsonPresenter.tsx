import { Button, CodeBlock, Text } from '../primitives';
import styles from './DryRunJsonPresenter.module.css';

/** The engine's result for the open item, as JSON, with Copy. */
export function DryRunJsonPresenter({
  json,
  onCopy,
}: {
  json: string;
  onCopy: () => void;
}) {
  return (
    <div className={styles.panel}>
      <span className={styles.bar}>
        <Text variant="meta">What the engine returned for this item</Text>
        <span className={styles.copy}>
          <Button onClick={onCopy}>Copy</Button>
        </span>
      </span>
      <CodeBlock>{json}</CodeBlock>
    </div>
  );
}
