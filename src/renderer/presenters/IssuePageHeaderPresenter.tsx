import type { EpicTone } from '../../shared/workflow';
import {
  Divider,
  HeaderBar,
  Icon,
  Swatch,
  Text,
  ToolButton,
} from '../primitives';
import styles from './IssuePageHeaderPresenter.module.css';

interface IssuePageHeaderPresenterProps {
  issueKey: string;
  /** The epic before the key; a click opens its page. */
  epic?: { name: string; tone: EpicTone; onOpen: () => void };
  pinned: boolean;
  shortcuts: {
    pin?: string;
    copyLink?: string;
    openInJira?: string;
  };
  onTogglePin: () => void;
  onCopyLink: () => void;
  onMore: () => void;
  moreOpen: boolean;
  moreRef?: React.Ref<HTMLButtonElement>;
  onOpenInJira: () => void;
}

/** `■ Rewards checkout › ONE-2318 ……… ☆ ▷ 🔗 ⋯ | ↗` atop an issue's page. */
export function IssuePageHeaderPresenter({
  issueKey,
  epic,
  pinned,
  shortcuts,
  onTogglePin,
  onCopyLink,
  onMore,
  moreOpen,
  moreRef,
  onOpenInJira,
}: IssuePageHeaderPresenterProps) {
  return (
    <HeaderBar>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        {epic && (
          <>
            <button
              type="button"
              className={styles.crumb}
              onClick={epic.onOpen}
            >
              <Swatch tone={epic.tone} />
              <Text variant="meta" truncate>
                {epic.name}
              </Text>
            </button>
            <span className={styles.chevron} aria-hidden="true">
              <Icon name="chevron" size="xs" />
            </span>
          </>
        )}
        <Text variant="mono">{issueKey}</Text>
      </nav>
      <span className={styles.actions}>
        <ToolButton
          size="header"
          icon={pinned ? 'star-filled' : 'star'}
          tone={pinned ? 'pin' : undefined}
          label={pinned ? 'Unpin' : 'Pin'}
          shortcut={shortcuts.pin}
          pressed={pinned}
          onClick={onTogglePin}
        />
        <ToolButton
          size="header"
          icon="play"
          label="Start timer (coming soon)"
          disabled
        />
        <ToolButton
          size="header"
          icon="link"
          label="Copy link"
          shortcut={shortcuts.copyLink}
          onClick={onCopyLink}
        />
        <ToolButton
          size="header"
          icon="more"
          label="More"
          popup
          expanded={moreOpen}
          buttonRef={moreRef}
          onClick={onMore}
        />
        <Divider vertical />
        <ToolButton
          size="header"
          icon="external"
          label="Open in Jira"
          shortcut={shortcuts.openInJira}
          onClick={onOpenInJira}
        />
      </span>
    </HeaderBar>
  );
}
