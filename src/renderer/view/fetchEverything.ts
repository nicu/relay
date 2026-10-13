// Fetch Everything's progress as the views word it: My work's ⋯ menu and
// status line, and the title bar's sync status.

import type { StoreMap } from '../../shared/stores';

const PHASES = {
  details: 'Issues',
  links: 'Links',
  images: 'Images',
  avatars: 'Avatars',
} as const;

/** "Images 12 / 85": the phase it's in, and how far along. */
export function fetchProgress(state: StoreMap['issues.fetchEverything']) {
  return `${PHASES[state.phase]} ${state.done} / ${state.total}`;
}
