import type { ComponentProps, Ref } from 'react';
import { GhostButton, HeaderBar, Text } from '../primitives';
import { SortDirectionPresenter } from './SortDirectionPresenter';
import {
  ViewModeSwitchPresenter,
  type IssuesViewMode,
} from './ViewModeSwitchPresenter';

interface IssuesViewHeaderPresenterProps {
  title: string;
  count?: number;
  /** The list/board switch; none on list-only views. */
  mode?: IssuesViewMode;
  onModeChange?: (mode: IssuesViewMode) => void;
  /** The Display button; none on views without display options. */
  displayOpen?: boolean;
  displayButtonRef?: Ref<HTMLButtonElement>;
  onToggleDisplay?: () => void;
  /** The sort direction, beside Display. */
  sort?: ComponentProps<typeof SortDirectionPresenter>;
  /** New issue (⌘N), first among the actions; none where there's no project to create in. */
  onNewIssue?: () => void;
  newIssueShortcut?: string;
  moreOpen: boolean;
  moreButtonRef?: Ref<HTMLButtonElement>;
  onOpenMore: () => void;
  /** A quiet line before the actions ("Fetching details 40 / 120"). */
  status?: string;
}

/**
 * `Title  count` on the left; status, Display, sort direction, ⋯ and the
 * list/board switch on the right (Display, sort and the switch only when the
 * view has them).
 */
export function IssuesViewHeaderPresenter({
  title,
  count,
  mode,
  onModeChange,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
  sort,
  moreOpen,
  moreButtonRef,
  onOpenMore,
  status,
  onNewIssue,
  newIssueShortcut,
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {status && <Text variant="meta">{status}</Text>}
          {onNewIssue && (
            <GhostButton
              icon="plus"
              label="New issue"
              shortcut={newIssueShortcut}
              onClick={onNewIssue}
            />
          )}
          {onToggleDisplay && (
            <GhostButton
              icon="sliders"
              label="Display"
              popup="dialog"
              pressed={!!displayOpen}
              buttonRef={displayButtonRef}
              onClick={onToggleDisplay}
            />
          )}
          {sort && <SortDirectionPresenter {...sort} />}
          <GhostButton
            icon="more"
            label="More issue actions"
            iconOnly
            popup="menu"
            pressed={moreOpen}
            buttonRef={moreButtonRef}
            onClick={onOpenMore}
          />
          {mode && onModeChange && (
            <ViewModeSwitchPresenter mode={mode} onChange={onModeChange} />
          )}
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        {title}
      </Text>
      {count !== undefined && <Text variant="count">{count}</Text>}
    </HeaderBar>
  );
}
