// A header's buttons by how long they stay as it narrows (`HeaderItem`'s
// `priority`), for the side panel's headers and the tools hooks build.

/**
 * Which buttons stay longest as the header narrows (lower folds into its
 * ⋯ first): a draft's Publish and Discard, Done and Not mine, then read
 * and Snooze, then the issue's tools, and the way out (Copy link, Open in
 * tab, Open in browser) first.
 */
export const LEAVE = 0;
export const TOOL = 1;
export const TRIAGE = 2;
export const DECIDE = 3;
