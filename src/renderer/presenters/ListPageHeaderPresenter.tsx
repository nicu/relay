import type { HeaderViews } from '../view-models/issuesView';
import type { PanelToggleView } from '../view-models/panelToggle';
import type { ToolbarView } from '../view-models/toolbarCustomizer';
import { headerPanelToggle } from './PanelTogglePresenter';
import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  HeaderItem,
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
  /** The page's views, right-most (Automation's `Rules | Playbooks | Skills`). */
  views?: HeaderViews;
  /** The filter switch, after the menu; none on a page without one. */
  filter?: {
    label: string;
    options: readonly SegmentedOption<F>[];
    value: F;
    onChange: (filter: F) => void;
  };
  /** The right side's toggle, last (a split page's selected item). */
  panelToggle?: PanelToggleView;
  /**
   * Customize toolbar (Inbox's, docs/toolbars.md): the links by their id,
   * the menu as `display` and the filter as `filter`, kept in its ⋯.
   */
  toolbar?: ToolbarView;
}

/**
 * A list page's header (Inbox, Rules, Skills, Playbooks, Errors,
 * Captures): `Title 12` … `+ New …` `Link` `Menu` `All | …`, then the
 * page's views (Automation's) right-most.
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
  views,
  panelToggle,
  toolbar,
}: ListPageHeaderPresenterProps<F>) {
  return (
    <HeaderBar
      testId="list-page-header"
      controls
      hidden={toolbar?.hidden}
      onCustomize={toolbar?.onCustomize}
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
            <HeaderItem key={link.id} id={link.id}>
              <GhostButton
                testId={`list-page-header-${link.id}`}
                icon={link.icon}
                label={link.label}
                onClick={link.onClick}
              />
            </HeaderItem>
          ))}
          <HeaderItem id="display">
            <GhostButton
              testId="list-page-header-menu"
              icon="sliders"
              label={menuLabel}
              popup="menu"
              pressed={menuOpen}
              buttonRef={menuButtonRef}
              onClick={onOpenMenu}
            />
          </HeaderItem>
          {filter && (
            <HeaderItem id="filter">
              <Segmented
                testId="list-page-header-filter"
                label={filter.label}
                options={filter.options}
                value={filter.value}
                onChange={filter.onChange}
              />
            </HeaderItem>
          )}
          {views && (
            <Segmented
              testId={views.testId ?? 'list-page-header-views'}
              label="View"
              options={views.options}
              value={views.value}
              onChange={views.onChange}
            />
          )}
          {headerPanelToggle(panelToggle)}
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
