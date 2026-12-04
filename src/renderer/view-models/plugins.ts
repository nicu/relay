// What plugins add to a slot, shaped for the slot's presenter and for ⌘K
// (docs/plugins.md › Slots). Plain functions of `plugins.list`.

import type { PaletteSection } from '../../shared/commands';
import {
  pluginCommandId,
  type PluginFileGrant,
  type PluginInfo,
} from '../../shared/plugins/manifest';
import {
  HEADER_PRIORITY,
  type PluginSlotContexts,
  type PluginSlotId,
} from '../../shared/plugins/slots';
import type { IconName } from '../primitives';

/** A contribution as a slot draws it. */
export interface PluginActionView {
  /** The plugin command it runs: `worklogs-csv.export`. */
  command: string;
  title: string;
  icon: IconName;
  /** `HeaderItem`'s: lower folds into ⋯ first. */
  priority: number;
  /** Its process crashed or hung: drawn, but not clickable until restarted. */
  disabled: boolean;
}

/**
 * A header's plugin actions all sit under one menu (the Timesheet's
 * Export), which folds into the ⋯ before anything else.
 */
export const PLUGIN_MENU_PRIORITY = HEADER_PRIORITY.low;

/** The contributions to this slot of every plugin that's on, in plugin order. */
export function pluginActions(
  plugins: readonly PluginInfo[],
  slot: PluginSlotId,
): PluginActionView[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off')
    .flatMap(({ manifest, stopped }) =>
      manifest.contributions
        .filter((contribution) => contribution.slot === slot)
        .map((contribution) => ({
          command: pluginCommandId(manifest.id, contribution.command),
          title: contribution.title,
          icon: `lucide:${contribution.icon}` as const,
          priority: HEADER_PRIORITY[contribution.priority],
          disabled: stopped !== null,
        })),
    );
}

/** A plugin's button beside an issue's status (slot `issue.status`). */
export interface StatusActionView {
  command: string;
  title: string;
  icon: IconName;
  disabled: boolean;
  /** Its command runs on this issue now: the button disabled, no second spinner. */
  running: boolean;
}

/** One of them, with running it on its issue. */
export type StatusAction = StatusActionView & { onRun: () => void };

/**
 * The buttons beside this issue's status: each plugin that's on and fills
 * `issue.status`, where its `when.statuses` names the status (any case).
 */
export function statusActions(
  plugins: readonly PluginInfo[],
  issue: { key: string; status: string },
): StatusActionView[] {
  const status = issue.status.toLowerCase();
  const key = issue.key.toUpperCase();
  return plugins
    .filter((plugin) => plugin.access !== 'off')
    .flatMap(({ manifest, stopped, running }) =>
      manifest.contributions
        .filter(
          (contribution) =>
            contribution.slot === 'issue.status' &&
            (!contribution.statuses ||
              contribution.statuses.some(
                (name) => name.toLowerCase() === status,
              )),
        )
        .map((contribution) => {
          const command = pluginCommandId(manifest.id, contribution.command);
          return {
            command,
            title: contribution.title,
            icon: `lucide:${contribution.icon}` as const,
            disabled: stopped !== null,
            running: running.some(
              (run) => run.command === command && run.key === key,
            ),
          };
        }),
    );
}

/** A slot shown now, with the context its contributions run with. */
export type ShownSlots = Partial<{
  [S in PluginSlotId]: PluginSlotContexts[S];
}>;

/** One ⌘K row of a plugin command, run in a slot that's shown. */
export interface PluginPaletteEntry {
  command: string;
  title: string;
  icon: IconName;
  section: PaletteSection;
  context: unknown;
}

/**
 * ⌘K's plugin rows: a command with a palette section, once for the first
 * shown slot one of its contributions fills, with that slot's context.
 */
export function pluginPaletteEntries(
  plugins: readonly PluginInfo[],
  shown: ShownSlots,
): PluginPaletteEntry[] {
  return plugins
    .filter((plugin) => plugin.access !== 'off' && plugin.stopped === null)
    .flatMap(({ manifest }) =>
      manifest.commands.flatMap((command) => {
        if (!command.palette) return [];
        const contribution = manifest.contributions.find(
          (c) => c.command === command.name && shown[c.slot] !== undefined,
        );
        if (!contribution) return [];
        return [
          {
            command: pluginCommandId(manifest.id, command.name),
            title: command.title,
            icon: `lucide:${contribution.icon}` as const,
            section: command.palette,
            context: shown[contribution.slot],
          },
        ];
      }),
    );
}

/** ⌘K's row for a plugin's settings dialog: one per plugin that's on and has settings. */
export interface PluginSettingsEntry {
  plugin: string;
  title: string;
}

export function pluginSettingsEntries(
  plugins: readonly PluginInfo[],
): PluginSettingsEntry[] {
  return plugins
    .filter(
      (plugin) => plugin.access !== 'off' && plugin.manifest.settings.length,
    )
    .map(({ manifest }) => ({
      plugin: manifest.id,
      title: `${manifest.name} settings…`,
    }));
}

const FILE_WORDS: Record<PluginFileGrant, string> = {
  open: 'open',
  save: 'save',
};

/**
 * Settings › Plugins' row: On or Off, on granting what its manifest asks
 * (`grant`), and what it says of itself and asks for.
 */
export function pluginRowView({
  manifest,
  access,
  error,
  stopped,
}: PluginInfo) {
  const asks = [
    manifest.access === 'read-write' ? 'read and change issues' : 'read',
    manifest.files.length > 0 &&
      `${manifest.files.map((grant) => FILE_WORDS[grant]).join(' and ')} files`,
  ].filter(Boolean);
  return {
    id: manifest.id,
    name: manifest.name,
    description: [
      manifest.description,
      `Asks to ${asks.join(', and to ')}. Version ${manifest.version}.`,
      stopped
        ? `Stopped: ${stopped}. Restart it to run it again.`
        : error && `Last run failed: ${error}`,
    ]
      .filter(Boolean)
      .join(' '),
    on: access !== 'off',
    /** What On grants: all its manifest asks. */
    grant: manifest.access,
    stopped: stopped !== null,
  };
}
