import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

export type IssuesViewMode = 'list' | 'board';

const MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
];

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
  moreOpen: boolean;
  moreButtonRef?: Ref<HTMLButtonElement>;
  onOpenMore: () => void;
  /** A quiet line before the actions ("Fetching details 40 / 120"). */
  status?: string;
}

/**
 * `Title  count` on the left; status, Display, ⋯ and the list/board switch on
 * the right (Display and the switch only when the view has them).
 */
export function IssuesViewHeaderPresenter({
  title,
  count,
  mode,
  onModeChange,
  displayOpen,
  displayButtonRef,
  onToggleDisplay,
  moreOpen,
  moreButtonRef,
  onOpenMore,
  status,
}: IssuesViewHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          {status && <Text variant="meta">{status}</Text>}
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
            <Segmented
              options={MODES}
              value={mode}
              label="Layout"
              onChange={onModeChange}
            />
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
