// What plugins return for the slots that draw it (docs/plugins.md › Slots):
// a rail or Today section, row badges. Each is the plugin command's result,
// run through `plugins.run` and kept to the slot's shape (`slotResultOf`),
// cached like any read: under the issue's topic, so a change to the issue
// refreshes it, and under what the plugin was granted and set, so changing
// those does too.

import { useQueries } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { topics } from '../../shared/data/topics';
import type { PluginInfo } from '../../shared/plugins/manifest';
import {
  slotResultOf,
  type PluginBadge,
  type PluginSection,
  type PluginSlotContexts,
} from '../../shared/plugins/slots';
import { splitPluginCommandId } from '../../shared/plugins/manifest';
import { runCommand } from '../hooks/useCommands';
import type { PluginActionView } from '../view-models/plugins';
import { queryClient } from './client';

/** What a plugin's results depend on besides the issue: its grant and settings. */
export function stampOf(plugins: readonly PluginInfo[], command: string) {
  const plugin = plugins.find(
    (info) => info.manifest.id === splitPluginCommandId(command)?.plugin,
  );
  return plugin
    ? JSON.stringify([plugin.access, plugin.settings, plugin.secrets])
    : '';
}

const run = (command: string, context: unknown) =>
  runCommand('plugins.run', { command, context });

export interface PluginSectionResult {
  action: PluginActionView;
  section: PluginSection | undefined;
  status: 'loading' | 'ready' | 'error';
  error: string | undefined;
}

/**
 * Each section plugins add to a slot (`issue.rail`, `today.section`), read
 * while shown. The rail's are kept under the issue's topic, Today's under
 * the day's list.
 */
export function usePluginSections<S extends 'issue.rail' | 'today.section'>(
  slot: S,
  context: PluginSlotContexts[S],
  actions: readonly PluginActionView[],
  plugins: readonly PluginInfo[],
): PluginSectionResult[] {
  const topic =
    slot === 'issue.rail'
      ? topics.issue((context as { key: string }).key)
      : topics.list('assigned');
  const results = useQueries({
    queries: actions.map((action) => ({
      queryKey: [
        topic,
        'plugin',
        slot,
        action.command,
        context,
        stampOf(plugins, action.command),
      ],
      queryFn: async () =>
        slotResultOf(slot, await run(action.command, context)),
      enabled: !action.disabled,
    })),
  });
  return actions.map((action, index) => {
    const result = results[index];
    return {
      action,
      section: result?.data,
      status: result?.isError ? 'error' : result?.data ? 'ready' : 'loading',
      error: result?.error instanceof Error ? result.error.message : undefined,
    };
  });
}

// Row badges: rows ask for their issue's badges as they're drawn, so only
// the rows shown ask. The keys asked in one frame go to each plugin in one
// call (`{ keys }`), and each answer is kept per issue, under its topic.

const badgeKey = (key: string, command: string, stamp: string) => [
  topics.issue(key),
  'plugin',
  'list.rowBadge',
  command,
  stamp,
];

const wanted = new Map<string, { stamp: string; keys: Set<string> }>();
/** Asked and not answered yet, by command, stamp and key: asked once. */
const pending = new Set<string>();
let flushing = false;

function flush() {
  flushing = false;
  const batches = [...wanted];
  wanted.clear();
  for (const [command, { stamp, keys }] of batches) {
    const asked = [...keys];
    void run(command, { keys: asked })
      .then((value) => slotResultOf('list.rowBadge', value))
      .catch(() => ({}) as Record<string, PluginBadge>)
      .then((badges) => {
        for (const key of asked) {
          pending.delete(`${command}|${stamp}|${key}`);
          queryClient.setQueryData(
            badgeKey(key, command, stamp),
            badges[key] ?? null,
          );
        }
      });
  }
}

function ask(command: string, stamp: string, key: string) {
  const id = `${command}|${stamp}|${key}`;
  if (pending.has(id)) return;
  pending.add(id);
  const batch = wanted.get(command) ?? { stamp, keys: new Set<string>() };
  batch.keys.add(key);
  wanted.set(command, batch);
  if (!flushing) {
    flushing = true;
    requestAnimationFrame(flush);
  }
}

// Re-renders a list when a badge comes, or goes stale.
let version = 0;
const listeners = new Set<() => void>();
queryClient.getQueryCache().subscribe((event) => {
  const key = event.query.queryKey;
  if (key[1] !== 'plugin' || key[2] !== 'list.rowBadge') return;
  if (event.type !== 'updated' && event.type !== 'removed') return;
  version += 1;
  for (const listener of listeners) listener();
});
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * The badges plugins put on an issue row (`list.rowBadge`), by key: those
 * known now; asking for one not known yet (or changed since) fetches it
 * with the other rows shown.
 */
export function usePluginBadges(
  actions: readonly PluginActionView[],
  plugins: readonly PluginInfo[],
): (key: string) => { action: PluginActionView; badge: PluginBadge }[] {
  useSyncExternalStore(subscribe, () => version);
  const live = actions.filter((action) => !action.disabled);
  const stamps = live.map((action) => stampOf(plugins, action.command));
  return (key) =>
    live.flatMap((action, index) => {
      const queryKey = badgeKey(key, action.command, stamps[index]!);
      const state = queryClient.getQueryState(queryKey);
      if (!state || state.isInvalidated)
        ask(action.command, stamps[index]!, key);
      const badge = state?.data as PluginBadge | null | undefined;
      return badge ? [{ action, badge }] : [];
    });
}
