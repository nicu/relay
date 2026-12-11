// Setup steps (docs/plans/setup.md): after connecting, the setup window stays
// on the steps that are needed, then opens the app; ⌘K's Run Setup… shows
// every step that applies. Each step's choice is its feature's own command;
// this only keeps which step shows (`setup.flow`) and which were skipped.

import { MODULE_IDS } from '../../shared/modules';
import { commitEmailsOf } from '../../shared/settings';
import { SETUP_STEPS, type SetupStepId } from '../../shared/setup';
import { gitUserEmail } from '../activity/git-commits';
import { folderStatus } from '../assistant/repositories';
import type { AppContext } from '../core/context';

interface StepCheck {
  /** Whether Run Setup… offers it. */
  applies(): boolean;
  /** Whether it shows after connecting, unless skipped. */
  needed(): Promise<boolean>;
}

export function registerSetup(context: AppContext) {
  const { commands, stores, settings, windows } = context;
  stores.define('setup.flow', null);

  const prefs = () => stores.get('app.preferences');
  const checks: Record<SetupStepId, StepCheck> = {
    // How you'll use Relay: a fresh install, every module off, asks once
    // which roles it's for (docs/modules.md › Roles). An install from
    // before has them all on, so it's never asked; Run Setup… offers it.
    roles: {
      applies: () => true,
      needed: async () => MODULE_IDS.every((id) => !prefs().modules[id]),
    },
    // A linked repository where git has no user.email: Activity finds none
    // of its commits until Relay knows the user's. A missing folder or one
    // that isn't git is another problem (Settings › Repositories shows it).
    gitEmail: {
      applies: () => prefs().repositories.length > 0,
      needed: async () => {
        if (commitEmailsOf(prefs()).length > 0) return false;
        const missing = await Promise.all(
          prefs().repositories.map(
            async (repo) =>
              (await folderStatus(repo.path)) === 'ok' &&
              !(await gitUserEmail(repo.path)),
          ),
        );
        return missing.includes(true);
      },
    },
  };

  const skipped = () => settings.get('setup.skipped') ?? [];

  /** Shows the queue's first step, or the app once there's none. */
  const show = async (queue: SetupStepId[]) => {
    if (queue.length === 0) {
      stores.set('setup.flow', null);
      await commands.run('app.openMainWindow', undefined, null);
      return;
    }
    stores.set('setup.flow', { checking: false, queue });
    windows.open('setup');
  };

  const advance = (step: SetupStepId) =>
    show((stores.get('setup.flow')?.queue ?? []).filter((id) => id !== step));

  commands.handle('setup.afterConnect', async () => {
    stores.set('setup.flow', { checking: true, queue: [] });
    const queue: SetupStepId[] = [];
    for (const id of SETUP_STEPS) {
      if (skipped().includes(id)) continue;
      const needed = await checks[id].needed().catch(() => false);
      if (needed) queue.push(id);
    }
    await show(queue);
  });

  commands.handle('setup.run', async () => {
    const queue = SETUP_STEPS.filter((id) => checks[id].applies());
    if (queue.length > 0) await show(queue);
  });

  commands.handle('setup.chooseRoles', () => show(['roles']));

  commands.handle('setup.skip', async ({ step }) => {
    if (!skipped().includes(step))
      settings.set('setup.skipped', [...skipped(), step]);
    await advance(step);
  });

  commands.handle('setup.complete', async ({ step }) => {
    settings.set(
      'setup.skipped',
      skipped().filter((id) => id !== step),
    );
    await advance(step);
  });

  // Disconnected: the next connection starts over.
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status === 'start')
      stores.set('setup.flow', null);
  });
}
