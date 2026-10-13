import type { ReactNode, Ref } from 'react';
import { Button, Text } from '../primitives';
import styles from './SettingsMcpClientsPresenter.module.css';

export interface McpClientItem {
  id: string;
  /** The label, edited in place (a container). */
  name: ReactNode;
  /** "Claude Code 1.0.4 · last used 2 minutes ago". */
  meta: string;
  /** Read only or Read & write (a container). */
  access: ReactNode;
  onCopy: () => void;
  onRegenerate: () => void;
  onRemove: () => void;
}

/** MCP clients, one row each with its actions, then Add client. */
export function SettingsMcpClientsPresenter({
  clients,
  empty,
  addOpen,
  addRef,
  onAdd,
}: {
  clients: McpClientItem[];
  empty: string;
  addOpen: boolean;
  addRef: Ref<HTMLButtonElement>;
  onAdd: () => void;
}) {
  return (
    <div className={styles.list}>
      {clients.length === 0 && <Text variant="detailMuted">{empty}</Text>}
      {clients.map((client) => (
        <div key={client.id} className={styles.client}>
          <span className={styles.who}>
            {client.name}
            <Text variant="status" truncate>
              {client.meta}
            </Text>
          </span>
          <span className={styles.actions}>
            {client.access}
            <Button size="control" variant="raised" onClick={client.onCopy}>
              Copy config
            </Button>
            <Button
              size="control"
              variant="raised"
              onClick={client.onRegenerate}
            >
              Regenerate
            </Button>
            <Button
              size="control"
              variant="raisedDanger"
              onClick={client.onRemove}
            >
              Remove
            </Button>
          </span>
        </div>
      ))}
      <span className={styles.add}>
        <Button
          size="control"
          variant="pick"
          buttonRef={addRef}
          expanded={addOpen}
          onClick={onAdd}
        >
          Add client
        </Button>
      </span>
    </div>
  );
}
