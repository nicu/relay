import { moduleTitle, type ModuleId } from '../../shared/modules';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import type { SettingsFeature } from './settings';

/**
 * Feature modules on and off (docs/modules.md): `modules.enable` and
 * `modules.disable` change preference `modules`; from a window each is an
 * undo step (Turned on Triage · Undo), as days off are.
 */
export function registerModules(
  context: AppContext,
  {
    record,
    settings,
  }: { record: RecordUndo; settings: Pick<SettingsFeature, 'setPreference'> },
) {
  const { commands, stores } = context;
  const current = () => stores.get('app.preferences').modules;

  const set = (window: unknown, module: ModuleId, on: boolean) => {
    if (current()[module] === on) return;
    const apply = () =>
      settings.setPreference('modules', { ...current(), [module]: on });
    if (!window) {
      apply();
      return;
    }
    const title = moduleTitle(module);
    record({
      label: `${on ? 'Turn on' : 'Turn off'} ${title}`,
      done: `${on ? 'Turned on' : 'Turned off'} ${title}`,
      capture: () => {
        const was = current()[module];
        return () =>
          settings.setPreference('modules', { ...current(), [module]: was });
      },
      apply,
    });
  };

  commands.handle('modules.enable', ({ module }, origin) =>
    set(origin.window, module, true),
  );
  commands.handle('modules.disable', ({ module }, origin) =>
    set(origin.window, module, false),
  );
}
