import type { ReactNode } from 'react';
import { Popover, type FloatingAnchor } from '../primitives';

/** A release's notes, floating from its page's toolbar (Notes). */
export function ReleaseNotesPopoverPresenter({
  anchor,
  onDismiss,
  children,
}: {
  anchor: FloatingAnchor;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <Popover
      testId="release-notes-popover"
      label="Release notes"
      anchor={anchor}
      onDismiss={onDismiss}
      wide
      capped
      flush
    >
      {children}
    </Popover>
  );
}
