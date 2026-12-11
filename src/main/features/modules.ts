import { moduleTitle, type ModuleId } from '../../shared/modules';
import { plural } from '../../shared/format';
import { modulesForRoles, pluginsForRoles } from '../../shared/roles';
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

  // Roles only turn on: what's on stays, so several add up. A plugin a role
  // needs gets its access, but only where it has none yet.
  commands.handle('modules.applyRoles', async ({ roles }, origin) => {
    for (const plugin of pluginsForRoles(roles)) {
      const access = stores.get('app.preferences').pluginAccess[plugin.id];
      if (access && access !== 'off') continue;
      await commands
        .run(
          'plugins.setAccess',
          { plugin: plugin.id, access: plugin.access },
          null,
        )
        .catch((error: unknown) =>
          context.errors.record({
            source: 'plugin',
            command: 'modules.applyRoles',
            message: `Couldn’t turn on the ${plugin.id} plugin: ${String(error)}`,
          }),
        );
    }
    const off = modulesForRoles(roles).filter((id) => !current()[id]);
    if (off.length === 0) return;
    const apply = () =>
      settings.setPreference('modules', {
        ...current(),
        ...Object.fromEntries(off.map((id) => [id, true])),
      });
    if (!origin.window) {
      apply();
      return;
    }
    const what =
      off.length === 1 ? moduleTitle(off[0]) : plural(off.length, 'feature');
    record({
      label: `Turn on ${what}`,
      done: `Turned on ${what}`,
      capture: () => {
        const was = current();
        return () => settings.setPreference('modules', was);
      },
      apply,
    });
  });
}
