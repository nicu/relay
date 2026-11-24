// How each view shows (docs/ui-structure.md › View state): its layout, the
// groups folded and its filter, kept by main (store `views`, per account)
// and changed only by commands (`views.set`, `views.toggleFold`), so any
// window, ⌘K, MCP or a plugin changes a view the same way.
//
// The key says how widely it's shared. How a view shows (layout, View
// options, folded groups) is per page kind (`my-work`, `epic`, `project`,
// `rules`): every epic's page shows alike. What it narrows to (a filter) is
// per page (`epic:ONE-5`) where pages of a kind hold different things, else
// per kind (Inbox, Rules).

/** A view's layout: the issue views' switch (`issues.showList`, …). */
export type ViewLayout = 'list' | 'board' | 'timeline' | 'calendar';

export const VIEW_LAYOUTS: readonly ViewLayout[] = [
  'list',
  'board',
  'timeline',
  'calendar',
];

export interface ViewState {
  layout?: ViewLayout;
  /** The groups folded (a list's group ids). */
  folded?: string[];
  /** The page's filter switch (Inbox's `unread`, the Rules page's `hide`). */
  filter?: string;
}

/** Every view's state, by view id. */
export type ViewStates = Record<string, ViewState>;

const strings = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter((one): one is string => typeof one === 'string'),
        ),
      ]
    : undefined;

/** One view's state from untrusted input (IPC params, stored JSON). */
export function normalizeViewState(value: unknown): ViewState {
  if (!value || typeof value !== 'object') return {};
  const v = value as Record<string, unknown>;
  const state: ViewState = {};
  if (VIEW_LAYOUTS.includes(v.layout as ViewLayout)) {
    state.layout = v.layout as ViewLayout;
  }
  const folded = strings(v.folded);
  if (folded?.length) state.folded = folded;
  if (typeof v.filter === 'string' && v.filter) state.filter = v.filter;
  return state;
}

/** Every view's state from untrusted input; views with nothing kept go. */
export function normalizeViewStates(value: unknown): ViewStates {
  if (!value || typeof value !== 'object') return {};
  const states: ViewStates = {};
  for (const [view, state] of Object.entries(value)) {
    const kept = normalizeViewState(state);
    if (view && Object.keys(kept).length > 0) states[view] = kept;
  }
  return states;
}

/** The states with some of one view's changed (`undefined` drops a part). */
export function changeView(
  states: ViewStates,
  view: string,
  change: Partial<ViewState>,
): ViewStates {
  const next = normalizeViewState({ ...states[view], ...change });
  const { [view]: _old, ...rest } = states;
  return Object.keys(next).length > 0 ? { ...rest, [view]: next } : rest;
}

/** The states with one group of a view folded, or unfolded again. */
export function toggleFold(
  states: ViewStates,
  view: string,
  group: string,
): ViewStates {
  const folded = states[view]?.folded ?? [];
  return changeView(states, view, {
    folded: folded.includes(group)
      ? folded.filter((one) => one !== group)
      : [...folded, group],
  });
}

/** One view's filter, else its first choice. */
export function viewFilter<F extends string>(
  states: ViewStates,
  view: string,
  choices: readonly F[],
): F {
  const kept = states[view]?.filter;
  return choices.includes(kept as F) ? (kept as F) : choices[0];
}
