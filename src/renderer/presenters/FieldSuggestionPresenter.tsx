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
      testId="field-suggestion"
      title="Suggested by Assistant"
      meta={meta}
      note="Writes to Jira on accept"
      actions={
        !editor && (
          <>
            <Button
              testId="field-suggestion-accept"
              variant="primary"
              size="xs"
              shortcut={acceptShortcut}
              onClick={onAccept}
            >
              Accept
            </Button>
            <Button
              testId="field-suggestion-edit-first"
              size="xs"
              onClick={onEditFirst}
            >
              Edit first
            </Button>
            <Button
              testId="field-suggestion-discard"
              size="xs"
              variant="flat"
              onClick={onDiscard}
            >
              Discard
            </Button>
          </>
        )
      }
    >
      {editor ?? (
        <RichTextPresenter
          testId="field-suggestion-body"
          text={text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          revealLinkTargets
        />
      )}
    </SuggestionBlock>
  );
}
