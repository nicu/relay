import type { MutationParams } from '../../../shared/data/mutations';
import { type IconName } from '../../primitives';
import type { MenuEntry, MenuOptions } from '../useContextMenu';
import { iconLead } from '../../view-models/menuLeads';

/** One of an issue's fields as a menu: its rows, and how it opens. */
export interface FieldMenu {
  entries: MenuEntry[];
  options: MenuOptions;
}

/** Writes a field: `issueSetField`, through the outbox. */
export type SetField = (
  params: MutationParams<'issueSetField'>,
) => Promise<string | undefined>;

export const nothing = () => undefined;

/** A quiet row that says something (none to pick, offline): not a choice. */
export const note = (label: string): MenuEntry => ({
  label,
  enabled: false,
  run: nothing,
});

/** The row that clears a field (No Epic, Backlog, None): checked while it's clear. */
export const noneRow = (
  label: string,
  clear: boolean,
  run: () => void,
): MenuEntry => ({ label, checked: clear, run: clear ? nothing : run });

/**
 * A field's submenu row (Status ▸), its value as `meta` where known; loaded
 * when it opens, and again when a checklist in it reads its rows again; a
 * search shares the last load. `field`: it opens on a field for a value
 * (its placeholder).
 */
export function sub(
  label: string,
  name: IconName,
  load: () => Promise<FieldMenu | null>,
  meta?: string,
  field?: string,
): MenuEntry {
  let loaded: Promise<FieldMenu | null> | undefined;
  const menu = () => (loaded ??= load());
  return {
    label,
    lead: iconLead(name),
    meta,
    field,
    submenu: async () => (await (loaded = load()))?.entries ?? [],
    find: async (query) => (await (await menu())?.options.find?.(query)) ?? [],
    run: nothing,
  };
}
