import type { Ref } from 'react';
import { PanelTabs, ToolButton } from '../primitives';
import type { ChatTabView } from '../view-models/chatTabs';
import { ChatStatePresenter } from './ChatStatePresenter';
import styles from './ChatTabsPresenter.module.css';

/**
 * The status bar's end: the Assistant's chats as tabs (each its title,
 * cut short, led by its mark: writing, needs you, answer ready), the one
 * the floating chat shows on; then ✦ (a new chat), Chats (the history
 * menu) and Skills (their page). Too many tabs scroll sideways.
 */
export function ChatTabsPresenter({
  tabs,
  active,
  newShown,
  onShow,
  onClose,
  onTabMenu,
  onNew,
  newShortcut,
  historyRef,
  historyOpen,
  onHistory,
  onSkills,
}: {
  tabs: readonly ChatTabView[];
  /** The tab on (its chat shows); none while the chat is folded. */
  active: string | null;
  /** The floating chat shows the new chat: ✦ is pressed. */
  newShown: boolean;
  onShow: (id: string) => void;
  onClose: (id: string) => void;
  onTabMenu: (id: string, at: { x: number; y: number }) => void;
  onNew: () => void;
  newShortcut?: string;
  historyRef: Ref<HTMLButtonElement>;
  historyOpen: boolean;
  onHistory: () => void;
  onSkills: () => void;
}) {
  return (
    <div className={styles.row}>
      <PanelTabs
        testId="chat-tabs"
        label="Chats"
        variant="status"
        tabs={tabs.map((tab) => ({
          value: tab.id,
          label: tab.title,
          title: tab.title,
          lead: tab.mark ? <ChatStatePresenter state={tab.mark} /> : undefined,
        }))}
        value={active}
        onChange={onShow}
        onTabClose={onClose}
        onTabMenu={onTabMenu}
      />
      <span className={styles.tools}>
        <ToolButton
          testId="status-bar-assistant"
          size="header"
          icon="sparkle"
          label="New chat"
          shortcut={newShortcut}
          pressed={newShown}
          onClick={onNew}
        />
        <ToolButton
          testId="status-bar-history"
          size="header"
          icon="history"
          label="Chats"
          popup
          expanded={historyOpen}
          buttonRef={historyRef}
          onClick={onHistory}
        />
        <ToolButton
          testId="status-bar-skills"
          size="header"
          icon="skill"
          label="Skills"
          onClick={onSkills}
        />
      </span>
    </div>
  );
}
