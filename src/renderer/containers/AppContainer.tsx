import { useLayoutEffect, useMemo } from 'react';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { usePeople } from '../data/usePeople';
import { captureMenu, closeMenu, requestMenu } from '../hooks/menuHost';
import { useKeymap } from '../hooks/useKeymap';
import { useMouseNavigation } from '../hooks/useMouseNavigation';
import { useOnlineSignal } from '../hooks/useOnlineSignal';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../hooks/useTheme';
import {
  HeaderMenuContext,
  MentionNamesContext,
  type HeaderMenuEntry,
} from '../primitives';
import { CommandPaletteContainer } from './CommandPaletteContainer';
import { IssuePreviewContainer } from './IssuePreviewContainer';
import { MenuHostContainer } from './MenuHostContainer';
import { SetupContainer } from './SetupContainer';
import { TooltipContainer } from './TooltipContainer';
import { WindowFrameContainer } from './WindowFrameContainer';

// A header's ⋯ opens its folded actions in the window's menu host; a
// folded button's own menu is a submenu of it (`captureMenu`).
const headerMenu = {
  open: (entries: Parameters<typeof requestMenu>[0], at: Element) =>
    requestMenu(entries, { element: at }),
  close: closeMenu,
  capture: (press: () => void) =>
    captureMenu(press) as HeaderMenuEntry[] | null,
};

/**
 * Root of every window: theme (its colours too) and font size, keyboard shortcuts
 * and mouse back / forward, scrollbars shown as on macOS, the names an
 * `@Name` in text may end at (`MentionNamesContext`), the tooltips,
 * then the window's screen.
 */
export function AppContainer() {
  const { platform, kind } = usePlatform();
  useTheme();
  useKeymap(platform);
  useMouseNavigation();
  useOnlineSignal();
  // Where an `@Name` in text ends: at the name of someone Relay knows.
  const people = usePeople().data;
  const mentionNames = useMemo(
    () => (people ?? []).map((person) => person.name),
    [people],
  );

  // tokens.css scales text and rows from these attributes (docs/settings.md);
  // the theme's colours are useTheme's.
  // Can be undefined while the window's first store read is refused.
  const { fontSize } = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.fontSize = String(fontSize);
    // base.css styles scrollbars per platform.
    root.dataset.platform = platform;
    root.dataset.window = kind;
  }, [fontSize, platform, kind]);

  if (kind === 'setup')
    return (
      <>
        <SetupContainer />
        <MenuHostContainer />
        <TooltipContainer />
      </>
    );
  return (
    <HeaderMenuContext.Provider value={headerMenu}>
      <MentionNamesContext.Provider value={mentionNames}>
        <WindowFrameContainer />
        <CommandPaletteContainer />
        <MenuHostContainer />
        <IssuePreviewContainer />
        <TooltipContainer />
      </MentionNamesContext.Provider>
    </HeaderMenuContext.Provider>
  );
}
