import type { ReactNode } from 'react';
import { Button, SuggestionBlock, type IssueLinkActions } from '../primitives';
import { ProsePresenter } from './ProsePresenter';
import type { ProseBlock } from '../view-models/prose';

/**
 * The Assistant's text for a field, waiting in its section: `✦ Suggested by
 * Assistant · based on … · 26m`, the text, then Accept (writes to Jira),
 * Edit first (the inline editor in its place) and Discard.
 */
export function FieldSuggestionPresenter({
  meta,
  blocks,
  linkFor,
  onOpenUrl,
  editor,
  acceptShortcut,
  onAccept,
  onEditFirst,
  onDiscard,
}: {
  /** "based on 6 files · northwind · 26m", or just its age. */
  meta: string;
  /** Markdown. */
  /** The suggested text as drawn (`markdownBlocks`, every link's host shown). */
  blocks: ProseBlock[];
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
        <ProsePresenter
          testId="field-suggestion-body"
          blocks={blocks}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
        />
      )}
    </SuggestionBlock>
  );
}
