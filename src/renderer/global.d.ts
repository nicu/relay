import type { AppBridge } from '../shared/bridge';

declare global {
  interface Window {
    relay: AppBridge;
  }
}
