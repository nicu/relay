import {
  useEffect,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { isMenuKey, menuAnchor } from './menuAnchor';
import { testAttrs, type TestId } from './testId';
import styles from './IssueLink.module.css';

export interface IssueLinkActions {
  /** Click: open inside the app. */
  onOpen: () => void;
  /** ⌘/Ctrl-click, middle-click: open in a new tab. */
  onOpenInTab: () => void;
  /** ⇧⌘/⇧Ctrl-click: open in the browser. */
  onOpenExternal: () => void;
  /**
   * Right-click, the Menu key or ⇧F10; `at` is set for the keyboard. Return
   * the promise of the menu so the link keeps its ring while it's open.
   */
  onMenu: (at?: { x: number; y: number }) => void | Promise<unknown>;
  /**
   * The pointer resting on a key in text or a row (`element`), or leaving
   * it (null): its preview. Keys in headers don't preview: their issue is
   * the one shown.
   */
  onPreview?: (element: Element | null) => void;
}

interface IssueLinkProps extends IssueLinkActions {
  testId?: TestId;
  issueKey: string;
  /** How the key reads (a draft's `New`), unless `children` draw it. */
  label?: string;
  /** The issue's Jira URL; for callers (copy, open in browser), never rendered as an `href`. */
  href: string;
  /** `quiet` in rows and headers; `inline` (accent) inside sentences and comments. */
  variant?: 'quiet' | 'inline';
  /** Rows keep their keys out of the tab order; the row has its own menu. */
  focusable?: boolean;
  /** Drawn before the text, inside the link (an issue type icon). */
  lead?: ReactNode;
  /** `key`: mono, like a Jira key; `text`: the surrounding face (an epic's name). */
  face?: 'key' | 'text';
  /**
   * Previews on hover (`onPreview`). Keys in text always do; a row's key
   * (`IssueKeyPresenter`) turns it on; a header's stays off.
   */
  previews?: boolean;
  /**
   * A row's key (`IssueKeyPresenter`): a plain click is the row's (it
   * selects it), and only with ⌘/Ctrl held does it look and act as a link,
   * opening its issue in a new tab (⇧ too: the browser).
   */
  inRow?: boolean;
  children?: ReactNode;
}

/** ⌘ or Ctrl held, as the event or a key press says. */
const modHeld = (event: { metaKey: boolean; ctrlKey: boolean }) =>
  event.metaKey || event.ctrlKey;

/**
 * A Jira key as a link, with the same menu from the mouse and the keyboard.
 * It has no `href`, so middle-click, dragging or "open in new window" can't
 * navigate; it acts only through its callbacks.
 */
export function IssueLink({
  testId,
  issueKey,
  label,
  variant = 'quiet',
  focusable = true,
  lead,
  face = 'key',
  previews = false,
  inRow = false,
  onOpen,
  onOpenInTab,
  onOpenExternal,
  onMenu,
  onPreview,
  children,
}: IssueLinkProps) {
  // A key in text (a comment's, a description's, an answer's) or a row's.
  const preview =
    previews || variant === 'inline' || face === 'text' ? onPreview : undefined;
  const openAs = (event: {
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
  }) => {
    if (!(event.metaKey || event.ctrlKey)) onOpen();
    else if (event.shiftKey) onOpenExternal();
    else onOpenInTab();
  };
  const [menuOpen, setMenuOpen] = useState(false);
  // A row's key under the pointer: whether ⌘/Ctrl makes it a link now.
  const [hovered, setHovered] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!inRow || !hovered) return;
    const follow = (event: globalThis.KeyboardEvent) =>
      setArmed(modHeld(event));
    window.addEventListener('keydown', follow);
    window.addEventListener('keyup', follow);
    return () => {
      window.removeEventListener('keydown', follow);
      window.removeEventListener('keyup', follow);
    };
  }, [inRow, hovered]);
  const openMenu = (at?: { x: number; y: number }) => {
    const shown = onMenu(at);
    if (!shown) return;
    setMenuOpen(true);
    void Promise.resolve(shown).finally(() => setMenuOpen(false));
  };
  const className = [
    styles.link,
    variant === 'inline' && styles.inline,
    face === 'text' && styles.ref,
    lead !== undefined && styles.withLead,
    menuOpen && styles.focus,
    inRow && styles.inRow,
    inRow && armed && styles.armed,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span
      {...testAttrs(testId, 'issue-link')}
      data-issue-key={issueKey}
      role="link"
      className={className}
      tabIndex={focusable ? 0 : -1}
      aria-haspopup="menu"
      aria-expanded={menuOpen || undefined}
      draggable={false}
      onMouseEnter={(event) => {
        preview?.(event.currentTarget);
        if (!inRow) return;
        setHovered(true);
        setArmed(modHeld(event));
      }}
      onMouseMove={inRow ? (event) => setArmed(modHeld(event)) : undefined}
      onMouseLeave={() => {
        preview?.(null);
        setHovered(false);
        setArmed(false);
      }}
      onMouseDown={(event) => {
        preview?.(null);
        // A row's key leaves a plain press to the row.
        const ours = event.button === 1 || !inRow || modHeld(event);
        if (event.button <= 1 && ours) event.stopPropagation();
        // No autoscroll on a middle-click.
        if (event.button === 1) event.preventDefault();
      }}
      onClick={(event: MouseEvent) => {
        if (event.button !== 0) return;
        if (inRow && !modHeld(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (inRow) {
          if (event.shiftKey) onOpenExternal();
          else onOpenInTab();
        } else openAs(event);
      }}
      onAuxClick={(event: MouseEvent) => {
        if (event.button !== 1) return;
        event.preventDefault();
        event.stopPropagation();
        onOpenInTab();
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
          openMenu(menuAnchor(event.currentTarget));
        } else if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          openAs(event);
        }
      }}
    >
      {lead}
      {children ?? label ?? issueKey}
    </span>
  );
}

interface PullRequestLinkProps {
  testId?: TestId;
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
  testId,
  label,
  href,
  onOpen,
  variant = 'quiet',
  focusable = true,
}: PullRequestLinkProps) {
  const tone = variant === 'inline' ? styles.inline : '';
  if (!href || !onOpen) {
    return (
      <span
        {...testAttrs(testId, 'pull-request-link')}
        className={`${styles.ref} ${styles.static} ${tone}`}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      {...testAttrs(testId, 'pull-request-link')}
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
