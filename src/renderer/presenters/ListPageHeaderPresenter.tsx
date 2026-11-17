import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

interface ListPageHeaderPresenterProps<F extends string> {
  /** "Rules", "Skills". */
  title: string;
  count: number;
  /** "New rule", "New skill"; none: the page makes nothing (Errors). */
  newLabel?: string;
  newShortcut?: string;
  onNew?: () => void;
  /** The page's menu (what acts on all of them): "Rules", "Skills". */
  menuLabel: string;
  menuOpen: boolean;
  menuButtonRef: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
  /** The filter switch, always last; none on a page without one (Knowledge). */
  filter?: {
    label: string;
    options: readonly SegmentedOption<F>[];
    value: F;
    onChange: (filter: F) => void;
  };
}

/**
 * A page of things shown in the right panel (the Rules page's rules,
 * Skills, Errors): `Title 12` … `+ New …` `Menu` `All | …`.
 */
export function ListPageHeaderPresenter<F extends string>({
  title,
  count,
  newLabel,
  newShortcut,
  onNew,
  menuLabel,
  menuOpen,
  menuButtonRef,
  onOpenMenu,
  filter,
}: ListPageHeaderPresenterProps<F>) {
  return (
    <HeaderBar
      testId="list-page-header"
      controls
      actions={
        <>
          {newLabel && onNew && (
            <GhostButton
              testId="list-page-header-new"
              icon="plus"
              label={newLabel}
              shortcut={newShortcut}
              onClick={onNew}
            />
          )}
          <GhostButton
            testId="list-page-header-menu"
            icon="sliders"
            label={menuLabel}
            popup="menu"
            pressed={menuOpen}
            buttonRef={menuButtonRef}
            onClick={onOpenMenu}
          />
          {filter && (
            <Segmented
              testId="list-page-header-filter"
              label={filter.label}
              options={filter.options}
              value={filter.value}
              onChange={filter.onChange}
            />
          )}
        </>
      }
    >
      <Text testId="list-page-header-heading" variant="viewTitle" as="h1">
        {title}
      </Text>
      <Text testId="list-page-header-count" variant="count">
        {count}
      </Text>
    </HeaderBar>
  );
}
