import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SettingsSectionId } from '../../shared/settings';
import type { SettingsFlash } from './useSettingsPage';

/** Matches the `--settings-flash` animation. */
export const FLASH_MS = 1600;

/**
 * Where the settings page scrolls: a new section starts at the top, unless
 * `settings.open` or a search result asked for a row (scrolled into view
 * and pulsed once) or a group (scrolled to its title). Returns the row
 * pulsing now.
 */
export function useSettingsNavigation(
  section: SettingsSectionId,
  flash: SettingsFlash | undefined,
  contentRef: RefObject<HTMLElement | null>,
) {
  const [pulsing, setPulsing] = useState<string>();
  const [seen, setSeen] = useState<SettingsFlash>();
  const asked = useRef(flash);
  asked.current = flash;

  if (flash && flash !== seen) {
    setSeen(flash);
    setPulsing(flash.row);
  }

  useEffect(() => {
    if (asked.current) return;
    contentRef.current?.scrollTo({ top: 0 });
  }, [section, contentRef]);

  // Scroll what was asked for into view (after the page is drawn).
  useEffect(() => {
    if (!flash) return;
    const target = flash.row
      ? `[data-setting-row="${CSS.escape(flash.row)}"]`
      : flash.group && `[data-group-key="${CSS.escape(flash.group)}"]`;
    const node = target && contentRef.current?.querySelector(target);
    if (node) node.scrollIntoView({ block: flash.row ? 'center' : 'start' });
    else if (!target) contentRef.current?.scrollTo({ top: 0 });
  }, [flash, section, contentRef]);

  // A row pulses once.
  useEffect(() => {
    if (!pulsing) return;
    const timer = setTimeout(() => setPulsing(undefined), FLASH_MS);
    return () => clearTimeout(timer);
  }, [pulsing, flash]);

  return pulsing;
}
