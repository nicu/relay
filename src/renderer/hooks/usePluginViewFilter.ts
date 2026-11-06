import { createLocalStore, useLocalStore } from './localStore';

// Each plugin view's filter choice, by view, shared by its page and its
// panel, and kept across reloads as the window's other view state is.
const KEY = 'relay.pluginViews.filter';

function read(): Record<string, string> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

const filters = createLocalStore<Record<string, string>>(read());

/** The view's filter choice (none: the view's first), and a way to pick one. */
export function usePluginViewFilter(view: string) {
  const all = useLocalStore(filters);
  const set = (value: string) => {
    const next = { ...filters.get(), [view]: value };
    filters.set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage full or off: the choice holds until the window closes.
    }
  };
  return [all[view], set] as const;
}
