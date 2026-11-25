import { Pressable, SideRow } from '../primitives';
import styles from './SidebarAutomationPresenter.module.css';

/**
 * The sidebar footer's one door to automation (Rules, Skills, Playbooks):
 * a page row that opens their menu; lit while one of them shows.
 */
export function SidebarAutomationPresenter({
  active,
  compact,
  onOpen,
}: {
  active: boolean;
  compact: boolean;
  onOpen: () => void;
}) {
  return (
    <Pressable
      testId="sidebar-automation"
      className={styles.row}
      title={compact ? 'Automation' : undefined}
      onClick={onOpen}
    >
      <SideRow
        kind="nav"
        label="Automation"
        icon="flow"
        active={active}
        compact={compact}
      />
    </Pressable>
  );
}
