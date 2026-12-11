import {
  arrangementAfter,
  arrangementWithHidden,
  NO_ARRANGEMENT,
  type ProjectArrangement,
} from '../../shared/projects';
import { isEqual } from '../../shared/equal';
import { plural } from '../../shared/format';
import type { CommandContext } from '../core/commands';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';

/**
 * Projects pinned and hidden in the sidebar (store `projects.arrangement`,
 * kept in settings): one choice for the whole app. Hidden ones also leave
 * Triage, and their lists stop being read (sync/topics/lists.ts). Defined
 * before the lists, which read it; its commands come once undo is there
 * (`registerProjectCommands`).
 */
export function registerProjects({
  stores,
  settings,
}: Pick<AppContext, 'stores' | 'settings'>) {
  stores.define(
    'projects.arrangement',
    settings.get('projects.arrangement') ?? NO_ARRANGEMENT,
  );
}

/**
 * The `projects.*` commands: pin, hide, show one, and several at once
 * (Choose projects…). From a window each is an undo step; from MCP or a
 * plugin it simply changes.
 */
export function registerProjectCommands(
  {
    commands,
    stores,
    settings,
  }: Pick<AppContext, 'commands' | 'stores' | 'settings'>,
  record: RecordUndo,
) {
  const save = (next: ProjectArrangement) => {
    settings.set('projects.arrangement', next);
    stores.set('projects.arrangement', next);
  };
  const change = (
    origin: Pick<CommandContext, 'window'>,
    words: { label: string; done: string },
    transition: (current: ProjectArrangement) => ProjectArrangement,
  ) => {
    const current = stores.get('projects.arrangement');
    const next = transition(current);
    if (isEqual(next, current)) return;
    if (!origin.window) {
      save(next);
      return;
    }
    record({
      ...words,
      capture: () => {
        const before = stores.get('projects.arrangement');
        return () => save(before);
      },
      apply: () => save(transition(stores.get('projects.arrangement'))),
    });
  };

  commands.handle('projects.pin', ({ key }, origin) =>
    change(origin, { label: `Pin ${key}`, done: `Pinned ${key}` }, (a) =>
      arrangementAfter(a, key, 'pin'),
    ),
  );
  commands.handle('projects.unpin', ({ key }, origin) =>
    change(origin, { label: `Unpin ${key}`, done: `Unpinned ${key}` }, (a) =>
      arrangementAfter(a, key, 'unpin'),
    ),
  );
  commands.handle('projects.hide', ({ key }, origin) =>
    change(origin, { label: `Hide ${key}`, done: `Hid ${key}` }, (a) =>
      arrangementAfter(a, key, 'hide'),
    ),
  );
  commands.handle('projects.show', ({ key }, origin) =>
    change(origin, { label: `Show ${key}`, done: `Showed ${key}` }, (a) =>
      arrangementAfter(a, key, 'show'),
    ),
  );
  commands.handle('projects.setHidden', ({ keys, hidden }, origin) => {
    const what = keys.length === 1 ? keys[0] : plural(keys.length, 'project');
    change(
      origin,
      hidden
        ? { label: `Hide ${what}`, done: `Hid ${what}` }
        : { label: `Show ${what}`, done: `Showed ${what}` },
      (a) => arrangementWithHidden(a, keys, hidden),
    );
  });
}
