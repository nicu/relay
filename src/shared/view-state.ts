// How each view shows (docs/ui-structure.md › View state): its layout, the
// groups folded and its filter, kept by main (store `views`, per account)
// and changed only by commands (`views.set`, `views.toggleFold`), so any
// window, ⌘K, MCP or a plugin changes a view the same way.
//
// The key says how widely it's shared. A page that is one of a kind holding
// different things (`project:PAY`, `epic:ONE-5`, `release:…`) keeps its
// folds and filter per page, so filtering one project never changes
// another, and shares its layout with its kind (`viewKind`: `epic:*`), so
// every epic shows as the last one was set; a page there is one of keeps
// its name (`my-work`, `inbox`, `rules`, `errors`).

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
  /** Where groups start folded (the Releases page's): those opened. */
  opened?: string[];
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
  const opened = strings(v.opened);
  if (opened?.length) state.opened = opened;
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

/** The pages that come in kinds: each kind shares its layout and display. */
const KINDS = ['epic:', 'project:', 'release:'] as const;

/**
 * The key a view's layout and display options are kept under: its kind's
 * (`epic:ONE-5` → `epic:*`), so every epic, project or release shows as the
 * last one was set; any other view its own id.
 */
export function viewKind(view: string): string {
  const kind = KINDS.find(
    (prefix) => view.startsWith(prefix) && view.length > prefix.length,
  );
  return kind ? `${kind}*` : view;
}

/** A view's layout, as its kind keeps it. */
export const layoutOf = (states: ViewStates, view: string) =>
  states[viewKind(view)]?.layout;

/**
 * The states with a view's change applied: its layout to its kind
 * (`viewKind`), its folds and filter to the view itself.
 */
export function changeViewOrKind(
  states: ViewStates,
  view: string,
  change: Partial<ViewState>,
): ViewStates {
  const kind = viewKind(view);
  if (kind === view || !('layout' in change)) {
    return changeView(states, view, change);
  }
  const { layout, ...rest } = change;
  const shared = changeView(states, kind, { layout });
  return Object.keys(rest).length > 0 ? changeView(shared, view, rest) : shared;
}

/**
 * Stored states as kinds share them: a kind without a layout takes its
 * pages' last one, and the pages keep none of their own (kept per page
 * before Dec 2026).
 */
export function shareKindLayouts(states: ViewStates): ViewStates {
  let next = states;
  for (const [view, state] of Object.entries(states)) {
    const kind = viewKind(view);
    if (kind === view || !state.layout) continue;
    if (!states[kind]?.layout) {
      next = changeView(next, kind, { layout: state.layout });
    }
    next = changeView(next, view, { layout: undefined });
  }
  return next;
}
