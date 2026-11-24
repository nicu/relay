import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type IconName,
  type SegmentedOption,
} from '../primitives';

/** A button that goes elsewhere, before the page's menu (Inbox's Rules). */
export interface ListPageHeaderLink {
  /** Its test id's end: `list-page-header-rules`. */
  id: string;
  icon: IconName;
  label: string;
  onClick: () => void;
}

interface ListPageHeaderPresenterProps<F extends string> {
  /** "Rules", "Skills". */
  title: string;
  count: number;
  /** "New rule", "New skill"; none: the page makes nothing (Errors). */
  newLabel?: string;
  newShortcut?: string;
  onNew?: () => void;
  /** Before the menu: where else to go (Inbox's Rules). */
  links?: readonly ListPageHeaderLink[];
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
 * A list page's header (Inbox, Rules, Skills, Playbooks, Errors,
 * Captures): `Title 12` … `+ New …` `Link` `Menu` `All | …`, the switch
 * last.
 */
export function ListPageHeaderPresenter<F extends string>({
  title,
  count,
  newLabel,
  newShortcut,
  onNew,
  links = [],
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
          {links.map((link) => (
            <GhostButton
              key={link.id}
              testId={`list-page-header-${link.id}`}
              icon={link.icon}
              label={link.label}
              onClick={link.onClick}
            />
          ))}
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
