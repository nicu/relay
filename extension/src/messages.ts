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
  /** A video of the tab is being recorded, since (epoch ms). */
  video: { startedAt: number } | null;
  /** The user's turn in this tab: what the agent asks them to do. */
  handoff: string | null;
}

/** The popup's Record and Stop. */
export interface PopupVideo {
  type: 'popup:video';
  tabId: number;
  action: 'start' | 'stop';
}
