// What the preload script exposes to every renderer as `window.relay`.

import type { CommandId, CommandParams, CommandResult } from './commands';
import type { Snapshot } from './data/models';
import type {
  MutateOptions,
  MutationName,
  MutationParams,
} from './data/mutations';
import type { QueryName, QueryParams, QueryResult } from './data/queries';
import type { TopicSyncStatus } from './data/sync';
import type { Topic } from './data/topics';
import type { StoreId, StoreMap } from './stores';
import type {
  ChromeColors,
  WindowFrameInfo,
  WindowState,
} from './window-frame';

export const BUS_IPC = {
  /** renderer → main: run a main-hosted command. */
  run: 'command:run',
  /** main → renderer: run a window-hosted command in this window. */
  dispatch: 'command:dispatch',
  storeGet: 'store:get',
  storeChanged: 'store:changed',
} as const;

/** How to read. `sync: false`: what's stored, with no refresh from Jira. */
export interface ReadOptions {
  sync?: boolean;
}

export interface AppBridge {
  frame: WindowFrameInfo;
  window: {
    getState(): Promise<WindowState>;
    onState(listener: (state: WindowState) => void): () => void;
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    showMenu(x: number, y: number): void;
    setChrome(colors: ChromeColors): void;
  };
  commands: {
    /** Runs a main-hosted command. */
    run<K extends CommandId>(
      id: K,
      params: CommandParams<K>,
    ): Promise<CommandResult<K>>;
    /** Window-hosted commands that main sends to this window (menu items). */
    onDispatch(listener: (id: CommandId, params: unknown) => void): () => void;
  };
  stores: {
    /** Current value, read synchronously so the first render is correct. */
    get<K extends StoreId>(id: K): StoreMap[K];
    onChange(listener: (id: StoreId, value: unknown) => void): () => void;
  };
  /** Local data (docs/data-layer.md). Only data hooks call this. */
  data: {
    read<Q extends QueryName>(
      query: Q,
      params: QueryParams<Q>,
      options?: ReadOptions,
    ): Promise<Snapshot<QueryResult<Q>>>;
    mutate<M extends MutationName>(
      mutation: M,
      params: MutationParams<M>,
      options?: MutateOptions,
    ): Promise<void>;
    refresh(topic: Topic): Promise<void>;
    onChanged(listener: (topics: Topic[]) => void): () => void;
    syncStatus(): Promise<TopicSyncStatus[]>;
    onSyncStatus(listener: (status: TopicSyncStatus) => void): () => void;
  };
}
