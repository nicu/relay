// What may touch the user's data (docs/security.md › Access): one table for
// everything outside Relay's own windows that acts on it — Relay's
// Assistant, each MCP client and each plugin. Each has one level, Off /
// Read / Read & write (Settings › Access); what a level allows is decided
// here, by the effect of each query, mutation, command and MCP tool, and
// MCP, the Assistant and plugins all check against it.

/** One row of Settings › Access: what it may do. */
export type AccessLevel = 'off' | 'read' | 'read-write';

export const ACCESS_LEVELS: readonly AccessLevel[] = [
  'off',
  'read',
  'read-write',
];

/**
 * What a call does, which decides the level it needs and whether it waits
 * for the user's OK while "Ask before changes" is on:
 * - `read`: reads only.
 * - `draft`: makes something that stays in Relay until the user keeps it —
 *   issue and timesheet drafts, a proposed change set or rule. It waits in
 *   Relay already, so it never asks.
 * - `local`: changes Relay's own state, never Jira: Inbox marks, tabs,
 *   timers, decision records. Runs at once (undo-free, as every outside
 *   write).
 * - `setup`: changes what decides later or keeps the user's records: rules,
 *   skills, chats. Asks first.
 * - `jira`: changes Jira through the outbox. Asks first.
 * - `external`: acts outside Relay, for real (a web page's own tool). Asks
 *   first.
 * - `browser`: acts in a tab of the user's browser (opens a page, clicks,
 *   types, records): asks once per site (`browserSites`), then a site the
 *   user let it act on runs at once.
 */
export type Effect =
  | 'read'
  | 'draft'
  | 'local'
  | 'setup'
  | 'jira'
  | 'external'
  | 'browser';

/** The level each effect needs. */
export const EFFECT_LEVEL: Record<Effect, Exclude<AccessLevel, 'off'>> = {
  read: 'read',
  draft: 'read',
  local: 'read-write',
  setup: 'read-write',
  jira: 'read-write',
  external: 'read-write',
  browser: 'read-write',
};

/** Whether an effect waits for the user's OK while "Ask before changes" is on. */
export const EFFECT_ASKS: Record<Effect, boolean> = {
  read: false,
  draft: false,
  local: false,
  setup: true,
  jira: true,
  external: true,
  // Once per site: `writeOrAsk` lets a site the user allowed through.
  browser: true,
};

const rank = (level: AccessLevel) => ACCESS_LEVELS.indexOf(level);

/** Whether `level` allows a call with this effect. */
export const allows = (level: AccessLevel, effect: Effect) =>
  level !== 'off' && rank(level) >= rank(EFFECT_LEVEL[effect]);

/** The lower of two levels: a client never gets more than either allows. */
export const lowerLevel = (a: AccessLevel, b: AccessLevel): AccessLevel =>
  rank(a) <= rank(b) ? a : b;

/**
 * Every AI assistant's one level, from the levels each had before they
 * shared one: the lowest, so none gets more. A client turned off stays off
 * on its own and doesn't lower the rest.
 */
export const sharedAssistantLevel = (
  assistant: AccessLevel,
  clients: readonly AccessLevel[],
): AccessLevel =>
  clients
    .filter((level) => level !== 'off')
    .reduce((lowest, level) => lowerLevel(lowest, level), assistant);

/** Whether `after` gives more than `before`. */
export const widens = (before: AccessLevel, after: AccessLevel) =>
  rank(after) > rank(before);

/** A stored level, else `fallback`. */
export const accessLevelOf = (
  value: unknown,
  fallback: AccessLevel,
): AccessLevel =>
  ACCESS_LEVELS.includes(value as AccessLevel)
    ? (value as AccessLevel)
    : fallback;

// ── Left out: why one caller doesn't reach what another does ──────────────

/**
 * Read & write reaches the same set for every caller outside Relay's
 * windows: an MCP client, the Assistant, a plugin. What one of them is
 * left out of says why, here, in the table, never in a list beside it.
 */
export const LEFT_OUT_REASONS = {
  window:
    'Only means something in a window: what the user sees, drags or picks there.',
  review:
    'The user’s own decision in the review: approving, applying or dismissing what was asked.',
  files: 'Moves a file’s bytes, which don’t cross the bridge.',
  command:
    'Reached through its command (`inbox.done`, `inbox.snooze`, `inbox.wake`), which decides what the write alone doesn’t.',
  library:
    'Arranging the user’s rules, skills or playbooks on their page beyond what MCP’s tools do to them (saving and deleting; for rules also reordering, importing and turning on or off).',
  records:
    'The app’s own records of its windows: a chat’s messages, captures, errors.',
  proposes:
    'The Assistant proposes rules as a card the user saves (`propose_rule`).',
  browser:
    'Acts in the user’s signed-in browser: only for an AI assistant the user watches, never a plugin’s code.',
} as const;

export type LeftOut = keyof typeof LEFT_OUT_REASONS;

/** A mutation no caller outside Relay's windows runs directly: what it does, and why. */
export interface WindowOnly {
  effect: Effect;
  leftOut: LeftOut;
}

export const windowOnly = (effect: Effect, leftOut: LeftOut): WindowOnly => ({
  effect,
  leftOut,
});

/**
 * Whether a caller at `caller` may run a command of a plugin granted
 * `plugin` (its commands, each a tool): never one that may do more than it.
 */
export const mayRunPlugin = (caller: AccessLevel, plugin: AccessLevel) =>
  plugin !== 'off' && caller !== 'off' && !widens(caller, plugin);
