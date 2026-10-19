// What a window kept in localStorage under the app's old name
// (`jiraAssistant.*`) moves to its new keys (`relay.*`) once. Imported first
// by the renderer's entry, before anything reads a key.

const LEGACY = 'jiraAssistant.';
const CURRENT = 'relay.';

try {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(LEGACY)) continue;
    const next = CURRENT + key.slice(LEGACY.length);
    const value = localStorage.getItem(key);
    if (localStorage.getItem(next) === null && value !== null)
      localStorage.setItem(next, value);
    localStorage.removeItem(key);
  }
} catch {
  // Storage unavailable: nothing to move.
}
