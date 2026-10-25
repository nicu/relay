import { useLayoutEffect } from 'react';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { closeMenu, requestMenu } from '../hooks/menuHost';
import { useKeymap } from '../hooks/useKeymap';
import { useMouseNavigation } from '../hooks/useMouseNavigation';
import { useOnlineSignal } from '../hooks/useOnlineSignal';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTheme } from '../hooks/useTheme';
import { HeaderMenuContext } from '../primitives';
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
 * and mouse back / forward, scrollbars shown as on macOS,
 * then the window's screen.
 */
export function AppContainer() {
  const { platform, kind } = usePlatform();
  useTheme();
  useKeymap(platform);
  useMouseNavigation();
  useOnlineSignal();

  // tokens.css scales text and rows from these attributes (docs/settings.md).
  // Can be undefined while the window's first store read is refused.
  const { density, fontSize, accent, seed, surfaces, clay } =
    useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.density = density;
    root.dataset.fontSize = String(fontSize);
    root.dataset.accent = accent;
    // The Dynamic themes derive every colour from it.
    root.style.setProperty('--seed', seed);
    root.dataset.surfaces = surfaces;
    root.dataset.clay = clay ? 'on' : 'off';
    // base.css styles scrollbars per platform, and the spotlight's window
    // see-through.
    root.dataset.platform = platform;
    root.dataset.window = kind;
  }, [density, fontSize, accent, seed, surfaces, clay, platform, kind]);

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
      <WindowFrameContainer />
      <CommandPaletteContainer />
      <MenuHostContainer />
    </HeaderMenuContext.Provider>
  );
}
