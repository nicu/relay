// Operations, each defined once (docs/plans/foundations.md › Phase 2): a
// command, a query or a mutation is one object in its feature's folder
// (`src/shared/features/<feature>/operations.ts`) holding what it takes as
// a schema and everything else known about it. The registries
// (`commands.ts`, `data/queries.ts`, `data/mutations.ts`) only collect them,
// their types inferred from the schemas; every door from outside typed code
// (a window's IPC, a plugin, a stored MCP request, a palette row) parses
// what it's given with the operation's schema before the handler sees it
// (`paramsOfCommand`, `paramsOfQuery`, `paramsOfMutation`).
//
// A schema is as loose as the handler's own normalising was: what it used to
// ignore (an unknown `from`), it still ignores (`.catch(undefined)`), so a
// call that worked still works. Schemas don't transform: what a caller
// passes is what the handler gets, so one type serves both.
//
// Operations not yet moved stay in the registries' hand-written tables
// until their feature moves.

import { z } from 'zod';
import type { Topic } from './data/topics';
import type { Source } from './data/tables';
import type { Effect, LeftOut, WindowOnly } from './access';

/**
 * A result's type, not checked at run time: the handler's own code makes it
 * (a schema of a result would check what typed code already promised).
 */
export const typed = <T>() => z.custom<T>(() => true);

/** An operation that takes nothing: run by its id alone. */
export const noInput = z.undefined();

/**
 * Where a command's handler runs.
 * - `main`: once, in the main process (app-wide effects, Jira, windows).
 * - `window`: in one window's renderer (UI state of that window). When run
 *   from main (a menu item), it goes to the focused window.
 */
export type CommandHost = 'main' | 'window';

/** The palette's sections for global commands, in display order. */
export const PALETTE_SECTIONS = {
  go: 'Go to',
  view: 'View',
  inbox: 'Inbox',
  tabs: 'Tabs',
  calendar: 'Calendar',
  rules: 'Rules',
  skills: 'Skills',
  playbooks: 'Playbooks',
  assistant: 'Assistant',
  timers: 'Timers',
  app: 'App',
} as const;
export type PaletteSection = keyof typeof PALETTE_SECTIONS;

/** What a selection command acts on (see `Palette.appliesTo`). */
export type SelectionKind =
  | 'inboxItem'
  | 'issue'
  | 'rule'
  | 'skill'
  | 'playbook'
  | 'error'
  | 'capture';

/**
 * A command's place in the command palette, for a command taking `P`:
 * either a global command in a section, or a selection command listed under
 * the page's current selection.
 */
export interface Palette<P> {
  /** Global command: the section it lists under. */
  section?: PaletteSection;
  /**
   * Selection command: what it acts on. `inboxItem` and `rule` commands take
   * no params (they act on the page's selection); `issue` commands take
   * `{ key }` and run once per selected issue.
   */
  appliesTo?: SelectionKind;
  /** Selection command for one item only. */
  single?: boolean;
  /**
   * An `issue` command that, with several selected, runs once for all of
   * them: `{ key, keys }` (`SelectionField`), its menu changing every one.
   */
  many?: boolean;
  /**
   * Palette label when the menu title reads wrong out of its menu. A
   * selection command may name its one issue with `{key}`; with several
   * selected, the catalog title stands instead.
   */
  title?: string;
  /** Other words it's found by ("fetch" for Refresh), never shown. */
  keywords?: string;
  /**
   * The command whose shortcut does the same for the shown issue, when this
   * one has none of its own (Open in tab: `issues.openInTab`'s ⌘T). A
   * command's id (`catalog.test.ts` checks it is one).
   */
  keysOf?: string;
  /** One palette row per entry, each with fixed params (Go to › a page). */
  entries?: PaletteRow<P>[];
}

/**
 * One of a command's rows. A command that acts on several kinds of thing
 * (`automation.new` for a rule, a skill, a playbook) gives each kind's row
 * its own `section` or `appliesTo`, over the command's.
 */
export interface PaletteRow<P> {
  title: string;
  params: P;
  section?: PaletteSection;
  appliesTo?: SelectionKind;
  single?: boolean;
  keywords?: string;
}

/** A command, defined once: where it runs, how it's named and offered, what it takes. */
export interface CommandDefinition<
  I extends z.ZodType = z.ZodType,
  O extends z.ZodType = z.ZodType,
