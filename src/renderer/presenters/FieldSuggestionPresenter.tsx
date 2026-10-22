import type { ReactNode } from 'react';
import { Button, SuggestionBlock, type IssueLinkActions } from '../primitives';
import { RichTextPresenter } from './RichTextPresenter';

/**
 * The Assistant's text for a field, waiting in its section: `✦ Suggested by
 * Assistant · based on … · 26m`, the text, then Accept (writes to Jira),
 * Edit first (the inline editor in its place) and Discard.
 */
export function FieldSuggestionPresenter({
  meta,
  text,
  linkFor,
  onOpenUrl,
  editor,
  acceptShortcut,
  onAccept,
  onEditFirst,
  onDiscard,
}: {
  /** "based on 6 files · storefront · 26m", or just its age. */
  meta: string;
  /** Markdown. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** Being edited first: the editor with its own Cancel and Save. */
  editor?: ReactNode;
  acceptShortcut?: string;
  onAccept: () => void;
  onEditFirst: () => void;
  onDiscard: () => void;
}) {
  return (
    <SuggestionBlock
      title="Suggested by Assistant"
      meta={meta}
      note="Writes to Jira on accept"
      actions={
        !editor && (
          <>
            <Button
              variant="primary"
              size="xs"
              shortcut={acceptShortcut}
              onClick={onAccept}
            >
              Accept
            </Button>
            <Button size="xs" onClick={onEditFirst}>
              Edit first
            </Button>
            <Button size="xs" variant="flat" onClick={onDiscard}>
              Discard
            </Button>
          </>
        )
      }
    >
      {editor ?? (
        <RichTextPresenter
          text={text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          revealLinkTargets
        />
      )}
    </SuggestionBlock>
  );
}
