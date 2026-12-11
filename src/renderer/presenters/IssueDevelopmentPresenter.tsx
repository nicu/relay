import type { ReactNode } from 'react';
import { RailHint, RailSection, type RailAction } from '../primitives';

/**
 * Development: branches, pull requests, commits and checks from Jira, as a
 * (virtual) list of `DevRowPresenter`s, and how they were found. Drawn only
 * once Jira reports some: nothing while it's read, nor when there's none.
 */
export function IssueDevelopmentPresenter({
  list,
  state,
  hint,
  onOpenAll,
}: {
  list: ReactNode;
  /** `none`: nothing from Jira (yet): not drawn. */
  state: 'ready' | 'none';
  hint: string;
  onOpenAll?: () => void;
}) {
  if (state !== 'ready') return null;
  const actions: RailAction[] = onOpenAll
    ? [{ label: 'Open in browser', icon: 'external', onClick: onOpenAll }]
    : [];
  return (
    <RailSection
      testId="issue-development"
      title="Development"
      actions={actions}
    >
      {list}
      <RailHint testId="issue-development-hint">{hint}</RailHint>
    </RailSection>
  );
}
