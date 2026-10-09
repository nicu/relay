import type { AppBridge } from '../shared/window-frame';

declare global {
  interface Window {
    jiraAssistant: AppBridge;
  }
}
