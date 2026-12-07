// Fetch Everything's progress as the views word it: My work's ⋯ menu and
// status line, and the sidebar's sync status and its list.

import { FETCH_PHASES, type StoreMap } from '../../shared/stores';
import type { IconName } from '../primitives';

const PHASES = {
  epics: 'Epics',
  details: 'Issues',
  links: 'Links',
  images: 'Images',
  avatars: 'Avatars',
  older: 'Older issues',
} as const;

/** "Images 12 of 85": the phase it's in, and how far along. */
export function fetchProgress(state: StoreMap['issues.fetchEverything']) {
  return `${PHASES[state.phase]} ${state.done} of ${state.total}`;
}

/** One phase in the title bar's list: done, under way or still to come. */
export interface FetchStepView {
  label: string;
  state: 'done' | 'running' | 'waiting';
  /** "24 of 70" under way, "70" done, empty to come. */
  count: string;
}

/**
 * The title bar's list while Fetch Everything runs: a row per phase it does
 * (all, or the one ⌘K asked for), in order, each with how far it got.
 */
export function fetchHeading(state: StoreMap['issues.fetchEverything']): {
  icon: IconName;
  title: string;
  sentence: string;
  steps: FetchStepView[];
} {
  const order = state.phases ?? FETCH_PHASES;
  const at = order.indexOf(state.phase);
  return {
    icon: 'syncing',
    title: state.refill
      ? 'Reading Jira again'
      : state.phases
        ? `Fetching ${state.phases.map((phase) => PHASES[phase].toLowerCase()).join(', ')}`
        : 'Fetching everything',
    sentence: state.refill
      ? 'This version keeps its copy of Jira differently, so it reads it again. Your rules, drafts and changes waiting for Jira are as they were.'
      : 'Everything the rules look at, kept for offline.',
    steps: order.map((phase, index) => {
      const count =
        index < at
          ? String(state.finished?.[phase] ?? '')
          : index === at
            ? `${state.done} of ${state.total}`
            : '';
      // What it couldn't read, beside the count: "184 · 3 failed".
      const failed = state.failed?.[phase];
      return {
        label: PHASES[phase],
        state: index < at ? 'done' : index === at ? 'running' : 'waiting',
        count: failed ? `${count} · ${failed} failed` : count,
      };
    }),
  };
}
