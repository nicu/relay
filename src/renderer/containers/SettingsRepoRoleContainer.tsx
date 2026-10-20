import type { Repository } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import {
  SettingsSelectContainer,
  type SettingsSelectOption,
} from './SettingsSelectContainer';

const ROLES = ['Backend', 'Storefront', 'Backoffice', 'Frontend', 'Mobile'];

/** What a repository is for the team: a menu of roles, or none. */
export function SettingsRepoRoleContainer({ repo }: { repo: Repository }) {
  const role = repo.role ?? '';
  const roles = role && !ROLES.includes(role) ? [...ROLES, role] : ROLES;
  const options: SettingsSelectOption<string>[] = [
    { value: '', label: 'No role' },
    { separator: true },
    ...roles.map((value) => ({ value, label: value })),
  ];
  return (
    <SettingsSelectContainer
      label={`${repo.name} role`}
      options={options}
      value={role}
      onSelect={(value) =>
        void runCommand('assistant.updateRepository', {
          id: repo.id,
          change: { role: value },
        })
      }
    />
  );
}
