// What the popup asks the service worker, and its answer.

import type { PageTool } from '../../src/shared/browser';

export interface PopupState {
  /** Relay answers on the other side of the native host. */
  relay: boolean;
  /** The native host runs. */
  host: boolean;
  /** Why the native host couldn't start, if it couldn't. */
  hostError: string | null;
  /** The tab's tools when last read. */
  tools: PageTool[];
}
