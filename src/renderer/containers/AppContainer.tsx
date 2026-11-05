import { useLayoutEffect, useMemo } from 'react';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { usePeople } from '../data/usePeople';
import { closeMenu, requestMenu } from '../hooks/menuHost';
import { useKeymap } from '../hooks/useKeymap';
import { useMouseNavigation } from '../hooks/useMouseNavigation';
import { useOnlineSignal } from '../hooks/useOnlineSignal';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../hooks/useTheme';
import { HeaderMenuContext, MentionNamesContext } from '../primitives';
import { CommandPaletteContainer } from './CommandPaletteContainer';
import { MenuHostContainer } from './MenuHostContainer';
import { SpotlightContainer } from './SpotlightContainer';
import { SetupContainer } from './SetupContainer';
import { WindowFrameContainer } from './WindowFrameContainer';

// A header's ⋯ opens its folded actions in the window's menu host.
const headerMenu = {
  open: (entries: Parameters<typeof requestMenu>[0], at: Element) =>
    requestMenu(entries, { element: at }),
  close: closeMenu,
};

/**
 * Root of every window: theme, density and font size, keyboard shortcuts
 * and mouse back / forward, scrollbars shown as on macOS, the names an
 * `@Name` in text may end at (`MentionNamesContext`),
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

  // tokens.css scales text and rows from these attributes (docs/settings.md).
  // Can be undefined while the window's first store read is refused.
  const { density, fontSize, seed, surfaces, clay } =
    useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.density = density;
    root.dataset.fontSize = String(fontSize);
    // The theme derives every colour from it (tokens.css).
    root.style.setProperty('--seed', seed);
    root.dataset.surfaces = surfaces;
    root.dataset.clay = clay ? 'on' : 'off';
    // base.css styles scrollbars per platform, and the spotlight's window
    // see-through.
    root.dataset.platform = platform;
    root.dataset.window = kind;
  }, [density, fontSize, seed, surfaces, clay, platform, kind]);

  if (kind === 'spotlight') return <SpotlightContainer />;
  if (kind === 'setup')
    return (
      <>
        <SetupContainer />
        <MenuHostContainer />
      </>
    );
  return (
    <HeaderMenuContext.Provider value={headerMenu}>
      <MentionNamesContext.Provider value={mentionNames}>
        <WindowFrameContainer />
        <CommandPaletteContainer />
        <MenuHostContainer />
      </MentionNamesContext.Provider>
    </HeaderMenuContext.Provider>
  );
}
