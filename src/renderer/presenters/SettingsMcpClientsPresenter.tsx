import type { ReactNode, Ref } from 'react';
import { SettingsButton, SettingsMeta, SettingsValue } from '../primitives';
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
      {clients.length === 0 && <SettingsValue>{empty}</SettingsValue>}
      {clients.map((client) => (
        <div key={client.id} className={styles.client}>
          <span className={styles.who}>
            {client.name}
            <SettingsMeta>{client.meta}</SettingsMeta>
          </span>
          <span className={styles.actions}>
            {client.access}
            <SettingsButton onClick={client.onCopy}>Copy config</SettingsButton>
            <SettingsButton onClick={client.onRegenerate}>
              Regenerate
            </SettingsButton>
            <SettingsButton variant="danger" onClick={client.onRemove}>
              Remove
            </SettingsButton>
          </span>
        </div>
      ))}
      <span className={styles.add}>
        <SettingsButton
          variant="pick"
          buttonRef={addRef}
          expanded={addOpen}
          onClick={onAdd}
        >
          Add client
        </SettingsButton>
      </span>
    </div>
  );
}
