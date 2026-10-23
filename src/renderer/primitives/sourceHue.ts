import type { SourceTone } from '../../shared/activity';

/** A source tone's colour token (`--source-jira`, `--source-1`, …). */
export const sourceHue = (tone: SourceTone) =>
  `var(--source-${/^s\d$/.test(tone) ? tone.slice(1) : tone})`;
