import type { Ref } from 'react';
import { SiteMark, SwitcherButton, ToolButton } from '../primitives';
import type { AccountSwitcherView } from '../view-models/accountSwitcher';
import styles from './SidebarHeaderPresenter.module.css';

interface SidebarHeaderPresenterProps {
  account: AccountSwitcherView;
  menuOpen: boolean;
  menuButtonRef: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
  shortcuts: { search?: string; newIssue?: string };
  onSearch: () => void;
  onNewIssue: () => void;
  /** The rail: the mark, then the two buttons under it. */
  compact: boolean;
}

/**
 * The sidebar's top: the account switcher (the site's mark, its name, ▾),
 * then Search and New issue as round buttons.
 */
export function SidebarHeaderPresenter({
  account,
  menuOpen,
  menuButtonRef,
  onOpenMenu,
  shortcuts,
  onSearch,
  onNewIssue,
  compact,
}: SidebarHeaderPresenterProps) {
  return (
    <div
      className={compact ? `${styles.header} ${styles.rail}` : styles.header}
    >
      <SwitcherButton
        testId="account-switcher"
        mark={<SiteMark initials={account.initials} />}
        label={account.name}
        title={account.host ? `${account.host} · Switch account` : undefined}
        compact={compact}
        expanded={menuOpen}
        buttonRef={menuButtonRef}
        onClick={onOpenMenu}
      />
      <ToolButton
        testId="sidebar-search"
        size="round"
        icon="search"
        label="Search"
        shortcut={shortcuts.search}
        onClick={onSearch}
      />
      <ToolButton
        testId="sidebar-new-issue"
        size="round"
        icon="compose"
        label="New issue"
        shortcut={shortcuts.newIssue}
        onClick={onNewIssue}
      />
    </div>
  );
}