> {
  host: CommandHost;
  /** Menu label and command palette title. */
  title: string;
  /** How the command palette offers it; without it, the palette never does. */
  palette?: Palette<z.input<I>>;
  /** What it takes: parsed at every door before its handler runs. */
  input: I;
  /** What it returns (`typed<T>()`); none: nothing. */
  output?: O;
  /**
   * What it does, for a caller outside Relay's windows (a plugin's
   * `relay.run`, an MCP tool that runs it): with one, such a caller may run
   * it at the level the effect needs; without, it's refused (window
   * commands move a window, not data; settings, access and approvals are
   * the user's).
   */
  effect?: Effect;
  /** With an effect, why a plugin still doesn't run it (`LEFT_OUT_REASONS`). */
  leftOut?: LeftOut;
  /** It reaches Jira itself: it also needs "Allow Jira searches". */
  jiraSearch?: true;
  /**
   * Its default binding (`Mod+Shift+K`; keymap.ts reads them all as
   * `KEYMAP`, the user's overrides over them). A variant's (`id#variant`)
   * is keymap.ts's own.
   */
  keys?: string;
}

/** A command's definition, its types inferred from its schemas. */
export const command = <I extends z.ZodType, O extends z.ZodType = z.ZodVoid>(
  definition: CommandDefinition<I, O>,
) => definition;

/** A query, defined once: what it takes, returns, and the topic it reads. */
export interface QueryDefinition<
  I extends z.ZodType = z.ZodType,
  O extends z.ZodType = z.ZodType,
> {
  input: I;
  output: O;
  /**
   * Whether a caller outside Relay's windows may run it directly (a plugin's
   * `relay.query`), with `read` or more, or why not (`LEFT_OUT_REASONS`).
   */
  access: 'read' | LeftOut;
  /**
   * A function of what's stored alone, never writing: Relay's data process
   * answers it on a window's port too (docs/data-layer.md › Read worker).
   * The preload routes by `WORKER_QUERIES`, which must name exactly these.
   */
  worker?: true;
  /**
   * The tables (and outside sources) it reads: a write to any refreshes it
   * (`query-reads.test.ts` runs it and fails when one it read is missing).
   */
  reads: readonly Source[];
  /** The topic it reads: a write to it refreshes it, a stale one syncs. */
  topic: (params: z.input<I>) => Topic;
}

export const query = <I extends z.ZodType, O extends z.ZodType>(
  definition: QueryDefinition<I, O>,
) => definition;

/** A mutation, defined once: what it takes and the topics it touches. */
export interface MutationDefinition<I extends z.ZodType = z.ZodType> {
  /**
   * What it does (`Effect`): a caller outside Relay's windows may run it
   * directly at the level the effect needs, or (`windowOnly`) never, and why.
   */
  access: Effect | WindowOnly;
  input: I;
  /** What it touches: fixed, or from its params (one issue's topic). */
  touches: Topic[] | ((params: z.input<I>) => Topic[]);
}

export const mutation = <I extends z.ZodType>(
  definition: MutationDefinition<I>,
) => definition;

/** A registry's entries as `{ params, result }`, from their definitions. */
export type SpecsOf<D> = {
  [K in keyof D]: D[K] extends { input: infer I extends z.ZodType }
    ? {
        params: z.input<I>;
        // A command with no output schema has `z.ZodVoid` (`command`).
        result: D[K] extends { output?: infer O extends z.ZodType }
          ? z.output<O>
          : void;
      }
    : never;
};

/**
 * `raw` as an operation's params: parsed by its schema, or refused with what
 * was wrong, named by the operation.
 */
export function parseInput<T>(
  name: string,
  schema: z.ZodType<T>,
  raw: unknown,
): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  throw new Error(`${name}: ${z.prettifyError(parsed.error)}`);
}

/**
 * One of a closed set of names, from a table keyed by every one of them (so
 * a name added to the type must be added to the table).
 */
export const oneOf = <T extends string>(table: Record<T, unknown>) =>
  z.enum(Object.keys(table) as [T, ...T[]]);

/**
 * A value of a deep domain type (a rule, a skill, rich text) checked by the
 * guard that already decides what one is (`isRule`), so the door refuses
 * what the handler would, and the type is the domain's own.
 */
export const checkedBy = <T>(
  guard: (value: unknown) => value is T,
  what: string,
) => z.custom<T>(guard, { message: `Not ${what}.` });
