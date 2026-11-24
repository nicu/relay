import type { ReactNode } from 'react';
import { Loader, RailHint, RailSection, type RailAction } from '../primitives';

/**
 * Development: branches, pull requests, commits and checks from Jira, as a
 * (virtual) list of `DevRowPresenter`s, and how they were found.
 */
export function IssueDevelopmentPresenter({
  list,
  state,
  hint,
  onOpenAll,
}: {
  list: ReactNode;
  /**
   * `none`: Jira reports nothing; `blank` / `loader`: not fetched yet (the
   * loader's phase: nothing, then the loader).
   */
  state: 'ready' | 'blank' | 'loader' | 'none';
  hint: string;
  onOpenAll?: () => void;
}) {
  const actions: RailAction[] = onOpenAll
    ? [{ label: 'Open in browser', icon: 'external', onClick: onOpenAll }]
    : [];
  return (
    <RailSection
      testId="issue-development"
      title="Development"
      actions={actions}
    >
      {state === 'loader' && (
        <RailHint>
          <Loader
            testId="issue-development-loader"
            size="inline"
            label="Loading development…"
          />
        </RailHint>
      )}
      {state === 'none' && (
        <RailHint testId="issue-development-hint">{hint}</RailHint>
      )}
      {state === 'ready' && list}
      {state === 'ready' && (
        <RailHint testId="issue-development-hint">{hint}</RailHint>
      )}
    </RailSection>
  );
}
