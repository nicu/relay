import { useState } from 'react';
import { ROLES, type RoleId } from '../../shared/roles';
import { runCommand } from '../hooks/useCommands';
import { SetupRolesPresenter } from '../presenters/SetupRolesPresenter';

/**
 * The roles setup step (docs/modules.md › Roles): which roles the user's
 * work has, several at once. Continue runs `modules.applyRoles`, which only
 * turns features on; none ticked (or the core's Developer alone) is the
 * core, and the step isn't asked again.
 */
export function SetupRolesContainer() {
  const [chosen, setChosen] = useState<RoleId[]>([]);
  const toggle = (id: string) =>
    setChosen((now) =>
      now.includes(id as RoleId)
        ? now.filter((one) => one !== id)
        : [...now, id as RoleId],
    );
  return (
    <SetupRolesPresenter
      roles={ROLES.map((role) => ({
        id: role.id,
        title: role.title,
        description: role.description,
        checked: chosen.includes(role.id),
      }))}
      onToggle={toggle}
      onSkip={() => runCommand('setup.skip', { step: 'roles' })}
      onContinue={async () => {
        await runCommand('modules.applyRoles', { roles: chosen });
        // Remembered either way, so a core-only choice isn't asked again.
        await runCommand('setup.skip', { step: 'roles' });
      }}
    />
  );
}
