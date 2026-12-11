import { isEqual } from '../../shared/equal';
import { plural } from '../../shared/format';
import {
  TOOLBARS,
  toolbarWithHidden,
  type ToolbarId,
} from '../../shared/toolbars';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import type { SettingsFeature } from './settings';

/**
 * Customize toolbar (docs/toolbars.md): `toolbars.setHidden` keeps controls
 * in a header's ⋯ or shows them (preference `toolbars`); from a window each
 * change is an undo step (Hid Copy link · Undo), as projects' are.
 */
export function registerToolbars(
  context: AppContext,
  {
    record,
    settings,
  }: { record: RecordUndo; settings: Pick<SettingsFeature, 'setPreference'> },
) {
  const { commands, stores } = context;
  const current = () => stores.get('app.preferences').toolbars;
  const write = (toolbar: ToolbarId, hidden: readonly string[]) =>
    settings.setPreference('toolbars', { ...current(), [toolbar]: hidden });

  commands.handle(
    'toolbars.setHidden',
    ({ toolbar, items, hidden }, origin) => {
      const known = TOOLBARS[toolbar].items;
      const ids = items.filter((id) => known.some((item) => item.id === id));
      const next = toolbarWithHidden(current()[toolbar], ids, hidden);
      if (isEqual(next, current()[toolbar])) return;
      if (!origin.window) {
        write(toolbar, next);
        return;
      }
      const what =
        ids.length === 1
          ? (known.find((item) => item.id === ids[0])?.label ?? ids[0])
          : plural(ids.length, 'control');
      record({
        label: `${hidden ? 'Hide' : 'Show'} ${what}`,
        done: `${hidden ? 'Hid' : 'Showed'} ${what}`,
        capture: () => {
          const was = current()[toolbar];
          return () => write(toolbar, was);
        },
        apply: () => write(toolbar, next),
      });
    },
  );
}
