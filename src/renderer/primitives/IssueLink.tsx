import {
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import styles from './IssueLink.module.css';

export interface IssueLinkActions {
  /** Click: open inside the app. */
  onOpen: () => void;
  /** ⌘/Ctrl-click: open in the browser. */
  onOpenExternal: () => void;
  /**
   * Right-click, the Menu key or ⇧F10; `at` is set for the keyboard. Return
   * the promise of the native menu so the link keeps its ring while it's open.
   */
  onMenu: (at?: { x: number; y: number }) => void | Promise<unknown>;
}

interface IssueLinkProps extends IssueLinkActions {
  issueKey: string;
  /** The issue's Jira URL; for callers (copy, open in browser), never rendered as an `href`. */
  href: string;
  /** `quiet` in rows and headers; `inline` (accent) inside sentences and comments. */
  variant?: 'quiet' | 'inline';
  /** Rows keep their keys out of the tab order; the row has its own menu. */
  focusable?: boolean;
  children?: ReactNode;
}

const isMenuKey = (event: KeyboardEvent) =>
  event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');

/**
 * A Jira key as a link, with the same menu from the mouse and the keyboard.
 * It has no `href`, so middle-click, dragging or "open in new window" can't
 * navigate; it acts only through its callbacks.
 */
export function IssueLink({
  issueKey,
  variant = 'quiet',
  focusable = true,
  onOpen,
  onOpenExternal,
  onMenu,
  children,
}: IssueLinkProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = (at?: { x: number; y: number }) => {
    const shown = onMenu(at);
    if (!shown) return;
    setMenuOpen(true);
    void Promise.resolve(shown).finally(() => setMenuOpen(false));
  };
  const className = [
    styles.link,
    variant === 'inline' && styles.inline,
    menuOpen && styles.focus,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span
      role="link"
      className={className}
      tabIndex={focusable ? 0 : -1}
      aria-haspopup="menu"
      aria-expanded={menuOpen || undefined}
      draggable={false}
      onMouseDown={(event) => event.button === 0 && event.stopPropagation()}
      onClick={(event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button !== 0) return;
        if (event.metaKey || event.ctrlKey) onOpenExternal();
        else onOpen();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        openMenu();
      }}
      onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
        if (isMenuKey(event)) {
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          openMenu({ x: rect.left, y: rect.bottom + 4 });
        } else if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          if (event.metaKey || event.ctrlKey) onOpenExternal();
          else onOpen();
        }
      }}
    >
      {children ?? issueKey}
    </span>
  );
}

interface PullRequestLinkProps {
  /** `PR #123` as written in the text. */
  label: string;
  /** The PR's URL; without it the reference is styled but goes nowhere. */
  href?: string;
  onOpen?: () => void;
  variant?: 'quiet' | 'inline';
  focusable?: boolean;
}

/**
 * A pull-request reference (`PR #123`) drawn like an issue link. No `href`:
 * it opens only through `onOpen`, with the URL in its tooltip.
 */
export function PullRequestLink({
  label,
  href,
  onOpen,
  variant = 'quiet',
  focusable = true,
}: PullRequestLinkProps) {
  const tone = variant === 'inline' ? styles.inline : '';
  if (!href || !onOpen) {
    return (
      <span className={`${styles.ref} ${styles.static} ${tone}`}>{label}</span>
    );
  }
  return (
    <span
      role="link"
      title={href}
      className={`${styles.link} ${styles.ref} ${tone}`}
      tabIndex={focusable ? 0 : -1}
      draggable={false}
      onMouseDown={(event) => event.button === 0 && event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button === 0) onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        onOpen();
      }}
    >
      {label}
    </span>
  );
}
