import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  currentRowId,
  currentSectionId,
  sectionOfRow,
  type SettingsSectionId,
} from '../../shared/settings';

/** What `settings.open` asked for; a new object each time it runs. */
export interface SettingsRequest {
  section?: SettingsSectionId;
  row?: string;
}

/** Matches the `--settings-flash` animation. */
const FLASH_MS = 1600;

// Reopening without a target returns to the section last shown.
let lastSection: SettingsSectionId = 'general';

/**
 * Where the Settings modal is: its section, its search, and the row a
 * request flashes. Each `settings.open` (also while open) moves to its
 * section and row; a new page starts at the top, unless a row is being shown.
 */
export function useSettingsNavigation(
  request: SettingsRequest,
  contentRef: RefObject<HTMLElement | null>,
) {
  const [section, setSection] = useState<SettingsSectionId>(lastSection);
  const [query, setQuery] = useState('');
  const [flash, setFlash] = useState<string>();
  const flashing = useRef(flash);
  flashing.current = flash;
  const [seen, setSeen] = useState<SettingsRequest>();

  if (request !== seen) {
    setSeen(request);
    // A section or row that moved (a link saved before) opens where it went.
    setSection(
      currentSectionId(request.section) ??
        sectionOfRow(request.row) ??
        lastSection,
    );
    setQuery('');
    setFlash(request.row && currentRowId(request.row));
  }

  useEffect(() => {
    lastSection = section;
  }, [section]);

  useEffect(() => {
    if (flashing.current) return;
    contentRef.current?.scrollTo({ top: 0 });
  }, [section, query, contentRef]);

  // Scroll the requested row into view and pulse it once.
  useEffect(() => {
    if (!flash) return;
    contentRef.current
      ?.querySelector(`[data-setting-row="${CSS.escape(flash)}"]`)
      ?.scrollIntoView({ block: 'center' });
    const timer = setTimeout(() => setFlash(undefined), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash, request, contentRef]);

  const showSection = (id: string) => {
    setSection(currentSectionId(id) ?? 'general');
    setQuery('');
  };

  return { section, query, setQuery, flash, showSection };
}
