import type { ReactNode } from 'react';
import { Icon, RailHint, RailItem, RailSection } from '../primitives';

/** A capture as a rail row: its title, then where from, who and when. */
export interface CaptureRowView {
  id: string;
  label: string;
  meta: string;
}

/**
 * An issue's Captures (docs/plans/capture.md), in its rail: the fragments
 * of emails and chats linked to it, newest first, as a (virtual) list of
 * `CaptureRowPresenter`s.
 */
export function IssueCapturesPresenter({
  count,
  list,
}: {
  count: number;
  list: ReactNode;
}) {
  return (
    <RailSection testId="issue-captures" title="Captures" count={count}>
      {list}
      <RailHint testId="issue-captures-hint">
        Emails and chats you captured and linked here. Each opens in Inbox.
      </RailHint>
    </RailSection>
  );
}

/** One capture in the rail. */
export function CaptureRowPresenter({
  row,
  focused,
}: {
  row: CaptureRowView;
  focused?: boolean;
}) {
  return (
    <RailItem
      testId={{ id: 'capture-row', 'data-capture-id': row.id }}
      lead={<Icon name="capture" size="header" />}
      label={row.label}
      meta={row.meta}
      interactive
      focused={focused}
    />
  );
}
