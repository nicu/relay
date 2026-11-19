// The few Chrome extension APIs the bridge uses, typed as it uses them (no
// @types/chrome dependency). https://developer.chrome.com/docs/extensions/reference/api

declare namespace chrome {
  export namespace runtime {
    interface Port {
      postMessage(message: unknown): void;
      disconnect(): void;
      onMessage: Event<(message: unknown) => void>;
      onDisconnect: Event<() => void>;
    }
    const lastError: { message?: string } | undefined;
    function connectNative(application: string): Port;
    function sendMessage<T = unknown>(message: unknown): Promise<T>;
    function getManifest(): { version: string };
    function openOptionsPage(): Promise<void>;
    const onMessage: Event<
      (
        message: unknown,
        sender: unknown,
        sendResponse: (response: unknown) => void,
      ) => boolean | void
    >;
    const onStartup: Event<() => void>;
    const onInstalled: Event<() => void>;
  }

  export interface Event<T> {
    addListener(listener: T): void;
  }

  export namespace tabs {
    interface Tab {
      id?: number;
      windowId: number;
      url?: string;
      title?: string;
      active: boolean;
      status?: string;
    }
    function query(info: {
      active?: boolean;
      currentWindow?: boolean;
    }): Promise<Tab[]>;
    function get(tabId: number): Promise<Tab>;
    function create(properties: {
      url: string;
      active?: boolean;
    }): Promise<Tab>;
    function update(
      tabId: number,
      properties: { url?: string; active?: boolean },
    ): Promise<Tab>;
    function goBack(tabId: number): Promise<void>;
    function captureVisibleTab(
      windowId: number,
      options: { format: 'png' | 'jpeg' },
    ): Promise<string>;
    const onUpdated: Event<
      (
        tabId: number,
        change: { status?: string; url?: string },
        tab: Tab,
      ) => void
    >;
    const onRemoved: Event<(tabId: number) => void>;
    const onActivated: Event<(info: { tabId: number }) => void>;
  }

  export namespace scripting {
    function executeScript<A extends unknown[], R>(injection: {
      target: { tabId: number };
      world?: 'MAIN' | 'ISOLATED';
      func: (...args: A) => R;
      args?: A;
    }): Promise<{ result?: Awaited<R> }[]>;
  }

  export namespace storage {
    const local: {
      get(keys: string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
    const onChanged: Event<
      (changes: Record<string, { newValue?: unknown }>, area: string) => void
    >;
  }

  export namespace permissions {
    function request(permissions: { origins: string[] }): Promise<boolean>;
    function remove(permissions: { origins: string[] }): Promise<boolean>;
  }

  export namespace action {
    function setBadgeText(details: {
      tabId?: number;
      text: string;
    }): Promise<void>;
    function getBadgeText(details: { tabId?: number }): Promise<string>;
    function setBadgeBackgroundColor(details: {
      tabId?: number;
      color: string;
    }): Promise<void>;
  }

  // `debugger` is a reserved word: declared under another name (as
  // @types/chrome does).
  export namespace _debugger {
    interface Debuggee {
      tabId: number;
    }
    function attach(target: Debuggee, version: string): Promise<void>;
    function detach(target: Debuggee): Promise<void>;
    function sendCommand(
      target: Debuggee,
      method: string,
      params?: Record<string, unknown>,
    ): Promise<unknown>;
    const onEvent: Event<
      (source: Debuggee, method: string, params?: unknown) => void
    >;
    const onDetach: Event<(source: Debuggee, reason: string) => void>;
  }

  export { _debugger as debugger };

  export namespace offscreen {
    function createDocument(parameters: {
      url: string;
      reasons: string[];
      justification: string;
    }): Promise<void>;
    function hasDocument(): Promise<boolean>;
  }

  export namespace alarms {
    function create(name: string, info: { periodInMinutes: number }): void;
    const onAlarm: Event<(alarm: { name: string }) => void>;
  }
}
