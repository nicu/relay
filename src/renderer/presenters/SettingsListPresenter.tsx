import type { ReactNode, Ref } from 'react';
import { Button, Text } from '../primitives';
import type { SettingsAction } from './SettingsActionsPresenter';
import styles from './SettingsListPresenter.module.css';

export interface SettingsListItem {
  id: string;
  /** The name: text, or a container that edits it in place. */
  name: ReactNode;
  /** "Claude Code 1.0.4 · last used 2 minutes ago". */
  meta: string;
  /** Controls before the buttons (an access picker). */
  controls?: ReactNode;
  actions: SettingsAction[];
  /** More settings of the item, on their own line under it (a repository's mapping). */
  detail?: ReactNode;
}

/**
 * Things a setting holds (MCP clients, linked repositories): one row each
 * with its actions, then the add button, or what replaces it while adding.
 */
export function SettingsListPresenter({
  items,
  empty,
  add,
  adding,
}: {
  items: SettingsListItem[];
  empty: string;
  /** The add button; with `buttonRef`, it opens a menu (MCP clients' kinds). None: nothing to add. */
  add?: {
    label: string;
    open?: boolean;
    buttonRef?: Ref<HTMLButtonElement>;
    onClick: () => void;
  };
  /** Shown instead of the add button (a field for a name). */
  adding?: ReactNode;
}) {
  return (
    <div className={styles.list}>
      {items.length === 0 && (
        <Text testId="settings-list-empty" variant="detailMuted">
          {empty}
        </Text>
      )}
      {items.map((item) => (
        <div
          data-testid="settings-list-item"
          data-item-id={item.id}
          key={item.id}
          className={styles.item}
        >
          <span data-testid="settings-list-item-who" className={styles.who}>
            {item.name}
            <Text testId="settings-list-item-meta" variant="status" truncate>
              {item.meta}
            </Text>
          </span>
          <span className={styles.actions}>
            {item.controls}
            {item.actions.map((action) => (
              <Button
                testId={{
                  id: 'settings-action',
                  'data-action-label': action.label,
                }}
                key={action.label}
                size="control"
                variant={action.danger ? 'raisedDanger' : 'raised'}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </span>
          {item.detail && (
            <div
              data-testid="settings-list-item-detail"
              className={styles.detail}
            >
              {item.detail}
            </div>
          )}
        </div>
      ))}
      {(adding || add) && (
        <span className={styles.add}>
          {adding ??
            (add && (
              <Button
                testId="settings-list-add"
                size="control"
                variant={add.buttonRef ? 'pick' : 'raised'}
                buttonRef={add.buttonRef}
                expanded={add.buttonRef ? add.open : undefined}
                onClick={add.onClick}
              >
                {add.label}
              </Button>
            ))}
        </span>
      )}
    </div>
  );
}
