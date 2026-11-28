// What each caller outside Relay's windows reaches (docs/security.md ›
// Access): the tables derived from the operations' own definitions (a
// query's and a mutation's `access`, a command's `effect`), what a call
// does (`callEffect`, from which an MCP tool's effect is derived where it
// is defined, `tool({ calls })`), and the checks plugins make against them. The vocabulary (levels, effects, reasons) is
// `access.ts`'s.

import { COMMANDS, type CommandId } from './commands';
import { MUTATION_DEFINITIONS, type MutationName } from './data/mutations';
import { QUERY_DEFINITIONS, type QueryName } from './data/queries';
import {
  allows,
  type AccessLevel,
  type Effect,
  type LeftOut,
  type WindowOnly,
} from './access';

// ── Queries and mutations: what a plugin may call directly ────────────────

/**
 * Queries a caller outside Relay's windows may run directly (a plugin's
 * `relay.query`), with `read` or more: whatever an MCP tool reads, the
 * same. One left out says why (`LEFT_OUT_REASONS`), in its definition.
 */
export const QUERY_ACCESS = Object.fromEntries(
  Object.entries(QUERY_DEFINITIONS).map(([name, definition]) => [
    name,
    definition.access,
  ]),
) as { [Q in QueryName]: 'read' | LeftOut };

/**
 * Every mutation's effect. A caller outside Relay's windows (a plugin's
 * `relay.mutate`) may run one directly by that effect, as an MCP tool that
 * calls it does (its `calls`); one left out says why. Every name is
 * decided in its definition (`access`) before it type-checks.
 */
export const MUTATION_ACCESS = Object.fromEntries(
  Object.entries(MUTATION_DEFINITIONS).map(([name, definition]) => [
    name,
    definition.access,
  ]),
) as { [M in MutationName]: Effect | WindowOnly };

/** What a mutation does, whoever may run it. */
export const mutationEffect = (name: MutationName): Effect => {
  const access = MUTATION_ACCESS[name];
  return typeof access === 'string' ? access : access.effect;
};

/** Whether a mutation changes Jira: it applies locally and goes through the outbox. */
export const isJiraMutation = (name: MutationName) =>
  mutationEffect(name) === 'jira';

// ── Commands: what a plugin may run (`relay.run`) ─────────────────────────

/**
 * Main-host commands with an effect: those a caller outside Relay's windows
 * may run by id (a plugin's `relay.run`), and those MCP's tools run
 * (their `calls`). A command not named is refused: window commands (they
 * move a window, not data), settings, access, approvals, other plugins.
 */
export const COMMAND_EFFECTS: Partial<Record<CommandId, Effect>> =
  Object.fromEntries(
    Object.entries(COMMANDS).flatMap(([id, spec]) =>
      spec.effect ? [[id, spec.effect]] : [],
    ),
  );

/** Commands with an effect that a plugin still doesn't run, and why. */
export const COMMAND_LEFT_OUT: Partial<Record<CommandId, LeftOut>> =
  Object.fromEntries(
    Object.entries(COMMANDS).flatMap(([id, spec]) =>
      spec.leftOut ? [[id, spec.leftOut]] : [],
    ),
  );

/** Commands that also need "Allow Jira searches": they reach Jira itself. */
export const JIRA_SEARCH_COMMANDS: ReadonlySet<CommandId> = new Set(
  (Object.keys(COMMANDS) as CommandId[]).filter(
    (id) => COMMANDS[id].jiraSearch,
  ),
);

// ── Calls: what a mutation or command an MCP tool runs does ──────────────

/** What a main command does; throws for one without an effect. */
export function commandEffect(id: CommandId): Effect {
  const effect = COMMAND_EFFECTS[id];
  if (!effect) throw new Error(`No effect decided for the command ${id}.`);
  return effect;
}

/** What a call does: its mutation's effect, else its command's. */
export const callEffect = (name: MutationName | CommandId): Effect =>
  name.includes('.')
    ? commandEffect(name as CommandId)
    : mutationEffect(name as MutationName);

// ── Checks ─────────────────────────────────────────────────────────────────

export const mayQuery = (level: AccessLevel, name: QueryName) =>
  QUERY_ACCESS[name] === 'read' && allows(level, 'read');

export function mayMutate(level: AccessLevel, name: MutationName) {
  const access = MUTATION_ACCESS[name];
  return typeof access === 'string' && allows(level, access);
}

export function mayRunCommand(
  level: AccessLevel,
  id: CommandId,
  allowJiraSearch = false,
) {
  if (JIRA_SEARCH_COMMANDS.has(id))
    return allowJiraSearch && allows(level, 'read');
  const effect = COMMAND_EFFECTS[id];
  return effect !== undefined && !COMMAND_LEFT_OUT[id] && allows(level, effect);
}
