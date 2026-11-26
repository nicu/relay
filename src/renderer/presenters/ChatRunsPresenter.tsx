import type { Ref } from 'react';
import { PanelTabs, ToolButton } from '../primitives';
import type { ChatRunView } from '../view-models/chatRuns';
import { ChatStatePresenter } from './ChatStatePresenter';
import styles from './ChatRunsPresenter.module.css';

/**
 * The status bar's end: the Assistant's runs (each its chat's title, cut
 * short, led by its mark: writing, needs you, answer ready), the one the
 * floating chat shows on; then ✦ (the chat, ⌘J), Chats (the history menu)
 * and Skills (their page). Too many runs scroll sideways.
 */
export function ChatRunsPresenter({
  runs,
  active,
  chatShown,
  onShow,
  onRunMenu,
  onAssistant,
  assistantShortcut,
  historyRef,
  historyOpen,
  onHistory,
  onSkills,
}: {
  runs: readonly ChatRunView[];
  /** The run on (its chat shows); none while the chat is folded. */
  active: string | null;
  /** The floating chat shows: ✦ is pressed. */
  chatShown: boolean;
  onShow: (id: string) => void;
  onRunMenu: (id: string, at: { x: number; y: number }) => void;
  onAssistant: () => void;
  assistantShortcut?: string;
  historyRef: Ref<HTMLButtonElement>;
  historyOpen: boolean;
  onHistory: () => void;
  onSkills: () => void;
}) {
  return (
    <div className={styles.row}>
      <PanelTabs
        testId="chat-runs"
        label="Assistant runs"
        variant="status"
        tabs={runs.map((run) => ({
          value: run.id,
          label: run.title,
          title: run.title,
          lead: <ChatStatePresenter state={run.mark} />,
        }))}
        value={active}
        onChange={onShow}
        onTabMenu={onRunMenu}
      />
      <span className={styles.tools}>
        <ToolButton
          testId="status-bar-assistant"
          size="bar"
          icon="sparkle"
          label="Assistant"
          shortcut={assistantShortcut}
          pressed={chatShown}
          onClick={onAssistant}
        />
        <ToolButton
          testId="status-bar-history"
          size="bar"
          icon="history"
          label="Chats"
          popup
          expanded={historyOpen}
          buttonRef={historyRef}
          onClick={onHistory}
        />
        <ToolButton
          testId="status-bar-skills"
          size="bar"
          icon="skill"
          label="Skills"
          onClick={onSkills}
        />
      </span>
    </div>
  );
}
