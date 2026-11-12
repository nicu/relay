import type { AppBridge } from '../shared/bridge';
import type { CommandId } from '../shared/commands';
import type { Snapshot } from '../shared/data/models';
import type { MutationName } from '../shared/data/mutations';
import type { QueryName, QueryResult } from '../shared/data/queries';
import type { TopicSyncStatus } from '../shared/data/sync';
import type { Topic } from '../shared/data/topics';
import type { StoreId, StoreMap } from '../shared/stores';
import { DEFAULT_PREFERENCES, type Preferences } from '../shared/settings';
import { STORE_DEFAULTS } from './stores';

type Listener<A extends unknown[]> = (...args: A) => void;

/** A write or command a test saw, in order. */
export type Call =
  | { kind: 'mutation'; name: MutationName; params: unknown }
  | { kind: 'command'; name: CommandId; params: unknown };

/**
 * The preload bridge without main: reads answer from what a test put in,
 * writes and main commands are recorded (and answered by `onCommand`,
 * `onMutation`), so the real hooks and containers run as they do in the app.
 */
export interface FakeBridge {
  bridge: AppBridge;
  /** What a query answers; a function sees the params. */
  answer<Q extends QueryName>(
    query: Q,
    value: QueryResult<Q> | ((params: never) => QueryResult<Q>),
  ): void;
  /** What a main command does when run. */
  onCommand(id: CommandId, handler: (params: never) => unknown): void;
  /** What a mutation does (change the answers, say), before `changed`. */
  onMutation(name: MutationName, handler: (params: never) => void): void;
  setStore<K extends StoreId>(id: K, value: StoreMap[K]): void;
  setPreferences(preferences: Partial<Preferences>): void;
  /** Announces topics as changed, as main does after a write. */
  changed(topics: Topic[]): void;
  /** Runs a window-hosted command, as a menu item does. */
  dispatch(id: CommandId, params?: unknown): void;
  calls: Call[];
  /** How many times each query was read (for request and cache tests). */
  reads: Partial<Record<QueryName, number>>;
  reset(): void;
}

export function createFakeBridge(): FakeBridge {
  const answers = new Map<QueryName, unknown>();
  const commands = new Map<CommandId, (params: never) => unknown>();
  const mutations = new Map<MutationName, (params: never) => void>();
  const stores = new Map<StoreId, unknown>();
  const calls: Call[] = [];
  const reads: FakeBridge['reads'] = {};

  const changedListeners = new Set<Listener<[Topic[]]>>();
  const dispatchListeners = new Set<Listener<[CommandId, unknown]>>();
  const storeListeners = new Set<Listener<[StoreId, unknown]>>();
  const syncListeners = new Set<Listener<[TopicSyncStatus]>>();
  const on = <A extends unknown[]>(set: Set<Listener<A>>) => {
    return (listener: Listener<A>) => {
      set.add(listener);
      return () => void set.delete(listener);
    };
  };

  const bridge = {
    frame: {
      platform: 'darwin',
      kind: 'main',
      captions: 'overlay',
      // A Mac's: the system's glass can show behind the frame.
      glass: true,
    },
    window: {
      getState: async () => ({ maximized: false, focused: true }),
      onState: () => () => undefined,
      minimize: () => undefined,
      toggleMaximize: () => undefined,
      close: () => undefined,
      showMenu: () => undefined,
      setChrome: () => undefined,
    },
    commands: {
      run: async (id: CommandId, params: unknown) => {
        calls.push({ kind: 'command', name: id, params });
        return commands.get(id)?.(params as never);
      },
      onDispatch: on(dispatchListeners),
    },
    stores: {
      get: (id: StoreId) => stores.get(id),
      onChange: on(storeListeners),
    },
    data: {
      read: async (query: QueryName, params: unknown) => {
        reads[query] = (reads[query] ?? 0) + 1;
        if (!answers.has(query)) {
          throw new Error(`The test gave no answer for ${query}.`);
        }
        const answer = answers.get(query);
        const data =
          typeof answer === 'function'
            ? (answer as (p: unknown) => unknown)(params)
            : answer;
        return { data, syncedAt: 1 } satisfies Snapshot<unknown>;
      },
      mutate: async (name: MutationName, params: unknown) => {
        calls.push({ kind: 'mutation', name, params });
        mutations.get(name)?.(params as never);
      },
      refresh: async () => undefined,
      onChanged: on(changedListeners),
      syncStatus: async () => [],
      onSyncStatus: on(syncListeners),
    },
  } as unknown as AppBridge;

  const setStore = (id: StoreId, value: unknown) => {
    stores.set(id, value);
    for (const listener of storeListeners) listener(id, value);
  };

  return {
    bridge,
    answer: (query, value) => void answers.set(query, value),
    onCommand: (id, handler) => void commands.set(id, handler),
    onMutation: (name, handler) => void mutations.set(name, handler),
    setStore: (id, value) => setStore(id, value),
    setPreferences: (preferences) =>
      setStore('app.preferences', {
        ...DEFAULT_PREFERENCES,
        ...preferences,
      } as never),
    changed: (topics) => {
      for (const listener of changedListeners) listener(topics);
    },
    dispatch: (id, params) => {
      for (const listener of dispatchListeners) listener(id, params);
    },
    calls,
    reads,
    reset() {
      answers.clear();
      commands.clear();
      mutations.clear();
      calls.length = 0;
      for (const query of Object.keys(reads)) delete reads[query as QueryName];
      stores.clear();
      for (const [id, value] of Object.entries(STORE_DEFAULTS())) {
        stores.set(id as StoreId, value);
      }
    },
  };
}
